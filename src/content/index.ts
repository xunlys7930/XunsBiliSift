import { BRIDGE_EVENTS } from "../shared/bridge.ts";
import {
  DEFAULT_SETTINGS,
  type HelperSettings,
  type PageState,
  type PanelPosition
} from "../shared/settings.ts";
import {
  localStorageGet,
  localStorageSet,
  syncStorageGet,
  syncStorageSet
} from "../shared/storage.ts";
import {
  ROOT_ID,
  filtersNeedScanning,
  scanFilteredCards
} from "./filters/domFilter.ts";
import { HomeRefillGuardian } from "./filters/homeRefill.ts";
import { AutoLoginBlocker } from "./filters/loginBlocker.ts";
import { applyPageModes } from "./filters/pageModes.ts";
import {
  VideoController,
  formatRate,
  formatTime,
  getPlayerVideo,
  isDynamicRoute,
  isHomeRoute,
  isSearchRoute,
  isVideoRoute
} from "./player/videoController.ts";
import { SkipController } from "./skip/skipController.ts";
import { FloatingPanel } from "./ui/panel.ts";

let settings: HelperSettings = { ...DEFAULT_SETTINGS };
let lastUrl = location.href;
let discoverTimer: ReturnType<typeof setTimeout> | null = null;
let filterScanTimer: ReturnType<typeof setTimeout> | null = null;
const filterScanRoots = new Set<ParentNode>();

function shouldShowPanel(): boolean {
  return (
    settings.enabled &&
    settings.showFloatingPanel &&
    (isVideoRoute() || isHomeRoute() || isSearchRoute() || isDynamicRoute())
  );
}

const homeRefill = new HomeRefillGuardian(
  () => settings.enabled && isHomeRoute()
);

const loginBlocker = new AutoLoginBlocker({
  shouldBlock: () => settings.enabled && settings.hideAutoLoginModal,
  onAutoModalDismissed: () => videoController.resumeIfPausedByPopup(),
  rootElementId: ROOT_ID
});

const videoController = new VideoController({
  getSettings: () => settings,
  onPersistRate: async (rate) => {
    await syncStorageSet({ playbackRate: rate });
  },
  onUiRefresh: () => panel.render()
});

const skipController = new SkipController({
  getSettings: () => settings,
  onStateChange: () => panel.render()
});

const panel: FloatingPanel = new FloatingPanel({
  getSettings: () => settings,
  shouldShow: shouldShowPanel,
  isVideoMode: () => isVideoRoute(),
  getPlaybackRate: () =>
    videoController.currentVideo?.playbackRate || settings.playbackRate || 1,
  onAction: (action) => performAction(action),
  onSaveSettings: (values) => saveSettings(values),
  onSavePosition: (position) => localStorageSet({ panelPosition: position }),
  skipHandlers: {
    getState: () => skipController.getState(),
    getCurrentTime: () => videoController.currentVideo?.currentTime || 0,
    seekTo: (sec) => skipController.seekTo(sec),
    addLocalSegment: (params) => skipController.addLocalSegment(params),
    removeLocalSegment: (id) => skipController.removeLocalSegment(id),
    bindYouTubeId: (raw) => skipController.bindYouTubeId(raw)
  }
});

function buildPageState(): PageState {
  const isVideoPage = isVideoRoute();
  const video = isVideoPage ? getPlayerVideo() : null;
  return {
    connected: true,
    isHomePage: isHomeRoute(),
    isVideoPage,
    videoFound: Boolean(video),
    currentTime: video ? Math.floor(video.currentTime || 0) : 0,
    playbackRate: video ? video.playbackRate : settings.playbackRate,
    settings: { ...settings }
  };
}

function scheduleFilterScan(scope: Node | ParentNode | null = document): void {
  const isVideoPage = isVideoRoute();
  if (!filtersNeedScanning(settings, isVideoPage)) return;

  const root =
    scope instanceof Document || scope instanceof Element
      ? scope
      : scope?.parentElement;
  if (!root) return;

  filterScanRoots.add(root);
  if (filterScanTimer) return;

  filterScanTimer = setTimeout(() => {
    filterScanTimer = null;
    const roots = [...filterScanRoots];
    filterScanRoots.clear();
    const videoPage = isVideoRoute();
    for (const scanRoot of roots) {
      scanFilteredCards(scanRoot, settings, videoPage);
    }
    if (isHomeRoute()) {
      homeRefill.scheduleCheck(650);
    }
  }, 120);
}

