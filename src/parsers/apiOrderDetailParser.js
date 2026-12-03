/**
 * Parse a signed VND amount string/number (e.g. "88015", "-20985", "-20.985₫") into an integer.
 */
export function parseSignedVnd(rawValue) {
  if (rawValue === null || rawValue === undefined || rawValue === '') return 0;
  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
    return Math.round(rawValue);
  }
  const str = String(rawValue).trim();
  const isNegative = str.startsWith('-');
  const normalized = str.replace(/[^\d.,]/g, '');
  if (!normalized) return 0;

  // Handle pure numeric strings like "88015" or "88015.00" vs VN thousand-separated "88.015"
  let num;
  if (/^\d+\.\d{1,2}$/.test(normalized)) {
    num = Math.round(Number(normalized));
  } else {
    const digits = normalized.replace(/[^\d]/g, '');
    num = digits ? Number.parseInt(digits, 10) : 0;
  }

  if (!Number.isFinite(num)) return 0;
  return isNegative ? -num : num;
}

function extractReferenceIdFromUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl, 'https://seller-vn.tiktok.com');
    const refId = parsed.searchParams.get('reference_id');
    return refId ? refId.trim() : null;
  } catch {
    const match = rawUrl.match(/[?&]reference_id=(\d+)/);
    return match ? match[1] : null;
  }
}

/**
 * Parse TikTok Seller Center `/api/v1/pay/statement/order/list` JSON response
 * into settlement payload items for `POST /api/v1/sync/order-settlements` (`settlements[]`).
 *
 * Mapping:
 * - revenue: `data.sum_settlement_amount.amount` (signed integer VND)
 * - total_fees: `Math.abs(data.sum_fees_amount.amount)` (non-negative integer VND)
 * - gross_amount: `data.sum_earning_amount.amount` (signed integer VND)
 * - profit: calculated on Backend as `revenue - total_cogs`
 */
export function parseOrderDetailApi(apiResponse, requestUrl = '') {
  const data = apiResponse?.data;
  if (!data || typeof data !== 'object') {
    return {
      items: [],
      warnings: ['Dữ liệu API Chi tiết đơn hàng không có trường data hợp lệ.'],
      skippedCount: 0,
    };
  }

  const records = Array.isArray(data.order_records) ? data.order_records : [];
  const primaryRecord = records[0] || null;

  const platformOrderId =
    (primaryRecord?.trade_order_id && String(primaryRecord.trade_order_id).trim()) ||
    (primaryRecord?.reference_id && String(primaryRecord.reference_id).trim()) ||
    extractReferenceIdFromUrl(requestUrl) ||
    null;

  if (!platformOrderId) {
    return {
      items: [],
      warnings: ['Không tìm thấy mã đơn hàng (trade_order_id / reference_id) trong phản hồi API Chi tiết đơn hàng.'],
      skippedCount: 0,
    };
  }

  const rawRevenue =
    data.sum_settlement_amount?.amount ?? primaryRecord?.settlement_amount?.amount ?? null;
  const rawFees = data.sum_fees_amount?.amount ?? primaryRecord?.fees?.amount ?? 0;
  const rawGross =
    data.sum_earning_amount?.amount ?? primaryRecord?.earning_amount?.amount ?? 0;

  if (rawRevenue === null || rawRevenue === undefined || rawRevenue === '') {
    return {
      items: [],
      warnings: [`Đơn ${platformOrderId} chưa có dữ liệu doanh thu (sum_settlement_amount).`],
      skippedCount: 1,
    };
  }

  const settlement = {
    platform_order_id: platformOrderId,
    revenue: parseSignedVnd(rawRevenue),
    total_fees: Math.abs(parseSignedVnd(rawFees)),
    gross_amount: parseSignedVnd(rawGross),
    settlement_status:
      typeof primaryRecord?.settlement_status === 'number'
        ? primaryRecord.settlement_status
        : null,
  };

  return {
    items: [settlement],
    warnings: [],
    skippedCount: 0,
  };
}
