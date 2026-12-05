import { BRIDGE_EVENTS } from "../shared/bridge.ts";
import { decodeDanmakuSeg } from "../shared/danmakuProto.ts";
import type {
  VideoCommentItem,
  VideoContextMeta,
  VideoViewPoint
} from "../shared/skipTypes.ts";
import {
  type RawBiliSubtitleTrack,
  selectBestSubtitleUrl
} from "../shared/subtitleAnalyzer.ts";

interface RouteSnapshot {
  requestBvid: string;
  requestP: number;
}

function capturePageRouteSnapshot(): RouteSnapshot {
  const bvidMatch = location.pathname.match(/\/(BV[0-9A-Za-z]+)/i);
  const pRaw = Number(new URLSearchParams(location.search).get("p") || "1");
  return {
    requestBvid: bvidMatch?.[1] || "",
    requestP: Number.isFinite(pRaw) && pRaw >= 1 ? Math.floor(pRaw) : 1
  };
}

function dispatchBridgeEvent<T>(eventName: string, detail: T): void {
  try {
    window.dispatchEvent(new CustomEvent(eventName, { detail }));
  } catch {
    // 忽略跨世界事件派发异常
  }
}

function extractQueryParam(url: string, key: string): string {
  try {
    return new URL(url, location.origin).searchParams.get(key) || "";
  } catch {
    return "";
  }
}

function readInitialStateMeta(): VideoContextMeta | null {
  try {
    const state = (
      window as unknown as { __INITIAL_STATE__?: Record<string, unknown> }
    ).__INITIAL_STATE__;
    if (!state || typeof state !== "object") return null;

    const videoData = state.videoData as Record<string, unknown> | undefined;
    const bvid = String(videoData?.bvid ?? state.bvid ?? "");
    const aid = String(videoData?.aid ?? state.aid ?? "");
    const p = Math.max(1, Number(state.p ?? 1) || 1);
    const pages = Array.isArray(videoData?.pages)
      ? (videoData.pages as Record<string, unknown>[])
      : [];
    const currentPage =
      pages.find((item) => Number(item.page) === p) || pages[0];

    const cid = String(
      currentPage?.cid ?? state.cid ?? videoData?.cid ?? ""
    );
    if (!bvid && !cid) return null;

    const snapshot = capturePageRouteSnapshot();
    return {
      bvid,
      aid,
      cid,
      p,
      title: String(videoData?.title ?? ""),
      desc: String(videoData?.desc ?? ""),
      duration: Number(currentPage?.duration ?? videoData?.duration ?? 0) || 0,
      requestBvid: snapshot.requestBvid || bvid,
      requestP: snapshot.requestP || p
    };
  } catch {
    return null;
  }
}

function handleViewJson(raw: unknown, snapshot: RouteSnapshot): void {
  if (!raw || typeof raw !== "object") return;
  const data = (raw as Record<string, unknown>).data as
    | Record<string, unknown>
    | undefined;
  if (!data || typeof data !== "object") return;

  const bvid = String(data.bvid ?? "");
  const aid = String(data.aid ?? "");
  const p = snapshot.requestP;
  const pages = Array.isArray(data.pages)
    ? (data.pages as Record<string, unknown>[])
    : [];
  const currentPage = pages.find((item) => Number(item.page) === p) || pages[0];
  const cid = String(currentPage?.cid ?? data.cid ?? "");
  if (!bvid && !cid) return;

  const meta: VideoContextMeta = {
    bvid,
    aid,
    cid,
    p,
    title: String(data.title ?? ""),
    desc: String(data.desc ?? ""),
    duration: Number(currentPage?.duration ?? data.duration ?? 0) || 0,
    requestBvid: snapshot.requestBvid || bvid,
    requestP: snapshot.requestP
  };
  dispatchBridgeEvent(BRIDGE_EVENTS.VIDEO_META, meta);
}

