import { DEFAULT_SETTINGS, type HelperSettings } from "../shared/settings.ts";
import {
  SKIP_CATEGORY_META,
  type SkipCategory,
  type SkipSegment,
  type SubtitleCue
} from "../shared/skipTypes.ts";
import { syncStorageGet, syncStorageSet } from "../shared/storage.ts";

interface UpstreamCacheEntry {
  expiresAt: number;
  segments: SkipSegment[];
}

interface SubtitleCacheEntry {
  expiresAt: number;
  cues: SubtitleCue[];
}

const upstreamCache = new Map<string, UpstreamCacheEntry>();
const subtitleCache = new Map<string, SubtitleCacheEntry>();
const VALID_CATEGORIES = new Set<SkipCategory>([
  "sponsor",
  "selfpromo",
  "intro",
  "outro",
  "poi_highlight"
]);

async function sha256HexPrefix(text: string, length = 4): Promise<string> {
  const encoded = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, "0");
    if (hex.length >= length) break;
  }
  return hex.slice(0, length);
}

async function fetchUpstreamSponsorBlock(
  youtubeId: string
): Promise<SkipSegment[]> {
  const cached = upstreamCache.get(youtubeId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.segments;
  }

  const hashPrefix = await sha256HexPrefix(youtubeId, 4);
  const categories = encodeURIComponent(
    JSON.stringify(["sponsor", "selfpromo", "intro", "outro", "poi_highlight"])
  );
  const actionTypes = encodeURIComponent(JSON.stringify(["skip", "poi"]));
  const apiUrl = `https://sponsor.ajay.app/api/skipSegments/${hashPrefix}?service=YouTube&categories=${categories}&actionTypes=${actionTypes}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const response = await fetch(apiUrl, { signal: controller.signal });
    if (response.status === 404) {
      upstreamCache.set(youtubeId, {
        expiresAt: Date.now() + 10 * 60 * 1000,
        segments: []
      });
      return [];
    }
    if (!response.ok) {
      throw new Error(`SponsorBlock HTTP ${response.status}`);
    }

    const payload = (await response.json()) as {
      videoID?: string;
      segments?: {
        UUID?: string;
        category?: string;
        segment?: [number, number];
        votes?: number;
        actionType?: string;
      }[];
    }[];

    const matched = Array.isArray(payload)
      ? payload.find((entry) => entry.videoID === youtubeId)
      : undefined;

    const segments: SkipSegment[] = [];
    for (const seg of matched?.segments || []) {
      const cat = seg.category as SkipCategory;
      if (!VALID_CATEGORIES.has(cat)) continue;
      if (typeof seg.votes === "number" && seg.votes < 0) continue;
      if (!Array.isArray(seg.segment) || seg.segment.length < 2) continue;

      const start = Number(seg.segment[0]);
      const end = Number(seg.segment[1]);
      if (!Number.isFinite(start) || !Number.isFinite(end)) continue;

      const isPoi = seg.actionType === "poi" || cat === "poi_highlight";
      if (!isPoi && end <= start) continue;

      segments.push({
        id: `sb_${seg.UUID || `${Math.round(start)}_${Math.round(end)}`}`,
        start,
        end: isPoi ? start : end,
        category: cat,
        actionType: isPoi ? "poi" : "skip",
        confidence: "high",
        score: 0.96,
        source: "upstream_sb",
        label: `${SKIP_CATEGORY_META[cat].label} (SponsorBlock)`
      });
    }

    upstreamCache.set(youtubeId, {
      expiresAt: Date.now() + 30 * 60 * 1000,
      segments
    });
    return segments;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchSubtitleJson(rawUrl: string): Promise<SubtitleCue[]> {
  const url = rawUrl.startsWith("//") ? `https:${rawUrl}` : rawUrl;
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error("无效的字幕地址");
  }

  if (
    parsedUrl.protocol !== "https:" ||
    !parsedUrl.hostname.endsWith(".hdslb.com")
  ) {
    throw new Error("不支持的字幕域名");
  }

  const cached = subtitleCache.get(url);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.cues;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`Subtitle HTTP ${response.status}`);
    }

    const payload = (await response.json()) as {
      body?: { from?: number; to?: number; content?: string }[];
    };
    const cues: SubtitleCue[] = [];
    for (const row of payload?.body || []) {
      const content = String(row?.content ?? "").trim();
      const from = Number(row?.from);
      const to = Number(row?.to);
      if (!content || !Number.isFinite(from) || !Number.isFinite(to)) continue;
      cues.push({ from, to, content });
    }

    subtitleCache.set(url, {
      expiresAt: Date.now() + 20 * 60 * 1000,
      cues
    });
    return cues;
  } finally {
    clearTimeout(timer);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void syncStorageGet(DEFAULT_SETTINGS).then((current) => {
    const missing: Partial<HelperSettings> = {};
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS) as [
      keyof HelperSettings,
      HelperSettings[keyof HelperSettings]
    ][]) {
      if (current[key] === undefined) {
        (missing as Record<string, unknown>)[key] = value;
      }
    }
    if (Object.keys(missing).length > 0) {
      return syncStorageSet(missing);
    }
  });
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "PING") {
    sendResponse({ ok: true });
    return false;
  }

  if (message?.type === "FETCH_UPSTREAM_SB" && typeof message.youtubeId === "string") {
    void fetchUpstreamSponsorBlock(message.youtubeId)
      .then((segments) => sendResponse({ ok: true, segments }))
      .catch((error) =>
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "查询失败",
          segments: []
        })
      );
    return true;
  }

  if (message?.type === "FETCH_SUBTITLE_JSON" && typeof message.url === "string") {
    void fetchSubtitleJson(message.url)
      .then((cues) => sendResponse({ ok: true, cues }))
      .catch((error) =>
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "字幕加载失败",
          cues: []
        })
      );
    return true;
  }

  return false;
});
