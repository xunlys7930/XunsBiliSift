import { BRIDGE_EVENTS } from "../../shared/bridge.ts";
import { decodeDanmakuSeg } from "../../shared/danmakuProto.ts";
import type { HelperSettings } from "../../shared/settings.ts";
import {
  analyzeDanmaku,
  analyzeTextSources,
  extractYouTubeVideoId,
  mergeAndResolveSegments
} from "../../shared/skipAnalyzer.ts";
import {
  type BridgeCurrentVideoState,
  type VideoRequestContext,
  isBridgePayloadForCurrentVideo,
  isContextMatch
} from "../../shared/skipRequestGuard.ts";
import type {
  DanmakuItem,
  SkipBehavior,
  SkipCategory,
  SkipRuntimeState,
  SkipSegment,
  SubtitleCue,
  UpstreamQueryStatus,
  VideoCommentItem,
  VideoContextMeta,
  VideoViewPoint
} from "../../shared/skipTypes.ts";
import { analyzeSubtitles } from "../../shared/subtitleAnalyzer.ts";
import { localStorageGet, localStorageSet } from "../../shared/storage.ts";
import { formatTime } from "../player/videoController.ts";
import { PreviewBar } from "./previewBar.ts";
import { SkipNotice } from "./skipNotice.ts";

export class SkipController {
  private readonly previewBar = new PreviewBar();
  private readonly notice = new SkipNotice();
  private readonly boundVideos = new WeakSet<HTMLVideoElement>();

  private currentVideo: HTMLVideoElement | null = null;
  private meta: VideoContextMeta = {
    bvid: "",
    aid: "",
    cid: "",
    p: 1,
    title: "",
    desc: "",
    duration: 0
  };

  private danmakuSegments = new Map<number, DanmakuItem[]>();
  private allDanmakus: DanmakuItem[] = [];
  private viewPoints: VideoViewPoint[] = [];
  private comments: VideoCommentItem[] = [];
  private subtitleCues: SubtitleCue[] = [];
  private subtitleFetchedUrl = "";
  private localSegments: SkipSegment[] = [];
  private upstreamSegments: SkipSegment[] = [];
  private resolvedSegments: SkipSegment[] = [];
  private youtubeId = "";
  private upstreamFetchedForId = "";
  private upstreamStatus: UpstreamQueryStatus = "idle";
  private upstreamError = "";
  private fallbackDanmakuFetchedCid = "";
  private contextVersion = 0;
  private upstreamReqSeq = 0;
  private subtitleReqSeq = 0;

  private skippedIds = new Set<string>();
  private dismissedManualIds = new Set<string>();
  private undoBypassId = "";
  private lastUndoFromTime = 0;

  private recomputeTimer: ReturnType<typeof setTimeout> | null = null;
  private fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  private barGuardTimer: ReturnType<typeof setInterval> | null = null;
  private initialized = false;

  private readonly getSettings: () => HelperSettings;
  private readonly onStateChange: () => void;

  constructor(options: {
    getSettings: () => HelperSettings;
    onStateChange: () => void;
  }) {
    this.getSettings = options.getSettings;
    this.onStateChange = options.onStateChange;
  }

