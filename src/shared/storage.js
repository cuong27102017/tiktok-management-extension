import { DEFAULT_API_BASE_URL, STORAGE_KEYS } from './constants.js';

function getStorageArea() {
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    return chrome.storage.local;
  }
  return null;
}

export async function getConfig() {
  const area = getStorageArea();
  if (!area) {
    return {
      apiBaseUrl: DEFAULT_API_BASE_URL,
      apiToken: '',
    };
  }
  const data = await area.get([STORAGE_KEYS.API_BASE_URL, STORAGE_KEYS.EXT_API_TOKEN]);
  return {
    apiBaseUrl: (data[STORAGE_KEYS.API_BASE_URL] || DEFAULT_API_BASE_URL).replace(/\/+$/, ''),
    apiToken: data[STORAGE_KEYS.EXT_API_TOKEN] || '',
  };
}

export async function saveConfig({ apiBaseUrl, apiToken }) {
  const area = getStorageArea();
  const normalizedUrl = (apiBaseUrl || DEFAULT_API_BASE_URL).trim().replace(/\/+$/, '');
  const normalizedToken = (apiToken || '').trim();

  if (area) {
    await area.set({
      [STORAGE_KEYS.API_BASE_URL]: normalizedUrl,
      [STORAGE_KEYS.EXT_API_TOKEN]: normalizedToken,
    });
  }

  return {
    apiBaseUrl: normalizedUrl,
    apiToken: normalizedToken,
  };
}

export async function getLastSyncResult() {
  const area = getStorageArea();
  if (!area) return null;
  const data = await area.get([STORAGE_KEYS.LAST_SYNC_RESULT]);
  return data[STORAGE_KEYS.LAST_SYNC_RESULT] || null;
}

export async function saveLastSyncResult(result) {
  const area = getStorageArea();
  if (!area) return;
  await area.set({
    [STORAGE_KEYS.LAST_SYNC_RESULT]: result,
  });
}
