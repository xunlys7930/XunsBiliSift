import { DEFAULT_SETTINGS, type HelperSettings } from "../shared/settings.ts";
import { syncStorageGet, syncStorageSet } from "../shared/storage.ts";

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
  return false;
});