  public init(): void {
    if (this.initialized) return;
    this.initialized = true;

    window.addEventListener(BRIDGE_EVENTS.VIDEO_META, (event) => {
      const detail = (event as CustomEvent<VideoContextMeta>).detail;
      if (!detail) return;
      if (
        !isBridgePayloadForCurrentVideo(
          {
            kind: "view",
            requestBvid: detail.requestBvid,
            requestP: detail.requestP,
            bvid: detail.bvid
          },
          this.getBridgeCompareState()
        )
      ) {
        return;
      }
      void this.applyVideoMeta(detail);
    });

    window.addEventListener(BRIDGE_EVENTS.DANMAKU_SEG, (event) => {
      const detail = (
        event as CustomEvent<{
          oid: string;
          segmentIndex: number;
          items: DanmakuItem[];
          requestBvid?: string;
          requestP?: number;
        }>
      ).detail;
      if (!detail?.items?.length) return;
      if (
        !isBridgePayloadForCurrentVideo(
          {
            kind: "danmaku",
            oid: detail.oid,
            requestBvid: detail.requestBvid,
            requestP: detail.requestP
          },
          this.getBridgeCompareState()
        )
      ) {
        return;
      }
      if (!this.meta.cid && detail.oid) this.meta.cid = detail.oid;

      this.danmakuSegments.set(detail.segmentIndex || 1, detail.items);
      this.rebuildDanmakuList();
      this.scheduleRecompute();
    });

    window.addEventListener(BRIDGE_EVENTS.PLAYER_CHAPTERS, (event) => {
      const detail = (
        event as CustomEvent<{
          viewPoints: VideoViewPoint[];
          bvid?: string;
          cid?: string;
          requestBvid?: string;
          requestP?: number;
        }>
      ).detail;
      if (!detail?.viewPoints?.length) return;
      if (
        !isBridgePayloadForCurrentVideo(
          {
            kind: "player",
            bvid: detail.bvid,
            cid: detail.cid,
            requestBvid: detail.requestBvid,
            requestP: detail.requestP
          },
          this.getBridgeCompareState()
        )
      ) {
        return;
      }
      this.viewPoints = detail.viewPoints;
      this.scheduleRecompute();
    });

    window.addEventListener(BRIDGE_EVENTS.REPLY_LIST, (event) => {
      const detail = (
        event as CustomEvent<{
          comments: VideoCommentItem[];
          oid?: string;
          requestBvid?: string;
          requestP?: number;
        }>
      ).detail;
      if (!detail?.comments?.length) return;
      if (
        !isBridgePayloadForCurrentVideo(
          {
            kind: "reply",
            oid: detail.oid,
            requestBvid: detail.requestBvid,
            requestP: detail.requestP
          },
          this.getBridgeCompareState()
        )
      ) {
        return;
      }
      this.comments = detail.comments;
      this.scheduleRecompute();
    });

    window.addEventListener(BRIDGE_EVENTS.PLAYER_SUBTITLES, (event) => {
      const detail = (
        event as CustomEvent<{
          subtitleUrl: string;
          bvid?: string;
          cid?: string;
          requestBvid?: string;
          requestP?: number;
        }>
      ).detail;
      if (!detail?.subtitleUrl) return;
      if (
        !isBridgePayloadForCurrentVideo(
          {
            kind: "player",
            bvid: detail.bvid,
            cid: detail.cid,
            requestBvid: detail.requestBvid,
            requestP: detail.requestP
          },
          this.getBridgeCompareState()
        )
      ) {
        return;
      }
      void this.fetchSubtitleIfNeeded(detail.subtitleUrl);
    });

    document.addEventListener("keydown", (event) => this.handleKeyDown(event), true);

    this.barGuardTimer = setInterval(() => {
      if (!this.currentVideo) return;
      this.previewBar.ensureMounted();
    }, 2000);
  }

  public getState(): SkipRuntimeState {
    return {
      videoKey: this.getStorageKey(),
      bvid: this.meta.bvid,
      cid: this.meta.cid,
      segments: this.getVisibleSegments(),
      danmakuCount: this.allDanmakus.length,
      subtitleCueCount: this.subtitleCues.length,
      youtubeId: this.youtubeId,
      upstreamStatus: this.upstreamStatus,
      upstreamSegmentCount: this.upstreamSegments.length,
      upstreamError: this.upstreamError
    };
  }

  public onRouteChanged(isVideoPage: boolean): void {
    this.notice.hide();
    this.skippedIds.clear();
    this.dismissedManualIds.clear();
    this.undoBypassId = "";

    if (!isVideoPage) {
      this.contextVersion += 1;
      this.upstreamReqSeq += 1;
      this.subtitleReqSeq += 1;
      this.clearPendingTimers();
      this.currentVideo = null;
      this.previewBar.clear();
      return;
    }

    const urlBvid = this.extractBvidFromUrl();
    const urlP = this.extractPFromUrl();
    if (urlBvid && (urlBvid !== this.meta.bvid || urlP !== this.meta.p)) {
      this.resetContextForVideo(urlBvid, "", urlP);
    }

    window.dispatchEvent(new CustomEvent(BRIDGE_EVENTS.REQUEST_VIDEO_META));
    this.scheduleFallbackDanmakuCheck();
  }

