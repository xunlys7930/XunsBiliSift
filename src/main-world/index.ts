import { BRIDGE_EVENTS } from "../shared/bridge.ts";
import { decodeDanmakuSeg } from "../shared/danmakuProto.ts";
import type {
  VideoCommentItem,
  VideoContextMeta,
  VideoViewPoint
} from "../shared/skipTypes.ts";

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

    return {
      bvid,
      aid,
      cid,
      p,
      title: String(videoData?.title ?? ""),
      desc: String(videoData?.desc ?? ""),
      duration: Number(currentPage?.duration ?? videoData?.duration ?? 0) || 0
    };
  } catch {
    return null;
  }
}

function handleViewJson(raw: unknown): void {
  if (!raw || typeof raw !== "object") return;
  const data = (raw as Record<string, unknown>).data as
    | Record<string, unknown>
    | undefined;
  if (!data || typeof data !== "object") return;

  const bvid = String(data.bvid ?? "");
  const aid = String(data.aid ?? "");
  const p = Math.max(1, Number(extractQueryParam(location.href, "p")) || 1);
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
    duration: Number(currentPage?.duration ?? data.duration ?? 0) || 0
  };
  dispatchBridgeEvent(BRIDGE_EVENTS.VIDEO_META, meta);
}

function handlePlayerJson(raw: unknown): void {
  if (!raw || typeof raw !== "object") return;
  const data = (raw as Record<string, unknown>).data as
    | Record<string, unknown>
    | undefined;
  if (!data || typeof data !== "object") return;

  const rawPoints = Array.isArray(data.view_points)
    ? (data.view_points as Record<string, unknown>[])
    : [];
  if (!rawPoints.length) return;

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

  if (viewPoints.length > 0) {
    dispatchBridgeEvent(BRIDGE_EVENTS.PLAYER_CHAPTERS, { viewPoints });
  }
}

function extractReplyText(reply: Record<string, unknown>): string {
  const content = reply.content as Record<string, unknown> | undefined;
  return String(content?.message ?? "");
}

function handleReplyJson(raw: unknown): void {
  if (!raw || typeof raw !== "object") return;
  const data = (raw as Record<string, unknown>).data as
    | Record<string, unknown>
    | undefined;
  if (!data || typeof data !== "object") return;

  const comments: VideoCommentItem[] = [];
  const topReplies = Array.isArray(data.top_replies)
    ? (data.top_replies as Record<string, unknown>[])
    : [];
  for (const item of topReplies) {
    const text = extractReplyText(item);
    if (text) {
      comments.push({
        text,
        likes: Number(item.like ?? 0) || 0,
        isTop: true
      });
    }
  }

  const replies = Array.isArray(data.replies)
    ? (data.replies as Record<string, unknown>[])
    : [];
  for (const item of replies.slice(0, 12)) {
    const text = extractReplyText(item);
    if (text) {
      comments.push({
        text,
        likes: Number(item.like ?? 0) || 0,
        isTop: false
      });
    }
  }

  if (comments.length > 0) {
    dispatchBridgeEvent(BRIDGE_EVENTS.REPLY_LIST, { comments });
  }
}

function handleDanmakuBuffer(url: string, buffer: ArrayBuffer): void {
  const oid = extractQueryParam(url, "oid");
  const segmentIndex = Number(extractQueryParam(url, "segment_index") || "1");
  const items = decodeDanmakuSeg(new Uint8Array(buffer));
  if (!items.length) return;
  dispatchBridgeEvent(BRIDGE_EVENTS.DANMAKU_SEG, {
    oid,
    segmentIndex,
    items
  });
}

type InterceptKind = "danmaku" | "player" | "view" | "reply";

function detectInterceptKind(url: string): InterceptKind | null {
  if (url.includes("/x/v2/dm/web/seg.so")) return "danmaku";
  if (url.includes("/x/player/wbi/v2")) return "player";
  if (url.includes("/x/web-interface/view")) return "view";
  if (url.includes("/x/v2/reply/wbi/main")) return "reply";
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

    const promise = nativeFetch.call(this, input, init);
    if (!kind) return promise;

    return promise.then((response) => {
      try {
        if (response.ok) {
          const cloned = response.clone();
          if (kind === "danmaku") {
            void cloned
              .arrayBuffer()
              .then((buf) => handleDanmakuBuffer(url, buf))
              .catch(() => {});
          } else {
            void cloned
              .json()
              .then((json) => {
                if (kind === "view") handleViewJson(json);
                else if (kind === "player") handlePlayerJson(json);
                else if (kind === "reply") handleReplyJson(json);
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
      xhr.addEventListener("load", () => {
        try {
          if (xhr.status < 200 || xhr.status >= 300) return;
          if (kind === "danmaku") {
            if (xhr.response instanceof ArrayBuffer) {
              handleDanmakuBuffer(url, xhr.response);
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

          if (kind === "view") handleViewJson(json);
          else if (kind === "player") handlePlayerJson(json);
          else if (kind === "reply") handleReplyJson(json);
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
