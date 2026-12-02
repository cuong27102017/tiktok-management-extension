import { PAGE_TYPES } from '../shared/constants.js';

export const INTERCEPTOR_MESSAGE_SOURCE = 'TTS_SYNC_INTERCEPTOR';

const VALID_KINDS = new Set([PAGE_TYPES.PRODUCTS, PAGE_TYPES.ORDERS]);

const cache = new Map();
let listenerInitialized = false;

function countRawItems(pageType, payload) {
  if (!payload || typeof payload !== 'object') return 0;
  if (pageType === PAGE_TYPES.PRODUCTS) {
    const list = payload?.data?.products;
    return Array.isArray(list) ? list.length : 0;
  }
  if (pageType === PAGE_TYPES.ORDERS) {
    const list = payload?.data?.main_orders;
    return Array.isArray(list) ? list.length : 0;
  }
  return 0;
}

export function setCapturedApiEntry(pageType, { payload, url = '', capturedAt = new Date().toISOString() }) {
  if (!VALID_KINDS.has(pageType) || !payload || typeof payload !== 'object') {
    return false;
  }
  cache.set(pageType, {
    payload,
    url,
    capturedAt,
    rawCount: countRawItems(pageType, payload),
  });
  return true;
}

export function getCapturedApiEntry(pageType) {
  return cache.get(pageType) || null;
}

export function getApiCaptureStatus(pageType) {
  const entry = cache.get(pageType);
  if (!entry) {
    return {
      hasData: false,
      capturedAt: null,
      url: null,
      rawCount: 0,
    };
  }
  return {
    hasData: true,
    capturedAt: entry.capturedAt,
    url: entry.url,
    rawCount: entry.rawCount,
  };
}

export function clearApiCache(pageType) {
  if (pageType) {
    cache.delete(pageType);
  } else {
    cache.clear();
  }
}

export function handleInterceptorMessage(event, expectedWindow = typeof window !== 'undefined' ? window : null) {
  if (expectedWindow && event.source !== expectedWindow) return false;
  const data = event?.data;
  if (!data || data.source !== INTERCEPTOR_MESSAGE_SOURCE) return false;
  if (!VALID_KINDS.has(data.kind)) return false;

  return setCapturedApiEntry(data.kind, {
    payload: data.payload,
    url: data.url || '',
    capturedAt: data.capturedAt || new Date().toISOString(),
  });
}

export function initApiCacheListener(targetWindow = typeof window !== 'undefined' ? window : null) {
  if (!targetWindow || listenerInitialized) return;
  listenerInitialized = true;
  targetWindow.addEventListener('message', (event) => {
    handleInterceptorMessage(event, targetWindow);
  });
}