  public attachVideo(video: HTMLVideoElement | null): void {
    this.currentVideo = video;
    if (!video) {
      this.previewBar.clear();
      this.notice.hide();
      return;
    }

    if (!this.boundVideos.has(video)) {
      this.boundVideos.add(video);

      video.addEventListener("timeupdate", () => this.onTimeUpdate(video));
      video.addEventListener("seeking", () => {
        if (this.undoBypassId) {
          const bypassed = this.resolvedSegments.find(
            (s) => s.id === this.undoBypassId
          );
          if (
            bypassed &&
            (video.currentTime < bypassed.start - 1 ||
              video.currentTime > bypassed.end + 1)
          ) {
            this.undoBypassId = "";
          }
        }
      });
      video.addEventListener("durationchange", () => {
        if (Number.isFinite(video.duration) && video.duration > 0) {
          this.meta.duration = video.duration;
          this.scheduleRecompute();
        }
      });
    }

    if (Number.isFinite(video.duration) && video.duration > 0) {
      this.meta.duration = video.duration;
    }
    if (!this.meta.bvid) {
      this.meta.bvid = this.extractBvidFromUrl();
      this.meta.p = this.extractPFromUrl();
      window.dispatchEvent(new CustomEvent(BRIDGE_EVENTS.REQUEST_VIDEO_META));
    }

    this.previewBar.setEnabled(this.getSettings().enabled && this.getSettings().enableAutoSkip);
    this.previewBar.render();
    this.scheduleFallbackDanmakuCheck();
  }

  public onSettingsUpdated(): void {
    const settings = this.getSettings();
    this.previewBar.setEnabled(settings.enabled && settings.enableAutoSkip);
    this.recomputeSegments();
    if (!settings.enabled || !settings.enableAutoSkip) {
      this.notice.hide();
    }
  }

  public seekTo(timeSec: number): void {
    if (!this.currentVideo) return;
    this.currentVideo.currentTime = Math.max(0, timeSec);
  }

  public async addLocalSegment(params: {
    start: number;
    end: number;
    category: SkipCategory;
    label?: string;
  }): Promise<void> {
    const key = this.getStorageKey();
    if (!key) throw new Error("暂未获取到当前视频标识");

    const isPoi = params.category === "poi_highlight";
    const start = Math.max(0, Number(params.start.toFixed(2)));
    const end = isPoi ? start : Math.max(start + 0.5, Number(params.end.toFixed(2)));

    const newSeg: SkipSegment = {
      id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      start,
      end,
      category: params.category,
      actionType: isPoi ? "poi" : "skip",
      confidence: "high",
      score: 1,
      source: "local",
      label: params.label?.trim() || "本地标记"
    };

    const stored = await localStorageGet({
      localSkipSegments: {} as Record<string, SkipSegment[]>
    });
    const map: Record<string, SkipSegment[]> = { ...stored.localSkipSegments };
    const list = [...(map[key] || []), newSeg];
    map[key] = list;
    await localStorageSet({ localSkipSegments: map });

    this.localSegments = list;
    if (key === this.getStorageKey()) {
      this.recomputeSegments();
    }
  }

  public async removeLocalSegment(id: string): Promise<void> {
    const key = this.getStorageKey();
    if (!key) return;

    const stored = await localStorageGet({
      localSkipSegments: {} as Record<string, SkipSegment[]>
    });
    const map: Record<string, SkipSegment[]> = { ...stored.localSkipSegments };
    const list = (map[key] || []).filter((item) => item.id !== id);
    if (list.length > 0) map[key] = list;
    else delete map[key];
    await localStorageSet({ localSkipSegments: map });

    if (key === this.getStorageKey()) {
      this.localSegments = list;
      this.recomputeSegments();
    }
  }