function handlePlayerJson(
  raw: unknown,
  url: string,
  snapshot: RouteSnapshot
): void {
  if (!raw || typeof raw !== "object") return;
  const data = (raw as Record<string, unknown>).data as
    | Record<string, unknown>
    | undefined;
  if (!data || typeof data !== "object") return;

  const rawPoints = Array.isArray(data.view_points)
    ? (data.view_points as Record<string, unknown>[])
    : [];

  const viewPoints: VideoViewPoint[] = rawPoints
    .map((vp) => ({
      from: Number(vp.from ?? 0),
      to: Number(vp.to ?? 0),
      content: String(vp.content ?? "")
    }))
    .filter(
      (vp) =>
        Number.isFinite(vp.from) &&
        Number.isFinite(vp.to) &&
        vp.to > vp.from &&
        Boolean(vp.content)
    );

  const reqBvid = extractQueryParam(url, "bvid");
  const reqCid = extractQueryParam(url, "cid");

  if (viewPoints.length > 0) {
    dispatchBridgeEvent(BRIDGE_EVENTS.PLAYER_CHAPTERS, {
      viewPoints,
      bvid: reqBvid,
      cid: reqCid,
      requestBvid: snapshot.requestBvid,
      requestP: snapshot.requestP
    });
  }

  const subtitleObj = data.subtitle as
    | { subtitles?: RawBiliSubtitleTrack[] }
    | undefined;
  const subtitleUrl = selectBestSubtitleUrl(subtitleObj?.subtitles || []);
  if (subtitleUrl) {
    dispatchBridgeEvent(BRIDGE_EVENTS.PLAYER_SUBTITLES, {
      subtitleUrl,
      bvid: reqBvid,
      cid: reqCid,
      requestBvid: snapshot.requestBvid,
      requestP: snapshot.requestP
    });
  }
}

function extractReplyText(reply: Record<string, unknown>): string {
  const content = reply.content as Record<string, unknown> | undefined;
  return String(content?.message ?? "");
}

function handleReplyJson(
  raw: unknown,
  url: string,
  snapshot: RouteSnapshot
): void {
  if (!raw || typeof raw !== "object") return;
  const data = (raw as Record<string, unknown>).data as
    | Record<string, unknown>
    | undefined;
  if (!data || typeof data !== "object") return;

  const comments: VideoCommentItem[] = [];
  const seenTexts = new Set<string>();
  const addComment = (item: Record<string, unknown> | undefined, isTop: boolean) => {
    if (!item || typeof item !== "object") return;
    const text = extractReplyText(item);
    if (!text || seenTexts.has(text)) return;
    seenTexts.add(text);
    comments.push({
      text,
      likes: Number(item.like ?? 0) || 0,
      isTop
    });
  };

  const upper = data.upper as { top?: Record<string, unknown> } | undefined;
  if (upper?.top) {
    addComment(upper.top, true);
  }

  const topReplies = Array.isArray(data.top_replies)
    ? (data.top_replies as Record<string, unknown>[])
    : [];
  for (const item of topReplies) {
    addComment(item, true);
  }

  const replies = Array.isArray(data.replies)
    ? (data.replies as Record<string, unknown>[])
    : [];
  for (const item of replies.slice(0, 12)) {
    addComment(item, false);
  }

  if (comments.length > 0) {
    dispatchBridgeEvent(BRIDGE_EVENTS.REPLY_LIST, {
      comments,
      oid: extractQueryParam(url, "oid"),
      requestBvid: snapshot.requestBvid,
      requestP: snapshot.requestP
    });
  }
}

function handleDanmakuBuffer(
  url: string,
  buffer: ArrayBuffer,
  snapshot: RouteSnapshot
): void {
  const oid = extractQueryParam(url, "oid");
  const segmentIndex = Number(extractQueryParam(url, "segment_index") || "1");
  const items = decodeDanmakuSeg(new Uint8Array(buffer));
  if (!items.length) return;
  dispatchBridgeEvent(BRIDGE_EVENTS.DANMAKU_SEG, {
    oid,
    segmentIndex,
    items,
    requestBvid: snapshot.requestBvid,
    requestP: snapshot.requestP
  });
}

type InterceptKind = "danmaku" | "player" | "view" | "reply";

function detectInterceptKind(url: string): InterceptKind | null {
  if (url.includes("/x/v2/dm/web/seg.so")) return "danmaku";
  if (url.includes("/x/player/wbi/v2")) return "player";
  if (url.includes("/x/web-interface/view")) return "view";
  if (
    url.includes("/x/v2/reply/wbi/main") ||
    url.includes("/x/v2/reply/main") ||
    url.includes("/x/v2/reply?")
  ) {
    return "reply";
  }
  return null;
}

