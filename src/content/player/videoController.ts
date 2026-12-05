import { isHomePathname, isVideoPathname } from "../../shared/routeRules.ts";
import { RATE_OPTIONS, type HelperSettings } from "../../shared/settings.ts";

export function isVideoRoute(): boolean {
  return isVideoPathname(location.pathname);
}

export function isHomeRoute(): boolean {
  if (isHomePathname(location.pathname, location.hostname)) return true;
  if (location.hostname === "www.bilibili.com" && !isVideoRoute()) {
    return Boolean(
      document.querySelector(
        ".recommended-container_floor-aside .container, .feed2 .container"
      )
    );
  }
  return false;
}

export function isSearchRoute(): boolean {
  return location.hostname === "search.bilibili.com";
}

export function isDynamicRoute(): boolean {
  return location.hostname === "t.bilibili.com";
}

export function getPlayerVideo(): HTMLVideoElement | null {
  const videos = [...document.querySelectorAll("video")];
  if (!videos.length) return null;

  return videos.sort((a, b) => {
    const aRect = a.getBoundingClientRect();
    const bRect = b.getBoundingClientRect();
    return bRect.width * bRect.height - aRect.width * aRect.height;
  })[0];
}

export function formatRate(value: number): string {
  return Number(value).toFixed(2).replace(/\.00$/, "").replace(/0$/, "");
}

export function formatTime(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return [hours, minutes, rest]
    .filter((_, index) => hours > 0 || index > 0)
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    const input = document.createElement("textarea");
    input.value = text;
    input.setAttribute("readonly", "");
    input.style.cssText = "position:fixed;left:-9999px;top:-9999px";
    document.documentElement.appendChild(input);
    input.select();
    const copied = document.execCommand("copy");
    input.remove();
    if (!copied) throw new Error("浏览器拒绝了剪贴板操作");
  }
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("无法生成截图文件"));
      }, "image/png");
    } catch (error) {
      reject(error);
    }
  });
}

export class VideoController {
  public currentVideo: HTMLVideoElement | null = null;
  private readonly boundVideos = new WeakSet<HTMLVideoElement>();
  private lastVideoKey = "";
  private protectRateUntil = 0;
  private applyingRate = false;
  private lastPlayingAt = 0;
  private lastUserPauseIntentAt = 0;
  private persistRateTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly getSettings: () => HelperSettings;
  private readonly onPersistRate: (rate: number) => Promise<void>;
  private readonly onUiRefresh: () => void;

  constructor(options: {
    getSettings: () => HelperSettings;
    onPersistRate: (rate: number) => Promise<void>;
    onUiRefresh: () => void;
  }) {
    this.getSettings = options.getSettings;
    this.onPersistRate = options.onPersistRate;
    this.onUiRefresh = options.onUiRefresh;
  }

  public resetRoute(): void {
    this.currentVideo = null;
    this.lastVideoKey = "";
  }

  public bindVideo(video: HTMLVideoElement): void {
    this.currentVideo = video;
    const videoKey = `${location.pathname}${location.search}`;
    if (videoKey !== this.lastVideoKey) {
      this.lastVideoKey = videoKey;
      this.protectRateUntil = Date.now() + 2000;
    }

    if (!this.boundVideos.has(video)) {
      this.boundVideos.add(video);

      const reapplyOnMediaReady = () => {
        this.protectRateUntil = Date.now() + 1200;
        this.applyRateToVideo(video);
        this.onUiRefresh();
      };

      video.addEventListener("loadedmetadata", reapplyOnMediaReady);
      video.addEventListener("canplay", reapplyOnMediaReady);
      video.addEventListener("playing", () => {
        this.lastPlayingAt = Date.now();
        reapplyOnMediaReady();
      });
      video.addEventListener("timeupdate", () => {
        if (!video.paused) {
          this.lastPlayingAt = Date.now();
        }
      });

      const playerArea = video.closest(".bpx-player-container, .bilibili-player-area");
      playerArea?.addEventListener(
        "pointerdown",
        () => {
          this.lastUserPauseIntentAt = Date.now();
        },
        true
      );
      document.addEventListener(
        "keydown",
        (event) => {
          if (event.code === "Space") {
            this.lastUserPauseIntentAt = Date.now();
          }
        },
        true
      );

      video.addEventListener("ratechange", () => {
        const settings = this.getSettings();
        if (this.applyingRate) {
          this.onUiRefresh();
          return;
        }

        const nextRate = Number(video.playbackRate);
        if (!Number.isFinite(nextRate) || nextRate <= 0) return;

        if (
          settings.enabled &&
          settings.rememberPlaybackRate &&
          Date.now() <= this.protectRateUntil &&
          Math.abs(nextRate - 1) < 0.001 &&
          Math.abs(settings.playbackRate - 1) > 0.001
        ) {
          this.applyRateToVideo(video);
          return;
        }

        this.onUiRefresh();
        if (!settings.enabled || !settings.rememberPlaybackRate) return;

        settings.playbackRate = nextRate;
        if (this.persistRateTimer) clearTimeout(this.persistRateTimer);
        this.persistRateTimer = setTimeout(() => {
          void this.onPersistRate(nextRate);
        }, 250);
      });
    }

    this.applyRateToVideo(video);
  }