  public async bindYouTubeId(rawInput: string): Promise<{
    youtubeId: string;
    status: UpstreamQueryStatus;
    segmentCount: number;
    error: string;
  }> {
    const bvid = this.meta.bvid || this.extractBvidFromUrl();
    if (!bvid) throw new Error("暂未获取到当前视频 BV 号");

    const ytId = extractYouTubeVideoId(rawInput);
    if (!ytId) throw new Error("请输入有效的 YouTube 链接或 11 位视频 ID");

    const expected = {
      bvid,
      p: this.meta.p || this.extractPFromUrl(),
      contextVersion: this.contextVersion
    };

    const stored = await localStorageGet({
      youtubeBindings: {} as Record<string, string>
    });
    const bindings: Record<string, string> = {
      ...stored.youtubeBindings,
      [bvid]: ytId
    };
    await localStorageSet({ youtubeBindings: bindings });

    if (!isContextMatch(expected, this.getCurrentRequestContext())) {
      return { youtubeId: ytId, status: "idle", segmentCount: 0, error: "" };
    }

    this.youtubeId = ytId;
    this.upstreamSegments = [];
    this.upstreamFetchedForId = "";
    this.upstreamStatus = "idle";
    this.upstreamError = "";
    await this.fetchUpstreamIfNeeded(true);

    if (
      !isContextMatch(
        { ...expected, youtubeId: ytId },
        this.getCurrentRequestContext()
      )
    ) {
      return { youtubeId: ytId, status: "idle", segmentCount: 0, error: "" };
    }

    return {
      youtubeId: ytId,
      status: this.upstreamStatus,
      segmentCount: this.upstreamSegments.length,
      error: this.upstreamError
    };
  }

  private getStorageKey(): string {
    const bvid = this.meta.bvid || this.extractBvidFromUrl();
    if (!bvid) return "";
    return this.meta.cid ? `${bvid}:${this.meta.cid}` : bvid;
  }

  private extractBvidFromUrl(): string {
    return location.pathname.match(/\/(BV[0-9A-Za-z]+)/i)?.[1] || "";
  }

  private extractPFromUrl(): number {
    const p = Number(new URLSearchParams(location.search).get("p") || "1");
    return Number.isFinite(p) && p >= 1 ? Math.floor(p) : 1;
  }

