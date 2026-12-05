import type { HelperSettings, LocalStorageSchema } from "./settings.ts";

export function syncStorageGet<T extends Partial<HelperSettings>>(
  defaults: T
): Promise<T> {
  return new Promise((resolve) => {
    chrome.storage.sync.get(defaults, (result) => resolve(result as T));
  });
}

export function syncStorageSet(values: Partial<HelperSettings>): Promise<void> {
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

export function localStorageGet<T extends Partial<LocalStorageSchema>>(
  defaults: T
): Promise<T> {
  return new Promise((resolve) => {
    chrome.storage.local.get(defaults, (result) => resolve(result as T));
  });
}

export function localStorageSet(
  values: Partial<LocalStorageSchema>
): Promise<void> {
  return new Promise((resolve, reject) => {
    chrome.storage.local.set(values, () => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
        return;
      }
      resolve();
    });
  });
}