  public resumeIfPausedByPopup(): void {
    const video = this.currentVideo;
    if (!video || !video.paused || video.ended) return;

    const now = Date.now();
    const recentlyPlaying = now - this.lastPlayingAt < 2500;
    const recentlyPausedByUser = now - this.lastUserPauseIntentAt < 1200;
    if (recentlyPlaying && !recentlyPausedByUser) {
      void video.play().catch(() => {});
    }
  }

  public applyRateToVideo(video: HTMLVideoElement): void {
    const settings = this.getSettings();
    if (!settings.enabled || !settings.rememberPlaybackRate) return;
    const rate = Number(settings.playbackRate);
    if (!Number.isFinite(rate) || rate <= 0) return;
    if (Math.abs(video.playbackRate - rate) <= 0.001) return;

    this.applyingRate = true;
    try {
      video.playbackRate = rate;
    } finally {
      setTimeout(() => {
        this.applyingRate = false;
      }, 0);
    }
  }

  public requireVideo(): HTMLVideoElement {
    const video = getPlayerVideo();
    if (!video) throw new Error("没有找到正在播放的视频");
    this.currentVideo = video;
    return video;
  }

  public async cycleRate(): Promise<{ rate: number }> {
    const video = this.requireVideo();
    const settings = this.getSettings();
    const current = video.playbackRate;
    const exactIndex = RATE_OPTIONS.findIndex(
      (rate) => Math.abs(rate - current) < 0.01
    );
    const nextRate =
      exactIndex >= 0
        ? RATE_OPTIONS[(exactIndex + 1) % RATE_OPTIONS.length]
        : RATE_OPTIONS.find((rate) => rate > current) || RATE_OPTIONS[0];

    this.protectRateUntil = 0;
    this.applyingRate = true;
    try {
      video.playbackRate = nextRate;
    } finally {
      setTimeout(() => {
        this.applyingRate = false;
      }, 0);
    }

    settings.playbackRate = nextRate;
    if (settings.rememberPlaybackRate) {
      await this.onPersistRate(nextRate);
    }
    this.onUiRefresh();
    return { rate: nextRate };
  }

  public async copyTimestamp(): Promise<{ url: string; seconds: number }> {
    const video = this.requireVideo();
    const seconds = Math.max(0, Math.floor(video.currentTime));
    const url = new URL(location.href);
    url.searchParams.set("t", String(seconds));
    await copyText(url.toString());
    return { url: url.toString(), seconds };
  }

  public async screenshotVideo(): Promise<{ width: number; height: number }> {
    const video = this.requireVideo();
    if (!video.videoWidth || !video.videoHeight) {
      throw new Error("视频画面还没有加载完成");
    }

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("当前浏览器不支持视频截帧");

    try {
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await canvasToBlob(canvas);
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const pageId = location.pathname
        .split("/")
        .filter(Boolean)
        .pop()
        ?.replace(/[^a-zA-Z0-9_-]/g, "-");
      link.href = blobUrl;
      link.download = `bilibili-${pageId || "video"}-${Math.floor(
        video.currentTime
      )}s.png`;
      document.documentElement.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch (error) {
      if (error instanceof DOMException && error.name === "SecurityError") {
        throw new Error("视频源限制了截帧，请刷新页面后重试");
      }
      throw error;
    }

    return { width: canvas.width, height: canvas.height };
  }
}