function installFetchObserver(): void {
  const nativeFetch = window.fetch;
  if (typeof nativeFetch !== "function") return;

  window.fetch = function observedFetch(
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> {
    const url =
      typeof input === "string"
        ? input
        : input instanceof Request
          ? input.url
          : input?.toString?.() || "";
    const kind = url ? detectInterceptKind(url) : null;
    const snapshot = kind ? capturePageRouteSnapshot() : null;

    const promise = nativeFetch.call(this, input, init);
    if (!kind || !snapshot) return promise;

    return promise.then((response) => {
      try {
        if (response.ok) {
          const cloned = response.clone();
          if (kind === "danmaku") {
            void cloned
              .arrayBuffer()
              .then((buf) => handleDanmakuBuffer(url, buf, snapshot))
              .catch(() => {});
          } else {
            void cloned
              .json()
              .then((json) => {
                if (kind === "view") handleViewJson(json, snapshot);
                else if (kind === "player") handlePlayerJson(json, url, snapshot);
                else if (kind === "reply") handleReplyJson(json, url, snapshot);
              })
              .catch(() => {});
          }
        }
      } catch {
        // 严格只读：异常绝不影响原始响应
      }
      return response;
    });
  };
}

function installXhrObserver(): void {
  const xhrProto = XMLHttpRequest.prototype;
  const nativeOpen = xhrProto.open;
  const nativeSend = xhrProto.send;
  const urlSymbol = Symbol("xbs_xhr_url");

  type ObservedXhr = XMLHttpRequest & { [urlSymbol]?: string };

  xhrProto.open = function observedOpen(
    method: string,
    url: string | URL,
    asyncFlag?: boolean,
    username?: string | null,
    password?: string | null
  ): void {
    (this as ObservedXhr)[urlSymbol] =
      typeof url === "string" ? url : url.toString();
    return nativeOpen.call(
      this,
      method,
      url,
      asyncFlag ?? true,
      username ?? null,
      password ?? null
    );
  };

  xhrProto.send = function observedSend(
    body?: Document | XMLHttpRequestBodyInit | null
  ): void {
    const xhr = this as ObservedXhr;
    const url = xhr[urlSymbol] || "";
    const kind = url ? detectInterceptKind(url) : null;

    if (kind) {
      const snapshot = capturePageRouteSnapshot();
      xhr.addEventListener("load", () => {
        try {
          if (xhr.status < 200 || xhr.status >= 300) return;
          if (kind === "danmaku") {
            if (xhr.response instanceof ArrayBuffer) {
              handleDanmakuBuffer(url, xhr.response, snapshot);
            }
            return;
          }

          const json =
            xhr.responseType === "json"
              ? xhr.response
              : typeof xhr.responseText === "string"
                ? JSON.parse(xhr.responseText)
                : null;
          if (!json) return;

          if (kind === "view") handleViewJson(json, snapshot);
          else if (kind === "player") handlePlayerJson(json, url, snapshot);
          else if (kind === "reply") handleReplyJson(json, url, snapshot);
        } catch {
          // 严格只读：忽略解析错误
        }
      });
    }

    return nativeSend.call(this, body);
  };
}

function installHistoryHook(): void {
  const dispatchRouteChange = () => {
    try {
      dispatchBridgeEvent(BRIDGE_EVENTS.ROUTE_CHANGE, { href: location.href });
    } catch {
      // 忽略异常
    }
  };

  const wrap = <T extends (...args: never[]) => unknown>(method: T): T => {
    return function wrappedHistoryMethod(
      this: History,
      ...args: Parameters<T>
    ): ReturnType<T> {
      const result = method.apply(this, args) as ReturnType<T>;
      dispatchRouteChange();
      return result;
    } as T;
  };

  history.pushState = wrap(history.pushState);
  history.replaceState = wrap(history.replaceState);
  window.addEventListener("popstate", dispatchRouteChange);
}

window.addEventListener(BRIDGE_EVENTS.REQUEST_VIDEO_META, () => {
  const meta = readInitialStateMeta();
  if (meta) dispatchBridgeEvent(BRIDGE_EVENTS.VIDEO_META, meta);
});

installFetchObserver();
installXhrObserver();
installHistoryHook();
