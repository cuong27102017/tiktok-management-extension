/**
 * MAIN-world passive network interceptor for TikTok Seller Center.
 *
 * Runs at `document_start` in Chrome's MAIN world (`manifest.json` -> `"world": "MAIN"`).
 * Passively observes Fetch and XMLHttpRequest JSON responses for Products and Orders list APIs,
 * forwarding parsed payloads to the ISOLATED-world content script via `window.postMessage`.
 *
 * Never modifies request parameters, headers, or responses returned to the host page.
 */

export const INTERCEPTOR_MESSAGE_SOURCE = 'TTS_SYNC_INTERCEPTOR';

export const API_ENDPOINT_PATTERNS = [
  { kind: 'PRODUCTS', pattern: '/api/v1/product/local/products/list' },
  { kind: 'ORDERS', pattern: '/api/fulfillment/order/list' },
];

export function matchEndpointKind(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  for (const entry of API_ENDPOINT_PATTERNS) {
    if (rawUrl.includes(entry.pattern)) {
      return entry.kind;
    }
  }
  return null;
}

function extractFetchUrl(input) {
  if (typeof input === 'string') return input;
  if (input && typeof input.url === 'string') return input.url;
  if (input instanceof URL) return input.href;
  return '';
}

function emitCapturedPayload(kind, url, payload) {
  try {
    if (!payload || typeof payload !== 'object') return;
    window.postMessage(
      {
        source: INTERCEPTOR_MESSAGE_SOURCE,
        kind,
        url,
        payload,
        capturedAt: new Date().toISOString(),
      },
      window.location.origin,
    );
  } catch {
    // Never break host page execution
  }
}

export function installNetworkInterceptor(targetWindow = typeof window !== 'undefined' ? window : null) {
  if (!targetWindow || targetWindow.__TTS_SYNC_INTERCEPTOR_INSTALLED__) {
    return;
  }
  targetWindow.__TTS_SYNC_INTERCEPTOR_INSTALLED__ = true;

  // 1. Passive Fetch wrapper
  if (typeof targetWindow.fetch === 'function') {
    const originalFetch = targetWindow.fetch;
    targetWindow.fetch = function interceptedFetch(...args) {
      const url = extractFetchUrl(args[0]);
      const kind = matchEndpointKind(url);
      const promise = originalFetch.apply(this, args);

      if (kind && promise && typeof promise.then === 'function') {
        promise
          .then((response) => {
            if (!response || !response.ok) return;
            response
              .clone()
              .json()
              .then((data) => emitCapturedPayload(kind, response.url || url, data))
              .catch(() => {});
          })
          .catch(() => {});
      }

      return promise;
    };
  }

  // 2. Passive XMLHttpRequest wrapper
  const XHR = targetWindow.XMLHttpRequest;
  if (XHR && XHR.prototype) {
    const originalOpen = XHR.prototype.open;
    const originalSend = XHR.prototype.send;

    XHR.prototype.open = function interceptedOpen(method, url, ...rest) {
      this.__ttsSyncUrl = typeof url === 'string' ? url : String(url || '');
      return originalOpen.call(this, method, url, ...rest);
    };

    XHR.prototype.send = function interceptedSend(...args) {
      const url = this.__ttsSyncUrl || '';
      const kind = matchEndpointKind(url);

      if (kind) {
        this.addEventListener('load', function onLoad() {
          try {
            if (this.status < 200 || this.status >= 300) return;
            let data = null;
            if (this.responseType === 'json') {
              data = this.response;
            } else if (!this.responseType || this.responseType === 'text') {
              if (this.responseText) {
                data = JSON.parse(this.responseText);
              }
            }
            if (data) {
              emitCapturedPayload(kind, this.responseURL || url, data);
            }
          } catch {
            // Ignore non-JSON or inaccessible responses
          }
        });
      }

      return originalSend.apply(this, args);
    };
  }
}

installNetworkInterceptor();