function discoverVideo(): void {
  discoverTimer = null;
  if (!isVideoRoute()) {
    videoController.currentVideo = null;
    skipController.attachVideo(null);
    panel.ensure();
    return;
  }

  const video = getPlayerVideo();
  if (video) {
    videoController.bindVideo(video);
    skipController.attachVideo(video);
  } else {
    videoController.currentVideo = null;
    skipController.attachVideo(null);
  }
  panel.ensure();
}

function scheduleDiscover(): void {
  if (discoverTimer) return;
  discoverTimer = setTimeout(discoverVideo, 180);
}

async function saveSettings(values: Partial<HelperSettings>): Promise<void> {
  Object.assign(settings, values);
  applyPageModes(settings);
  loginBlocker.syncAndSweep();
  skipController.onSettingsUpdated();
  scheduleFilterScan(document);

  if (settings.enabled) {
    if (isVideoRoute()) {
      const video = getPlayerVideo();
      if (video) videoController.bindVideo(video);
    } else {
      videoController.currentVideo = null;
    }
    panel.ensure();
  } else {
    videoController.currentVideo = null;
    panel.hide();
  }

  panel.render();
  await syncStorageSet(values);
}

async function performAction(
  action: string
): Promise<Record<string, unknown>> {
  try {
    let data: Record<string, unknown> = {};
    switch (action) {
      case "toggle-panel":
        if (!settings.panelCollapsed) {
          panel.settingsPanelOpen = false;
          panel.skipPanelOpen = false;
        }
        await saveSettings({ panelCollapsed: !settings.panelCollapsed });
        break;
      case "toggle-settings":
        panel.settingsPanelOpen = !panel.settingsPanelOpen;
        if (panel.settingsPanelOpen) panel.skipPanelOpen = false;
        panel.render();
        break;
      case "close-settings":
        panel.settingsPanelOpen = false;
        panel.render();
        break;
      case "toggle-skip-panel":
        panel.skipPanelOpen = !panel.skipPanelOpen;
        if (panel.skipPanelOpen) panel.settingsPanelOpen = false;
        panel.render();
        break;
      case "close-skip-panel":
        panel.skipPanelOpen = false;
        panel.render();
        break;
      case "cycle-rate": {
        const res = await videoController.cycleRate();
        data = res;
        panel.showToast(`播放速度：${formatRate(res.rate)}×`);
        break;
      }
      case "copy-timestamp": {
        const res = await videoController.copyTimestamp();
        data = res;
        panel.showToast(`已复制 ${formatTime(res.seconds)} 的链接`);
        break;
      }
      case "screenshot": {
        const res = await videoController.screenshotVideo();
        data = res;
        panel.showToast("视频画面已保存");
        break;
      }
      default:
        throw new Error("未知操作");
    }

    return { ok: true, ...data, state: buildPageState() };
  } catch (error) {
    const message = error instanceof Error ? error.message : "操作失败";
    panel.showToast(message);
    return { ok: false, error: message, state: buildPageState() };
  }
}

function handleShortcut(event: KeyboardEvent): void {
  if (!settings.enabled || !event.altKey || !event.shiftKey) return;
  const target = event.target;
  if (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  ) {
    return;
  }

  const actions: Record<string, string> = {
    KeyR: "cycle-rate",
    KeyC: "copy-timestamp",
    KeyS: "screenshot"
  };

  const action = actions[event.code];
  if (!action) return;
  event.preventDefault();
  event.stopPropagation();
  void performAction(action);
}

function handleRouteMaybeChanged(): void {
  if (location.href === lastUrl) return;
  lastUrl = location.href;
  homeRefill.reset();
  videoController.resetRoute();
  skipController.onRouteChanged(isVideoRoute());
  scheduleDiscover();
  scheduleFilterScan(document);
}

