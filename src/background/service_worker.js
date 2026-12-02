import {
  EXTENSION_VERSION,
  MESSAGE_TYPES,
  PAGE_LABELS,
  PAGE_TYPES,
} from '../shared/constants.js';
import {
  getConfig,
  getLastSyncResult,
  saveConfig,
  saveLastSyncResult,
} from '../shared/storage.js';
import { detectPage } from '../content/detector.js';
import { syncItems } from './syncClient.js';

function getManifestVersion() {
  try {
    return chrome.runtime.getManifest().version || EXTENSION_VERSION;
  } catch {
    return EXTENSION_VERSION;
  }
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab || null;
}

async function detectActiveTabPage() {
  const tab = await getActiveTab();
  if (!tab || !tab.id) {
    return {
      ok: true,
      pageType: PAGE_TYPES.UNKNOWN,
      label: PAGE_LABELS[PAGE_TYPES.UNKNOWN],
      supported: false,
      source: 'none',
      url: '',
    };
  }

  // Ask content script first (has access to both URL and DOM markers)
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: MESSAGE_TYPES.DETECT_PAGE });
    if (res && res.ok) {
      return { ...res, tabId: tab.id };
    }
  } catch {
    // Content script not injected (e.g. non-TikTok tab or newly loaded extension before tab refresh)
  }

  const urlOnly = detectPage(tab.url || '', null);
  return {
    ok: true,
    ...urlOnly,
    tabId: tab.id,
    needsReload: urlOnly.supported,
  };
}

async function handleSyncCurrentPage() {
  const config = await getConfig();
  if (!config.apiToken) {
    return {
      ok: false,
      code: 'MISSING_TOKEN',
      error: 'Chưa cấu hình API Token. Vui lòng nhập EXT_API_TOKEN và lưu cấu hình trước khi đồng bộ.',
    };
  }

  const tab = await getActiveTab();
  if (!tab || !tab.id) {
    return {
      ok: false,
      code: 'NO_ACTIVE_TAB',
      error: 'Không tìm thấy tab đang hoạt động.',
    };
  }

  let parsed;
  try {
    parsed = await chrome.tabs.sendMessage(tab.id, { type: MESSAGE_TYPES.PARSE_CURRENT_PAGE });
  } catch {
    return {
      ok: false,
      code: 'CONTENT_SCRIPT_UNAVAILABLE',
      error:
        'Không thể đọc dữ liệu trang hiện tại. Nếu bạn vừa cài/cập nhật Extension, hãy tải lại (F5) tab TikTok Seller Center rồi thử lại.',
    };
  }

  if (!parsed || !parsed.ok) {
    return {
      ok: false,
      code: parsed?.code || 'PARSE_FAILED',
      error: parsed?.error || 'Không thể trích xuất dữ liệu từ trang hiện tại.',
    };
  }

  if (!parsed.items || parsed.items.length === 0) {
    return {
      ok: false,
      code: 'EMPTY_PAGE',
      error: `Không tìm thấy bản ghi hợp lệ nào trên màn hình ${parsed.label}.`,
      warnings: parsed.warnings || [],
    };
  }

  try {
    const summary = await syncItems({
      pageType: parsed.pageType,
      items: parsed.items,
      apiBaseUrl: config.apiBaseUrl,
      apiToken: config.apiToken,
      extensionVersion: getManifestVersion(),
      onBatchProgress: (progress) => {
        // Broadcast progress to popup if open (ignore error when popup closes)
        chrome.runtime
          .sendMessage({
            type: MESSAGE_TYPES.SYNC_PROGRESS,
            progress,
          })
          .catch(() => {});
      },
    });

    const resultPayload = {
      ok: true,
      pageType: parsed.pageType,
      pageLabel: parsed.label,
      dataSource: parsed.dataSource || 'dom',
      syncedAt: new Date().toISOString(),
      warnings: parsed.warnings || [],
      skippedCount: parsed.skippedCount || 0,
      summary,
    };

    await saveLastSyncResult(resultPayload);
    return resultPayload;
  } catch (err) {
    return {
      ok: false,
      code: err?.code || 'SYNC_ERROR',
      status: err?.status || null,
      error: err instanceof Error ? err.message : 'Lỗi không xác định khi đồng bộ.',
      warnings: parsed.warnings || [],
    };
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || !message.type) return false;

  (async () => {
    switch (message.type) {
      case MESSAGE_TYPES.GET_CONFIG: {
        const [config, lastSync] = await Promise.all([getConfig(), getLastSyncResult()]);
        sendResponse({
          ok: true,
          config,
          lastSync,
          extensionVersion: getManifestVersion(),
        });
        break;
      }

      case MESSAGE_TYPES.SAVE_CONFIG: {
        const saved = await saveConfig(message.payload || {});
        sendResponse({ ok: true, config: saved });
        break;
      }

      case MESSAGE_TYPES.DETECT_PAGE: {
        const detected = await detectActiveTabPage();
        sendResponse(detected);
        break;
      }

      case MESSAGE_TYPES.SYNC_CURRENT_PAGE: {
        const result = await handleSyncCurrentPage();
        sendResponse(result);
        break;
      }

      default:
        sendResponse({ ok: false, error: `Unknown message type: ${message.type}` });
    }
  })().catch((err) => {
    sendResponse({
      ok: false,
      error: err instanceof Error ? err.message : 'Service worker error',
    });
  });

  // Keep message channel open for async response
  return true;
});
