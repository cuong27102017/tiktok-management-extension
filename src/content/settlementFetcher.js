import { parseOrderDetailApi } from '../parsers/apiOrderDetailParser.js';

export const FETCH_REQUEST_SOURCE = 'TTS_SYNC_FETCH_REQUEST';
export const FETCH_RESPONSE_SOURCE = 'TTS_SYNC_FETCH_RESPONSE';

const SESSION_QUERY_KEYS = [
  'locale',
  'language',
  'oec_seller_id',
  'seller_id',
  'aid',
  'app_name',
  'fp',
  'timezone_name',
];

/**
 * Build `/api/v1/pay/statement/order/list` URL for a given order ID,
 * reusing authenticated session query parameters from the captured `/api/fulfillment/order/list` URL.
 */
export function buildOrderStatementUrl(
  orderId,
  capturedOrderListUrl = '',
  origin = typeof window !== 'undefined' ? window.location.origin : 'https://seller-vn.tiktok.com',
) {
  const target = new URL('/api/v1/pay/statement/order/list', origin);

  // Defaults
  target.searchParams.set('locale', 'vi-VN');
  target.searchParams.set('language', 'vi-VN');
  target.searchParams.set('aid', '4068');
  target.searchParams.set('app_name', 'i18n_ecom_shop');
  target.searchParams.set('device_platform', 'web');
  target.searchParams.set('timezone_name', 'Asia/Ho_Chi_Minh');

  // Copy seller/session params from the captured order list URL
  if (capturedOrderListUrl) {
    try {
      const source = new URL(capturedOrderListUrl, origin);
      for (const key of SESSION_QUERY_KEYS) {
        const val = source.searchParams.get(key);
        if (val) {
          target.searchParams.set(key, val);
        }
      }
      // If seller_id is missing but oec_seller_id is present (or vice versa), mirror it
      if (!target.searchParams.get('seller_id') && target.searchParams.get('oec_seller_id')) {
        target.searchParams.set('seller_id', target.searchParams.get('oec_seller_id'));
      }
      if (!target.searchParams.get('oec_seller_id') && target.searchParams.get('seller_id')) {
        target.searchParams.set('oec_seller_id', target.searchParams.get('seller_id'));
      }
    } catch {
      // Ignore malformed source URL
    }
  }

  target.searchParams.set('pagination_type', '1');
  target.searchParams.set('from', '0');
  target.searchParams.set('size', '5');
  target.searchParams.set('cursor', '');
  target.searchParams.set('reference_id', String(orderId).trim());
  target.searchParams.set('page_type', '12');
  target.searchParams.set('need_total_amount', 'true');

  return target.href;
}

/**
 * Ask the MAIN-world bridge (`networkInterceptor.js`) to execute a same-origin GET fetch
 * so TikTok's session cookies and request-signing SDK apply automatically.
 */
export function fetchViaMainWorld(
  url,
  { timeoutMs = 10000, targetWindow = typeof window !== 'undefined' ? window : null } = {},
) {
  if (!targetWindow) {
    return Promise.resolve({ ok: false, status: 0, data: null, error: 'Window unavailable' });
  }

  return new Promise((resolve) => {
    const requestId = `tts_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    let settled = false;

    const cleanup = () => {
      targetWindow.removeEventListener('message', onMessage);
      clearTimeout(timer);
    };

    const onMessage = (event) => {
      if (event.source !== targetWindow) return;
      const msg = event.data;
      if (!msg || msg.source !== FETCH_RESPONSE_SOURCE || msg.requestId !== requestId) return;
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        ok: Boolean(msg.ok),
        status: msg.status || 0,
        data: msg.data || null,
        error: msg.error || null,
      });
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ ok: false, status: 0, data: null, error: 'Timeout khi gọi API chi tiết đơn hàng' });
    }, timeoutMs);

    targetWindow.addEventListener('message', onMessage);
    targetWindow.postMessage(
      {
        source: FETCH_REQUEST_SOURCE,
        requestId,
        url,
      },
      targetWindow.location.origin,
    );
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Enrich each parsed order with `revenue`, `total_fees`, `gross_amount`, `settlement_status`
 * by calling `/api/v1/pay/statement/order/list` sequentially with polite throttling.
 */
export async function enrichOrdersWithSettlements(
  orders,
  {
    capturedOrderListUrl = '',
    origin = typeof window !== 'undefined' ? window.location.origin : 'https://seller-vn.tiktok.com',
    fetchFn = fetchViaMainWorld,
    delayMs = 250,
    onProgress = null,
  } = {},
) {
  const warnings = [];
  const enriched = [];

  for (let i = 0; i < orders.length; i++) {
    const order = orders[i];
    if (typeof onProgress === 'function') {
      onProgress({
        current: i + 1,
        total: orders.length,
        orderId: order.platform_order_id,
      });
    }

    const statementUrl = buildOrderStatementUrl(
      order.platform_order_id,
      capturedOrderListUrl,
      origin,
    );

    const res = await fetchFn(statementUrl);
    if (res && res.ok && res.data && res.data.code === 0) {
      const parsedDetail = parseOrderDetailApi(res.data, statementUrl);
      const settlement = parsedDetail.items[0] || null;

      if (settlement) {
        enriched.push({
          ...order,
          revenue: settlement.revenue,
          total_fees: settlement.total_fees,
          gross_amount: settlement.gross_amount,
          settlement_status: settlement.settlement_status,
        });
      } else {
        warnings.push(
          `Đơn ${order.platform_order_id}: chưa có dữ liệu quyết toán trên TikTok (revenue/total_fees = null).`,
        );
        enriched.push({
          ...order,
          revenue: null,
          total_fees: null,
          gross_amount: null,
          settlement_status: null,
        });
      }
    } else {
      const reason = res?.data?.message || res?.error || `HTTP ${res?.status || 'error'}`;
      warnings.push(
        `Đơn ${order.platform_order_id}: không lấy được doanh thu/phí từ API quyết toán (${reason}).`,
      );
      enriched.push({
        ...order,
        revenue: null,
        total_fees: null,
        gross_amount: null,
        settlement_status: null,
      });
    }

    if (delayMs > 0 && i < orders.length - 1) {
      await sleep(delayMs);
    }
  }

  return { orders: enriched, warnings };
}
