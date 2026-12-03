/**
 * MAIN-world passive network interceptor & authenticated fetch bridge for TikTok Seller Center.
 *
 * Runs at `document_start` in Chrome's MAIN world (`manifest.json` -> `"world": "MAIN"`).
 * 1. Passively observes Fetch and XMLHttpRequest JSON responses for Products, Orders, and Order Detail APIs,
 *    forwarding parsed payloads to the ISOLATED-world content script via `window.postMessage`.
 * 2. Provides a same-origin fetch bridge (`TTS_SYNC_FETCH_REQUEST` -> `TTS_SYNC_FETCH_RESPONSE`)
 *    so the content script can fetch per-order settlement details using TikTok's own MAIN-world
 *    `window.fetch` (which carries session cookies and TikTok's request-signing SDK).
 */

export const INTERCEPTOR_MESSAGE_SOURCE = 'TTS_SYNC_INTERCEPTOR';
export const FETCH_REQUEST_SOURCE = 'TTS_SYNC_FETCH_REQUEST';
export const FETCH_RESPONSE_SOURCE = 'TTS_SYNC_FETCH_RESPONSE';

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

  // Track internal bridge URLs so our own settlement fetches don't overwrite passive ORDER_DETAIL cache
  const internalFetchUrls = new Set();

  // 1. Passive Fetch wrapper
  if (typeof targetWindow.fetch === 'function') {
    const originalFetch = targetWindow.fetch;
    targetWindow.fetch = function interceptedFetch(...args) {
      const url = extractFetchUrl(args[0]);
      const kind = matchEndpointKind(url);
      const isInternal = internalFetchUrls.has(url);
      const promise = originalFetch.apply(this, args);

      if (kind && !isInternal && promise && typeof promise.then === 'function') {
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

      if (kind && !internalFetchUrls.has(url)) {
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

  // 3. MAIN-world Fetch Bridge (invokes current targetWindow.fetch so TikTok's signing SDK & cookies apply)
  targetWindow.addEventListener('message', (event) => {
    if (event.source !== targetWindow) return;
    const msg = event.data;
    if (!msg || msg.source !== FETCH_REQUEST_SOURCE || !msg.requestId || !msg.url) return;

    const { requestId, url } = msg;

    // Security guard: only allow same-origin TikTok Seller Center API calls
    let resolvedUrl;
    try {
      const parsed = new URL(url, targetWindow.location.origin);
      if (parsed.origin !== targetWindow.location.origin) {
        targetWindow.postMessage(
          {
            source: FETCH_RESPONSE_SOURCE,
            requestId,
            ok: false,
            status: 0,
            data: null,
            error: 'Cross-origin fetch blocked by bridge',
          },
          targetWindow.location.origin,
        );
        return;
      }
      resolvedUrl = parsed.href;
    } catch {
      return;
    }

    internalFetchUrls.add(resolvedUrl);
    targetWindow
      .fetch(resolvedUrl, {
        method: 'GET',
        credentials: 'include',
        headers: {
          Accept: 'application/json, text/plain, */*',
        },
      })
      .then(async (res) => {
        let data = null;
        try {
          data = await res.json();
        } catch {
          data = null;
        }
        targetWindow.postMessage(
          {
            source: FETCH_RESPONSE_SOURCE,
            requestId,
            ok: res.ok,
            status: res.status,
            data,
            error: res.ok ? null : `HTTP ${res.status}`,
          },
          targetWindow.location.origin,
        );
      })
      .catch((err) => {
        targetWindow.postMessage(
          {
            source: FETCH_RESPONSE_SOURCE,
            requestId,
            ok: false,
            status: 0,
            data: null,
            error: err instanceof Error ? err.message : 'Network error',
          },
          targetWindow.location.origin,
        );
      })
      .finally(() => {
        internalFetchUrls.delete(resolvedUrl);
      });
  });
}

installNetworkInterceptor();
