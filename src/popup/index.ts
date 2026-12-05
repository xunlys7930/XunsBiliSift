import {
  CONTENT_TYPE_DEFINITIONS,
  DEFAULT_SETTINGS,
  type HelperSettings,
  type PageState
} from "../shared/settings.ts";
import type { SkipSegment } from "../shared/skipTypes.ts";
import {
  localStorageGet,
  localStorageSet,
  syncStorageGet,
  syncStorageSet
} from "../shared/storage.ts";

const SETTING_IDS: (keyof HelperSettings)[] = [
  "enabled",
  "showFloatingPanel",
  "rememberPlaybackRate",
  "playbackRate",
  "enableAutoSkip",
  "skipSponsorMode",
  "skipSelfPromoMode",
  "skipIntroMode",
  "skipOutroMode",
  "showPoiHighlight",
  "enableUpstreamSB",
  "enableSubtitleDetect",
  "hideChargeVideos",
  "hideHomeAds",
  "hidePromotedVideos",
  "hideSidebarAds",
  "hideActivityBanners",
  "hideAutoLoginModal",
  ...CONTENT_TYPE_DEFINITIONS.map((def) => def.settingKey),
  "titleKeywords",
  "titleKeywordLogic",
  "uploaderKeywords",
  "uploaderKeywordLogic",
  "blockedUploaders",
  "minVideoDuration",
  "maxVideoDuration"
];

let settings: HelperSettings = { ...DEFAULT_SETTINGS };
let pageState: PageState | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
const pendingSettingTimers = new Map<
  keyof HelperSettings,
  ReturnType<typeof setTimeout>
>();

function renderContentTypeChips(): void {
  const grid = document.getElementById("content-type-grid");
  if (!grid) return;
  grid.innerHTML = CONTENT_TYPE_DEFINITIONS.map(
    (def) => `
      <label class="filter-chip">
        <input id="${def.settingKey}" type="checkbox" />
        <span>${def.label}</span>
      </label>
    `
  ).join("");
}

function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  return new Promise((resolve) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      resolve(tabs[0] || null);
    });
  });
}

async function sendToActiveTab<T = unknown>(message: unknown): Promise<T> {
  const tab = await getActiveTab();
  if (!tab?.id) throw new Error("没有找到当前标签页");

  const tabId = tab.id;
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error("请先打开一个哔哩哔哩页面"));
        return;
      }
      resolve(response as T);
    });
  });
}

function formatRate(value: number): string {
  return Number(value).toFixed(2).replace(/\.00$/, "").replace(/0$/, "");
}