  private clearPendingTimers(): void {
    if (this.recomputeTimer) {
      clearTimeout(this.recomputeTimer);
      this.recomputeTimer = null;
    }
    if (this.fallbackTimer) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  private getCurrentRequestContext(): VideoRequestContext {
    return {
      bvid: this.meta.bvid || this.extractBvidFromUrl(),
      p: this.meta.p || this.extractPFromUrl(),
      cid: this.meta.cid,
      aid: this.meta.aid,
      youtubeId: this.youtubeId,
      contextVersion: this.contextVersion,
      upstreamReqSeq: this.upstreamReqSeq
    };
  }

  private getBridgeCompareState(): BridgeCurrentVideoState {
    return {
      urlBvid: this.extractBvidFromUrl(),
      urlP: this.extractPFromUrl(),
      metaBvid: this.meta.bvid,
      metaP: this.meta.p,
      metaCid: this.meta.cid,
      metaAid: this.meta.aid
    };
  }

  private resetContextForVideo(bvid: string, cid: string, p: number): void {
    this.contextVersion += 1;
    this.upstreamReqSeq += 1;
    this.subtitleReqSeq += 1;
    this.clearPendingTimers();
    this.meta = {
      bvid,
      aid: "",
      cid,
      p,
      title: "",
      desc: "",
      duration: this.currentVideo?.duration || 0
    };
    this.danmakuSegments.clear();
    this.allDanmakus = [];
    this.viewPoints = [];
    this.comments = [];
    this.subtitleCues = [];
    this.subtitleFetchedUrl = "";
    this.localSegments = [];
    this.upstreamSegments = [];
    this.resolvedSegments = [];
    this.youtubeId = "";
    this.upstreamFetchedForId = "";
    this.upstreamStatus = "idle";
    this.upstreamError = "";
    this.skippedIds.clear();
    this.dismissedManualIds.clear();
    this.undoBypassId = "";
    this.notice.hide();
    this.previewBar.clear();
  }

  private async applyVideoMeta(nextMeta: VideoContextMeta): Promise<void> {
    const changed =
      (nextMeta.bvid && nextMeta.bvid !== this.meta.bvid) ||
      (nextMeta.cid && nextMeta.cid !== this.meta.cid) ||
      nextMeta.p !== this.meta.p;

    if (changed) {
      this.resetContextForVideo(nextMeta.bvid, nextMeta.cid, nextMeta.p);
    }

    this.meta = {
      ...this.meta,
      ...nextMeta,
      duration:
        nextMeta.duration ||
        this.currentVideo?.duration ||
        this.meta.duration ||
        0
    };

    const expected = {
      bvid: this.meta.bvid || this.extractBvidFromUrl(),
      p: this.meta.p || this.extractPFromUrl(),
      cid: this.meta.cid,
      contextVersion: this.contextVersion
    };

    const key = this.getStorageKey();
    const bvid = this.meta.bvid;
    const stored = await localStorageGet({
      localSkipSegments: {} as Record<string, SkipSegment[]>,
      youtubeBindings: {} as Record<string, string>
    });

    if (!isContextMatch(expected, this.getCurrentRequestContext())) {
      return;
    }

    if (key) {
      this.localSegments = stored.localSkipSegments[key] || [];
    }

    const boundYt = bvid ? stored.youtubeBindings[bvid] : "";
    const descYt = extractYouTubeVideoId(this.meta.desc || "");
    this.youtubeId = boundYt || descYt || "";

    await this.fetchUpstreamIfNeeded();
    if (!isContextMatch(expected, this.getCurrentRequestContext())) {
      return;
    }

    this.recomputeSegments();
    this.scheduleFallbackDanmakuCheck();
  }

  private async fetchUpstreamIfNeeded(forceRetry = false): Promise<void> {
    const settings = this.getSettings();
    if (
      !settings.enabled ||
      !settings.enableAutoSkip ||
      !settings.enableUpstreamSB ||
      !this.youtubeId
    ) {
      this.upstreamStatus = "idle";
      this.upstreamError = "";
      return;
    }

    if (
      !forceRetry &&
      this.upstreamFetchedForId === this.youtubeId &&
      this.upstreamStatus !== "error"
    ) {
      return;
    }

    const reqSeq = ++this.upstreamReqSeq;
    const expected = {
      bvid: this.meta.bvid || this.extractBvidFromUrl(),
      p: this.meta.p || this.extractPFromUrl(),
      cid: this.meta.cid,
      youtubeId: this.youtubeId,
      contextVersion: this.contextVersion,
      upstreamReqSeq: reqSeq
    };

    this.upstreamStatus = "loading";
    this.upstreamError = "";
    this.onStateChange();

    try {
      const response = (await chrome.runtime.sendMessage({
        type: "FETCH_UPSTREAM_SB",
        youtubeId: expected.youtubeId
      })) as
        | { ok?: boolean; error?: string; segments?: SkipSegment[] }
        | undefined;

      if (!isContextMatch(expected, this.getCurrentRequestContext())) {
        return;
      }

      if (response?.ok && Array.isArray(response.segments)) {
        this.upstreamSegments = response.segments;
        this.upstreamFetchedForId = expected.youtubeId;
        this.upstreamStatus =
          response.segments.length > 0 ? "found" : "empty";
        this.upstreamError = "";
      } else {
        this.upstreamSegments = [];
        this.upstreamFetchedForId = "";
        this.upstreamStatus = "error";
        this.upstreamError = response?.error || "上游服务暂不可用";
      }
    } catch (error) {
      if (!isContextMatch(expected, this.getCurrentRequestContext())) {
        return;
      }
      this.upstreamSegments = [];
      this.upstreamFetchedForId = "";
      this.upstreamStatus = "error";
      this.upstreamError =
        error instanceof Error ? error.message : "上游服务暂不可用";
    }

    this.recomputeSegments();
  }

  private async fetchSubtitleIfNeeded(subtitleUrl: string): Promise<void> {
    const settings = this.getSettings();
    if (
      !settings.enabled ||
      !settings.enableAutoSkip ||
      !settings.enableSubtitleDetect ||
      !subtitleUrl ||
      this.subtitleFetchedUrl === subtitleUrl
    ) {
      return;
    }

    const reqSeq = ++this.subtitleReqSeq;
    const expected = {
      bvid: this.meta.bvid || this.extractBvidFromUrl(),
      p: this.meta.p || this.extractPFromUrl(),
      cid: this.meta.cid,
      contextVersion: this.contextVersion
    };
    this.subtitleFetchedUrl = subtitleUrl;

    try {
      const response = (await chrome.runtime.sendMessage({
        type: "FETCH_SUBTITLE_JSON",
        url: subtitleUrl
      })) as { ok?: boolean; cues?: SubtitleCue[] } | undefined;

      if (
        reqSeq !== this.subtitleReqSeq ||
        !isContextMatch(expected, this.getCurrentRequestContext())
      ) {
        return;
      }

      if (response?.ok && Array.isArray(response.cues)) {
        this.subtitleCues = response.cues;
        this.recomputeSegments();
      }
    } catch {
      // 字幕为辅助信号，拉取失败静默降级
    }
  }

  private scheduleFallbackDanmakuCheck(): void {
    if (this.fallbackTimer) clearTimeout(this.fallbackTimer);
    this.fallbackTimer = setTimeout(() => {
      this.fallbackTimer = null;
      void this.tryFallbackDanmakuFetch();
    }, 2500);
  }

  private async tryFallbackDanmakuFetch(): Promise<void> {
    const cid = this.meta.cid;
    if (
      !cid ||
      this.allDanmakus.length > 0 ||
      this.fallbackDanmakuFetchedCid === cid
    ) {
      return;
    }

    const expected = {
      bvid: this.meta.bvid || this.extractBvidFromUrl(),
      p: this.meta.p || this.extractPFromUrl(),
      cid,
      contextVersion: this.contextVersion
    };

    this.fallbackDanmakuFetchedCid = cid;
    try {
      const response = await fetch(
        `https://api.bilibili.com/x/v2/dm/web/seg.so?type=1&oid=${encodeURIComponent(cid)}&segment_index=1`,
        { credentials: "include" }
      );
      if (!response.ok) return;
      const buf = await response.arrayBuffer();
      if (!isContextMatch(expected, this.getCurrentRequestContext())) {
        return;
      }

      const items = decodeDanmakuSeg(new Uint8Array(buf));
      if (items.length > 0) {
        this.danmakuSegments.set(1, items);
        this.rebuildDanmakuList();
        this.recomputeSegments();
      }
    } catch {
      // 静默降级，绝不重试防 412
    }
  }

  private rebuildDanmakuList(): void {
    const merged: DanmakuItem[] = [];
    for (const list of this.danmakuSegments.values()) {
      merged.push(...list);
    }
    this.allDanmakus = merged;
  }

  private scheduleRecompute(): void {
    if (this.recomputeTimer) clearTimeout(this.recomputeTimer);
    this.recomputeTimer = setTimeout(() => {
      this.recomputeTimer = null;
      this.recomputeSegments();
    }, 350);
  }

  private getDomDescFallback(): string {
    if (this.meta.desc) return this.meta.desc;
    const descEl = document.querySelector("#v_desc .desc-info-text, #v_desc");
    return descEl?.textContent?.trim() || "";
  }

  private recomputeSegments(): void {
    const duration = this.currentVideo?.duration || this.meta.duration || 0;
    if (duration <= 0) {
      this.resolvedSegments = mergeAndResolveSegments([
        this.localSegments,
        this.upstreamSegments
      ]);
      this.previewBar.update(this.resolvedSegments, 0);
      this.onStateChange();
      return;
    }

    const desc = this.getDomDescFallback();
    const textResult = analyzeTextSources({
      desc,
      viewPoints: this.viewPoints,
      comments: this.comments,
      duration
    });

    const danmakuSegments = analyzeDanmaku({
      danmakus: this.allDanmakus,
      duration,
      commercialPrior: textResult.commercialPrior,
      commentTargets: textResult.commentTargets
    });

    const subtitleSegments = this.getSettings().enableSubtitleDetect
      ? analyzeSubtitles({
          cues: this.subtitleCues,
          duration,
          commercialPrior: textResult.commercialPrior
        })
      : [];

    this.resolvedSegments = mergeAndResolveSegments([
      this.localSegments,
      this.upstreamSegments,
      textResult.segments,
      danmakuSegments,
      subtitleSegments
    ]);

    const visible = this.getVisibleSegments();
    this.previewBar.update(visible, duration);
    this.onStateChange();
  }

  private getCategoryBehavior(seg: SkipSegment): SkipBehavior {
    const settings = this.getSettings();
    if (!settings.enabled || !settings.enableAutoSkip) return "off";

    if (seg.category === "poi_highlight") {
      return settings.showPoiHighlight ? "show" : "off";
    }

    const modeMap: Record<Exclude<SkipCategory, "poi_highlight">, SkipBehavior> = {
      sponsor: settings.skipSponsorMode,
      selfpromo: settings.skipSelfPromoMode,
      intro: settings.skipIntroMode,
      outro: settings.skipOutroMode
    };
    const configured = modeMap[seg.category];
    if (configured === "auto" && seg.confidence === "medium") {
      return "manual";
    }
    return configured;
  }

  private getVisibleSegments(): SkipSegment[] {
    return this.resolvedSegments.filter(
      (seg) => this.getCategoryBehavior(seg) !== "off"
    );
  }

  private onTimeUpdate(video: HTMLVideoElement): void {
    const settings = this.getSettings();
    if (!settings.enabled || !settings.enableAutoSkip) return;
    if (video.paused || video.seeking || !Number.isFinite(video.currentTime)) {
      return;
    }

    const nowTime = video.currentTime;
    const duration = video.duration || this.meta.duration || 0;

    for (const seg of this.resolvedSegments) {
      if (seg.actionType === "poi") continue;
      if (nowTime < seg.start || nowTime >= seg.end - 0.35) continue;

      const behavior = this.getCategoryBehavior(seg);
      if (behavior === "off" || behavior === "show") continue;
      if (this.undoBypassId === seg.id) continue;

      if (behavior === "auto") {
        if (this.skippedIds.has(seg.id)) continue;
        this.performSkip(video, seg, duration, true);
        break;
      }

      if (behavior === "manual") {
        if (
          this.dismissedManualIds.has(seg.id) ||
          (this.notice.getMode() === "manual" &&
            this.notice.getSegmentId() === seg.id)
        ) {
          continue;
        }
        this.dismissedManualIds.add(seg.id);
        if (settings.showSkipNotice) {
          this.notice.showManual(
            seg,
            `${formatTime(seg.start)}-${formatTime(seg.end)}`,
            () => this.performSkip(video, seg, duration, false)
          );
        }
        break;
      }
    }
  }

  private performSkip(
    video: HTMLVideoElement,
    seg: SkipSegment,
    duration: number,
    isAuto: boolean
  ): void {
    const fromTime = video.currentTime;
    const targetTime =
      duration > 0 ? Math.min(seg.end, Math.max(0, duration - 0.3)) : seg.end;

    this.skippedIds.add(seg.id);
    video.currentTime = targetTime;

    const saved = Math.max(0, targetTime - fromTime);
    if (saved > 0.5) {
      void this.incrementSavedTime(saved);
    }

    if (isAuto && this.getSettings().showSkipNotice) {
      this.lastUndoFromTime = fromTime;
      this.notice.showSkipped(seg, () => {
        this.undoBypassId = seg.id;
        video.currentTime = this.lastUndoFromTime;
      });
    }
  }

  private async incrementSavedTime(seconds: number): Promise<void> {
    try {
      const stored = await localStorageGet({ savedSecondsTotal: 0 });
      await localStorageSet({
        savedSecondsTotal: Math.round((stored.savedSecondsTotal || 0) + seconds)
      });
    } catch {
      // 忽略统计写入错误
    }
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (this.notice.getMode() === "hidden") return;
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
    ) {
      return;
    }

    if (this.notice.getMode() === "manual" && event.code === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      this.notice.triggerPrimaryAction();
    } else if (
      this.notice.getMode() === "skipped" &&
      event.code === "Backspace"
    ) {
      event.preventDefault();
      event.stopPropagation();
      this.notice.triggerPrimaryAction();
    }
  }
}