function isIgnorableMutationTarget(target: Node): boolean {
  const el = target instanceof Element ? target : target.parentElement;
  if (!el) return false;
  return Boolean(
    el.closest(
      `#${ROOT_ID}, .bpx-player-dm-wrap, .bpx-player-row-dm-wrap, .bpx-player-video-area, .bpx-player-control-wrap`
    )
  );
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "GET_PAGE_STATE") {
    sendResponse(buildPageState());
    return false;
  }

  if (message?.type === "RUN_ACTION") {
    void performAction(message.action).then(sendResponse);
    return true;
  }

  return false;
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local") {
    if (changes.panelPosition) {
      panel.panelPosition =
        (changes.panelPosition.newValue as PanelPosition | undefined) || null;
      panel.applyPosition();
    }
    return;
  }

  if (areaName !== "sync") return;
  for (const [key, change] of Object.entries(changes)) {
    if (key in DEFAULT_SETTINGS) {
      (settings as unknown as Record<string, unknown>)[key] = change.newValue;
    }
  }

  applyPageModes(settings);
  loginBlocker.syncAndSweep();
  skipController.onSettingsUpdated();
  scheduleFilterScan(document);
  if (isVideoRoute()) {
    const video = getPlayerVideo();
    if (video) videoController.bindVideo(video);
  } else {
    videoController.currentVideo = null;
  }
  panel.ensure();
  panel.render();
});

document.addEventListener("keydown", handleShortcut, true);

window.addEventListener("wheel", (event) => homeRefill.onUserWheel(event), {
  passive: true
});

window.addEventListener("scroll", () => homeRefill.onUserScroll(), {
  passive: true
});

window.addEventListener(BRIDGE_EVENTS.ROUTE_CHANGE, handleRouteMaybeChanged);

const observer = new MutationObserver((records) => {
  const isVideoPage = isVideoRoute();
  let shouldDiscoverVideo = false;
  let shouldSweepLogin = false;
  const needFilter = filtersNeedScanning(settings, isVideoPage);

  for (const record of records) {
    if (record.type !== "childList" || record.addedNodes.length === 0) continue;

    for (const node of record.addedNodes) {
      if (!(node instanceof Element) || node.closest(`#${ROOT_ID}`)) continue;
      if (
        settings.enabled &&
        settings.hideAutoLoginModal &&
        (node.matches(
          ".bili-mini-mask, .bili-mini-login-wrapper, .login-panel-popover, .bpx-player-dialog-wrap, .login-tip, .bottom-login-banner, .unlogin-popover"
        ) ||
          node.querySelector(
            ".bili-mini-mask, .bili-mini-login-wrapper, .login-panel-popover, .bpx-player-dialog-wrap, .login-tip, .bottom-login-banner"
          ))
      ) {
        shouldSweepLogin = true;
      }
      if (needFilter && !isIgnorableMutationTarget(record.target)) {
        scheduleFilterScan(node);
      }
    }

    if (isVideoPage && !isIgnorableMutationTarget(record.target)) {
      shouldDiscoverVideo = true;
    }
  }

  if (shouldSweepLogin) loginBlocker.syncAndSweep();
  if (shouldDiscoverVideo) scheduleDiscover();
});

observer.observe(document.documentElement, {
  childList: true,
  subtree: true
});

setInterval(handleRouteMaybeChanged, 800);
window.addEventListener("resize", () => panel.applyPosition());

void (async function init() {
  const [savedSettings, localSettings] = await Promise.all([
    syncStorageGet(DEFAULT_SETTINGS),
    localStorageGet({ panelPosition: null })
  ]);

  settings = { ...DEFAULT_SETTINGS, ...savedSettings };
  panel.panelPosition = localSettings.panelPosition;
  loginBlocker.init();
  skipController.init();
  applyPageModes(settings);
  loginBlocker.syncAndSweep();
  skipController.onRouteChanged(isVideoRoute());
  scheduleFilterScan(document);
  discoverVideo();
})();