function showToast(message: string): void {
  const toast = document.getElementById("popup-toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("is-visible");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 1800);
}

function renderStatus(): void {
  const status = document.getElementById("page-status");
  const text = status?.querySelector(".status-text");
  if (!status || !text) return;

  const connected = Boolean(pageState?.connected);
  status.classList.toggle("is-connected", connected);
  if (!connected) {
    text.textContent = "请打开哔哩哔哩页面";
  } else if (pageState?.isHomePage) {
    text.textContent = "已连接到首页过滤";
  } else if (pageState?.isVideoPage) {
    text.textContent = pageState.videoFound
      ? "已连接到当前视频"
      : "视频播放器加载中";
  } else {
    text.textContent = "当前页面可使用内容过滤";
  }
}

function renderSettings(): void {
  for (const id of SETTING_IDS) {
    const element = document.getElementById(id) as
      | HTMLInputElement
      | HTMLSelectElement
      | HTMLTextAreaElement
      | null;
    if (!element) continue;
    if (element instanceof HTMLInputElement && element.type === "checkbox") {
      element.checked = Boolean(settings[id]);
    } else if (document.activeElement !== element) {
      element.value = String(settings[id] ?? "");
    }
  }

  const app = document.querySelector(".app");
  app?.classList.toggle("is-disabled", !settings.enabled);

  for (const id of SETTING_IDS.filter((key) => key !== "enabled")) {
    const element = document.getElementById(id) as
      | HTMLInputElement
      | HTMLSelectElement
      | HTMLTextAreaElement
      | null;
    if (element) element.disabled = !settings.enabled;
  }

  const rateSelect = document.getElementById(
    "playbackRate"
  ) as HTMLSelectElement | null;
  if (rateSelect) {
    rateSelect.disabled = !settings.enabled || !settings.rememberPlaybackRate;
    rateSelect
      .closest(".setting-row")
      ?.classList.toggle("is-disabled", rateSelect.disabled);
  }

  const rate = pageState?.playbackRate || settings.playbackRate;
  const rateNode = document.getElementById("current-rate");
  if (rateNode) rateNode.textContent = `${formatRate(rate)}×`;

  const actionsEnabled =
    settings.enabled && Boolean(pageState?.isVideoPage && pageState?.videoFound);
  for (const button of document.querySelectorAll<HTMLButtonElement>(
    ".quick-button"
  )) {
    button.disabled = !actionsEnabled;
  }
}

async function refreshPageState(): Promise<void> {
  try {
    pageState = await sendToActiveTab<PageState>({ type: "GET_PAGE_STATE" });
    if (pageState?.settings) settings = { ...settings, ...pageState.settings };
  } catch {
    pageState = null;
  }
  renderStatus();
  renderSettings();
}

function getSettingValue(
  element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
): unknown {
  if (element instanceof HTMLInputElement && element.type === "checkbox") {
    return element.checked;
  }
  if (
    (element instanceof HTMLInputElement && element.type === "number") ||
    element.id === "playbackRate"
  ) {
    return Math.max(0, Number(element.value) || 0);
  }
  return element.value;
}

async function persistSetting(
  element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
  shouldRender = true
): Promise<void> {
  const key = element.id as keyof HelperSettings;
  const value = getSettingValue(element);
  (settings as unknown as Record<string, unknown>)[key] = value;
  if (shouldRender) renderSettings();

  try {
    await syncStorageSet({ [key]: value } as Partial<HelperSettings>);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "设置保存失败");
  }
}

async function handleSettingChange(event: Event): Promise<void> {
  const element = event.currentTarget as
    | HTMLInputElement
    | HTMLSelectElement
    | HTMLTextAreaElement;
  const key = element.id as keyof HelperSettings;
  clearTimeout(pendingSettingTimers.get(key));
  pendingSettingTimers.delete(key);
  await persistSetting(element);
}

function handleSettingInput(event: Event): void {
  const element = event.currentTarget as
    | HTMLInputElement
    | HTMLSelectElement
    | HTMLTextAreaElement;
  const key = element.id as keyof HelperSettings;
  (settings as unknown as Record<string, unknown>)[key] =
    getSettingValue(element);
  clearTimeout(pendingSettingTimers.get(key));
  const timer = setTimeout(() => {
    pendingSettingTimers.delete(key);
    void persistSetting(element, false);
  }, 300);
  pendingSettingTimers.set(key, timer);
}

async function handleQuickAction(event: Event): Promise<void> {
  const button = event.currentTarget as HTMLButtonElement;
  button.classList.add("is-loading");

  try {
    const response = await sendToActiveTab<{
      ok?: boolean;
      error?: string;
      rate?: number;
      state?: PageState;
    }>({
      type: "RUN_ACTION",
      action: button.dataset.action
    });

    if (!response?.ok) throw new Error(response?.error || "操作失败");
    if (response.state) {
      pageState = response.state;
      if (pageState.settings) settings = { ...settings, ...pageState.settings };
    }

    const action = button.dataset.action || "";
    const successMessages: Record<string, string> = {
      "cycle-rate": `播放速度已切换为 ${formatRate(response.rate || 1)}×`,
      "copy-timestamp": "带时间戳的链接已复制",
      screenshot: "视频画面已保存"
    };
    showToast(successMessages[action] || "操作完成");
    renderSettings();
  } catch (error) {
    showToast(error instanceof Error ? error.message : "操作失败");
  } finally {
    button.classList.remove("is-loading");
  }
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "sync") return;
  for (const [key, change] of Object.entries(changes)) {
    if (key in DEFAULT_SETTINGS) {
      (settings as unknown as Record<string, unknown>)[key] = change.newValue;
    }
  }
  renderSettings();
});

