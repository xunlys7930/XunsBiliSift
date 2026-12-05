import { BRIDGE_EVENTS, type NetworkPayloadKind } from "../shared/bridge.ts";

function detectNetworkPayloadKind(url: string): NetworkPayloadKind | null {
  if (url.includes("/x/v2/dm/web/seg.so")) return "danmaku";
  if (url.includes("/x/player/wbi/v2")) return "player";
  if (url.includes("/x/web-interface/view")) return "view";
  return null;
}

function notifyNetworkPayload(url: string): void {
  const kind = detectNetworkPayloadKind(url);
  if (!kind) return;
  try {
    window.dispatchEvent(
      new CustomEvent(BRIDGE_EVENTS.NETWORK_PAYLOAD, {
        detail: { kind, url }
      })
    );
  } catch {
    // 忽略事件派发异常
  }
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

    if (url) notifyNetworkPayload(url);
    return nativeFetch.call(this, input, init);
  };
}

function installXhrObserver(): void {
  const xhrProto = XMLHttpRequest.prototype;
  const nativeOpen = xhrProto.open;
  const urlSymbol = Symbol("xbs_xhr_url");

  type ObservedXhr = XMLHttpRequest & { [urlSymbol]?: string };

  xhrProto.open = function observedOpen(
    method: string,
    url: string | URL,
    asyncFlag?: boolean,
    username?: string | null,
    password?: string | null
  ): void {
    const resolvedUrl = typeof url === "string" ? url : url.toString();
    (this as ObservedXhr)[urlSymbol] = resolvedUrl;
    if (resolvedUrl) notifyNetworkPayload(resolvedUrl);
    return nativeOpen.call(
      this,
      method,
      url,
      asyncFlag ?? true,
      username ?? null,
      password ?? null
    );
  };
}

function installHistoryHook(): void {
  const dispatchRouteChange = () => {
    try {
      window.dispatchEvent(
        new CustomEvent(BRIDGE_EVENTS.ROUTE_CHANGE, {
          detail: { href: location.href }
        })
      );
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

installFetchObserver();
installXhrObserver();
installHistoryHook();
