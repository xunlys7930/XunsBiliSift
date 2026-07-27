"use strict";

const DEFAULT_SETTINGS = {
  enabled: true,
  showFloatingPanel: true,
  rememberPlaybackRate: true,
  playbackRate: 1,
  hideDanmaku: false,
  hideChargeVideos: true,
  hideHomeAds: true,
  hidePromotedVideos: true,
  hideSidebarAds: true,
  hideLiveContent: false,
  hideBangumiContent: false,
  hideMovieContent: false,
  hideTvContent: false,
  hideGuochuangContent: false,
  hideVarietyContent: false,
  titleKeywords: "",
  titleKeywordLogic: "or",
  uploaderKeywords: "",
  uploaderKeywordLogic: "or",
  blockedUploaders: "",
  minVideoDuration: 0,
  maxVideoDuration: 0,
  focusMode: false,
  panelCollapsed: false
};

const SETTING_IDS = [
  "enabled",
  "showFloatingPanel",
  "rememberPlaybackRate",
  "playbackRate",
  "hideDanmaku",
  "hideChargeVideos",
  "hideHomeAds",
  "hidePromotedVideos",
  "hideSidebarAds",
  "hideLiveContent",
  "hideBangumiContent",
  "hideMovieContent",
  "hideTvContent",
  "hideGuochuangContent",
  "hideVarietyContent",
  "titleKeywords",
  "titleKeywordLogic",
  "uploaderKeywords",
  "uploaderKeywordLogic",
  "blockedUploaders",
  "minVideoDuration",
  "maxVideoDuration",
  "focusMode"
];

let settings = { ...DEFAULT_SETTINGS };
let pageState = null;
let toastTimer = null;
const pendingSettingTimers = new Map();

function storageGet(defaults) {
  return new Promise((resolve) => chrome.storage.sync.get(defaults, resolve));
}

function storageSet(values) {
  return new Promise((resolve, reject) => {
    chrome.storage.sync.set(values, () => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
        return;
      }
      resolve();
    });
  });
}

function getActiveTab() {
  return new Promise((resolve) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      resolve(tabs[0] || null);
    });
  });
}

async function sendToActiveTab(message) {
  const tab = await getActiveTab();
  if (!tab?.id) throw new Error("没有找到当前标签页");

  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tab.id, message, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error("请先打开一个哔哩哔哩页面"));
        return;
      }
      resolve(response);
    });
  });
}

function formatRate(value) {
  return Number(value).toFixed(2).replace(/\.00$/, "").replace(/0$/, "");
}

function showToast(message) {
  const toast = document.getElementById("popup-toast");
  toast.textContent = message;
  toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 1800);
}

function renderStatus() {
  const status = document.getElementById("page-status");
  const text = status.querySelector(".status-text");
  const connected = Boolean(pageState?.connected);
  status.classList.toggle("is-connected", connected);
  if (!connected) {
    text.textContent = "请打开哔哩哔哩页面";
  } else if (pageState.isHomePage) {
    text.textContent = "已连接到首页过滤";
  } else if (pageState.isVideoPage) {
    text.textContent = pageState.videoFound
      ? "已连接到当前视频"
      : "视频播放器加载中";
  } else {
    text.textContent = "当前页面可使用内容过滤";
  }
}

function renderSettings() {
  for (const id of SETTING_IDS) {
    const element = document.getElementById(id);
    if (!element) continue;
    if (element.type === "checkbox") {
      element.checked = Boolean(settings[id]);
    } else if (document.activeElement !== element) {
      element.value = String(settings[id] ?? "");
    }
  }

  const app = document.querySelector(".app");
  app.classList.toggle("is-disabled", !settings.enabled);

  for (const id of SETTING_IDS.filter((key) => key !== "enabled")) {
    const element = document.getElementById(id);
    element.disabled = !settings.enabled;
  }

  const rateSelect = document.getElementById("playbackRate");
  rateSelect.disabled = !settings.enabled || !settings.rememberPlaybackRate;
  rateSelect.closest(".setting-row").classList.toggle(
    "is-disabled",
    rateSelect.disabled
  );

  const rate = pageState?.playbackRate || settings.playbackRate;
  document.getElementById("current-rate").textContent = `${formatRate(rate)}×`;

  const actionsEnabled =
    settings.enabled && Boolean(pageState?.isVideoPage && pageState?.videoFound);
  for (const button of document.querySelectorAll(".quick-button")) {
    button.disabled = !actionsEnabled;
  }
}

async function refreshPageState() {
  try {
    pageState = await sendToActiveTab({ type: "GET_PAGE_STATE" });
    if (pageState?.settings) settings = { ...settings, ...pageState.settings };
  } catch {
    pageState = null;
  }
  renderStatus();
  renderSettings();
}

function getSettingValue(element) {
  if (element.type === "checkbox") return element.checked;
  if (element.type === "number" || element.id === "playbackRate") {
    return Math.max(0, Number(element.value) || 0);
  }
  return element.value;
}

async function persistSetting(element, shouldRender = true) {
  const value = getSettingValue(element);
  settings[element.id] = value;
  if (shouldRender) renderSettings();

  try {
    await storageSet({ [element.id]: value });
  } catch (error) {
    showToast(error.message || "设置保存失败");
  }
}

async function handleSettingChange(event) {
  const element = event.currentTarget;
  clearTimeout(pendingSettingTimers.get(element.id));
  pendingSettingTimers.delete(element.id);
  await persistSetting(element);
}

function handleSettingInput(event) {
  const element = event.currentTarget;
  settings[element.id] = getSettingValue(element);
  clearTimeout(pendingSettingTimers.get(element.id));
  const timer = setTimeout(() => {
    pendingSettingTimers.delete(element.id);
    void persistSetting(element, false);
  }, 300);
  pendingSettingTimers.set(element.id, timer);
}

async function handleQuickAction(event) {
  const button = event.currentTarget;
  button.classList.add("is-loading");

  try {
    const response = await sendToActiveTab({
      type: "RUN_ACTION",
      action: button.dataset.action
    });

    if (!response?.ok) throw new Error(response?.error || "操作失败");
    if (response.state) {
      pageState = response.state;
      if (pageState.settings) settings = { ...settings, ...pageState.settings };
    }

    const successMessages = {
      "cycle-rate": `播放速度已切换为 ${formatRate(response.rate)}×`,
      "copy-timestamp": "带时间戳的链接已复制",
      screenshot: "视频画面已保存"
    };
    showToast(successMessages[button.dataset.action] || "操作完成");
    renderSettings();
  } catch (error) {
    showToast(error.message || "操作失败");
  } finally {
    button.classList.remove("is-loading");
  }
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "sync") return;
  for (const [key, change] of Object.entries(changes)) {
    if (key in DEFAULT_SETTINGS) settings[key] = change.newValue;
  }
  renderSettings();
});

window.addEventListener("pagehide", () => {
  if (!pendingSettingTimers.size) return;
  const pendingValues = {};
  for (const [id, timer] of pendingSettingTimers) {
    clearTimeout(timer);
    pendingValues[id] = settings[id];
  }
  pendingSettingTimers.clear();
  chrome.storage.sync.set(pendingValues);
});

void (async function init() {
  settings = await storageGet(DEFAULT_SETTINGS);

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

  renderSettings();
  await refreshPageState();
})();