window.addEventListener("pagehide", () => {
  if (!pendingSettingTimers.size) return;
  const pendingValues: Record<string, unknown> = {};
  for (const [id, timer] of pendingSettingTimers) {
    clearTimeout(timer);
    pendingValues[id] = settings[id];
  }
  pendingSettingTimers.clear();
  chrome.storage.sync.set(pendingValues);
});

function formatSavedDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return `已节省 ${s} 秒`;
  const mins = Math.floor(s / 60);
  const rest = s % 60;
  return `已节省 ${mins} 分 ${rest} 秒`;
}

async function refreshSavedTime(): Promise<void> {
  const node = document.getElementById("saved-time-text");
  if (!node) return;
  const stored = await localStorageGet({ savedSecondsTotal: 0 });
  node.textContent = formatSavedDuration(stored.savedSecondsTotal || 0);
}

async function exportLocalSkipData(): Promise<void> {
  const stored = await localStorageGet({
    localSkipSegments: {},
    youtubeBindings: {}
  });
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    localSkipSegments: stored.localSkipSegments || {},
    youtubeBindings: stored.youtubeBindings || {}
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json"
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `xuns-bilisift-skip-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  showToast("已导出本地标记 JSON");
}

async function importLocalSkipData(file: File): Promise<void> {
  const text = await file.text();
  const parsed = JSON.parse(text) as {
    localSkipSegments?: Record<string, SkipSegment[]>;
    youtubeBindings?: Record<string, string>;
  };
  const current = await localStorageGet({
    localSkipSegments: {},
    youtubeBindings: {}
  });

  const mergedSegments: Record<string, SkipSegment[]> = {
    ...(current.localSkipSegments || {})
  };
  if (parsed.localSkipSegments && typeof parsed.localSkipSegments === "object") {
    for (const [key, list] of Object.entries(parsed.localSkipSegments)) {
      if (!Array.isArray(list)) continue;
      const existing = mergedSegments[key] || [];
      const existingIds = new Set(existing.map((item) => item.id));
      mergedSegments[key] = [
        ...existing,
        ...list.filter((item) => item && !existingIds.has(item.id))
      ];
    }
  }

  const mergedBindings: Record<string, string> = {
    ...(current.youtubeBindings || {}),
    ...(parsed.youtubeBindings && typeof parsed.youtubeBindings === "object"
      ? parsed.youtubeBindings
      : {})
  };

  await localStorageSet({
    localSkipSegments: mergedSegments,
    youtubeBindings: mergedBindings
  });
  showToast("已合并导入本地标记");
}

function bindTabs(): void {
  const tabButtons = document.querySelectorAll<HTMLButtonElement>(".tab-btn");
  const tabPanels = document.querySelectorAll<HTMLElement>(".tab-panel");

  for (const btn of tabButtons) {
    btn.addEventListener("click", () => {
      const targetTab = btn.dataset.tab;
      if (!targetTab) return;

      for (const b of tabButtons) {
        const active = b.dataset.tab === targetTab;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-selected", String(active));
      }

      for (const panel of tabPanels) {
        panel.hidden = panel.dataset.tabPanel !== targetTab;
      }
    });
  }
}

void (async function init() {
  bindTabs();
  renderContentTypeChips();
  settings = await syncStorageGet(DEFAULT_SETTINGS);

  for (const id of SETTING_IDS) {
    const element = document.getElementById(id);
    element?.addEventListener("change", handleSettingChange);
    if (element?.matches('textarea, input[type="number"]')) {
      element.addEventListener("input", handleSettingInput);
    }
  }

  for (const button of document.querySelectorAll(".quick-button")) {
    button.addEventListener("click", handleQuickAction);
  }

  document
    .getElementById("export-skip-btn")
    ?.addEventListener("click", () => void exportLocalSkipData());

  const fileInput = document.getElementById(
    "import-skip-file"
  ) as HTMLInputElement | null;
  document
    .getElementById("import-skip-btn")
    ?.addEventListener("click", () => fileInput?.click());
  fileInput?.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    void importLocalSkipData(file)
      .catch(() => showToast("JSON 格式无效，导入失败"))
      .finally(() => {
        fileInput.value = "";
      });
  });

  renderSettings();
  await Promise.all([refreshPageState(), refreshSavedTime()]);
})();
