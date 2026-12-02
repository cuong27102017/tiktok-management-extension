import { normalizeIsoUtc7, parseVndPrice } from '../shared/normalizers.js';

/**
 * Convert Unix timestamp (seconds or milliseconds, string or number) into ISO 8601 `+07:00`.
 */
export function unixToIsoUtc7(rawTimestamp) {
  if (rawTimestamp === null || rawTimestamp === undefined || rawTimestamp === '') return null;
  const num = Number(rawTimestamp);
  if (!Number.isFinite(num) || num <= 0) return null;

  // 10-digit seconds vs 13-digit milliseconds
  const ms = num < 1e12 ? num * 1000 : num;
  return normalizeIsoUtc7(new Date(ms));
}

/**
 * Resolve TikTok Fulfillment API order status into Financial Engine canonical states:
 * SHIPPING | COMPLETED | RETURNED | null (skip cancelled/unpaid before ship).
 */
function resolveOrderStatus(order) {
  const statusModules = Array.isArray(order?.order_status_module) ? order.order_status_module : [];
  const primary = statusModules[0] || {};
  const mainStatus = Number(primary.main_order_status);
  const subStatus = Number(primary.main_sub_order_status);

  // 104 = Cancelled (before shipping / stocking) -> skip
  if (mainStatus === 104) {
    return { status: null, skipReason: 'Đã hủy (status 104)' };
  }

  // Check post-shipment return/refund in reverse_module
  const reverseModules = Array.isArray(order?.reverse_module) ? order.reverse_module : [];
  const postShipRefund = reverseModules.find(
    (rev) => rev && rev.reverse_type !== 4 && (rev.refund_time || rev.reverse_status),
  );
  if (postShipRefund) {
    return {
      status: 'RETURNED',
      refundedAt: unixToIsoUtc7(postShipRefund.refund_time),
      returnReason: postShipRefund.reverse_reason || null,
    };
  }

  // 103 = Completed; 102 + sub 310 = Delivered
  if (mainStatus === 103 || (mainStatus === 102 && subStatus === 310)) {
    return { status: 'COMPLETED' };
  }

  // 101 = To Ship / Awaiting collection; 102 + sub 305 = In transit
  if (mainStatus === 101 || mainStatus === 102) {
    return { status: 'SHIPPING' };
  }

  return { status: null, skipReason: `Trạng thái không hỗ trợ (${mainStatus || 'unknown'})` };
}

/**
 * Parse TikTok Seller Center `/api/fulfillment/order/list` JSON response
 * into Product-level order payload items for `POST /api/v1/sync/orders` (`orders[]`).
 */
export function parseOrdersApi(apiResponse) {
  const rawOrders = apiResponse?.data?.main_orders;
  if (!Array.isArray(rawOrders)) {
    return {
      items: [],
      warnings: ['Dữ liệu API Đơn hàng không có mảng data.main_orders hợp lệ.'],
      skippedCount: 0,
      meta: { totalCount: 0 },
    };
  }

  const orders = [];
  const warnings = [];
  let skippedCount = 0;

  for (const order of rawOrders) {
    const platformOrderId = order?.main_order_id ? String(order.main_order_id).trim() : null;
    if (!platformOrderId) {
      warnings.push('Bỏ qua 1 đơn hàng thiếu main_order_id.');
      continue;
    }

    const resolved = resolveOrderStatus(order);
    if (!resolved.status) {
      skippedCount += 1;
      warnings.push(`Bỏ qua đơn ${platformOrderId} (${resolved.skipReason}).`);
      continue;
    }

    const trade = order.trade_order_module || {};
    const orderedAt = unixToIsoUtc7(trade.create_time);
    const completedAt =
      resolved.status === 'COMPLETED' ? unixToIsoUtc7(trade.update_time) : null;
    const refundedAt = resolved.refundedAt || null;
    const returnReason = resolved.returnReason || null;

    const rawItems =
      Array.isArray(order.sku_module) && order.sku_module.length > 0
        ? order.sku_module
        : Array.isArray(order.fulfill_line_module)
          ? order.fulfill_line_module
          : [];

    const items = [];
    for (const line of rawItems) {
      const platformProductId = line?.product_id ? String(line.product_id).trim() : null;
      const productName = typeof line?.product_name === 'string' ? line.product_name.trim() : '';
      const quantity = Math.max(1, Number(line?.quantity) || 1);

      const unitPriceVal =
        line?.sku_unit_price?.price_val ??
        line?.sku_unit_price?.format_price ??
        line?.sku_total_price?.price_val ??
        0;
      const actualUnitPrice = parseVndPrice(String(unitPriceVal));

      if (!platformProductId) continue;

      items.push({
        platform_product_id: platformProductId,
        product_name: productName,
        quantity,
        actual_unit_price: actualUnitPrice,
      });
    }

    if (items.length === 0) {
      warnings.push(`Đơn ${platformOrderId} không có sản phẩm hợp lệ (thiếu product_id), đã bỏ qua.`);
      continue;
    }

    orders.push({
      platform_order_id: platformOrderId,
      status: resolved.status,
      ordered_at: orderedAt,
      completed_at: completedAt,
      refunded_at: refundedAt,
      return_reason: returnReason,
      items,
    });
  }

  return {
    items: orders,
    warnings,
    skippedCount,
    meta: {
      totalCount: Number(apiResponse?.data?.total_count ?? rawOrders.length),
    },
  };
}
