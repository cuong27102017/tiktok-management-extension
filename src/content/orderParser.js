import {
  cleanIdText,
  cleanSellerSku,
  normalizeIsoUtc7,
  normalizeOrderStatus,
  parseQuantity,
  parseVndPrice,
} from '../shared/normalizers.js';
import {
  queryAllFirstMatch,
  queryFirst,
  readFirstAttr,
  readText,
  SELECTORS,
} from '../shared/selectors.js';

const S = SELECTORS.orders;

/**
 * Parse TikTok Seller Center Orders page DOM into backend payload items
 * matching `POST /api/v1/sync/orders` (`orders[]`).
 */
export function parseOrders(doc = document, { now = new Date() } = {}) {
  const orderCards = queryAllFirstMatch(doc, S.orderCard);
  const orders = [];
  const warnings = [];
  let skippedCount = 0;
  let listViewMissingSkuCount = 0;

  for (const card of orderCards) {
    const platformOrderId = extractOrderId(card);
    const statusCode = card.getAttribute('data-log_order_status');
    const subStatusCode = card.getAttribute('data-log_order_sub_status');
    const rawStatus = readText(card, S.orderStatus);
    const reverseText = readText(card, S.reverseEntry);
    const hasRefund = /hoàn tiền|trả hàng|refund|return/i.test(reverseText);

    const status = normalizeOrderStatus(rawStatus, {
      statusCode,
      subStatusCode,
      hasRefund,
    });

    if (!platformOrderId) {
      warnings.push('Bỏ qua 1 thẻ đơn hàng thiếu platform_order_id.');
      continue;
    }

    if (!status) {
      skippedCount += 1;
      warnings.push(
        `Bỏ qua đơn ${platformOrderId} (trạng thái "${rawStatus || statusCode || 'unknown'}" không thuộc SHIPPING/COMPLETED/RETURNED).`,
      );
      continue;
    }

    const orderedAt = normalizeIsoUtc7(readText(card, S.orderedAt), now);
    const completedAt = normalizeIsoUtc7(readText(card, S.completedAt), now);
    const refundedAt = normalizeIsoUtc7(readText(card, S.refundedAt), now);
    const returnReasonRaw = readText(card, S.returnReason);
    const returnReason = returnReasonRaw || (hasRefund ? reverseText : null) || null;

    const itemRows = queryAllFirstMatch(card, S.itemRow);
    const items = [];

    if (itemRows.length > 0) {
      for (const itemRow of itemRows) {
        const platformSkuId =
          readFirstAttr(itemRow, S.skuIdAttr) || cleanIdText(readText(itemRow, S.skuIdText)) || null;
        const sellerSku = cleanSellerSku(readText(itemRow, S.sellerSku));
        const rawSkuName = readText(itemRow, S.rawSkuName);
        const quantity = parseQuantity(readText(itemRow, S.quantity));
        const actualUnitPrice = parseVndPrice(readText(itemRow, S.actualUnitPrice));

        if (!platformSkuId && !sellerSku && !rawSkuName) continue;

        items.push({
          platform_sku_id: platformSkuId,
          seller_sku: sellerSku,
          raw_sku_name: rawSkuName,
          quantity,
          actual_unit_price: actualUnitPrice,
        });
      }
    } else {
      // Fallback for TikTok Seller Center Orders List table where product_card only shows
      // item count ("1 mặt hàng", "2 mặt hàng") and total order amount (no SKU codes in list DOM).
      const productCardText = readText(card, S.productCard);
      const totalPriceText = readText(card, S.orderTotalPrice);
      const totalPrice = parseVndPrice(totalPriceText);
      const quantity = parseQuantity(productCardText);

      if (productCardText || totalPrice > 0) {
        listViewMissingSkuCount += 1;
        items.push({
          platform_sku_id: null,
          seller_sku: null,
          raw_sku_name: `Đơn ${platformOrderId} (${productCardText || `${quantity} mặt hàng`})`,
          quantity,
          actual_unit_price: quantity > 0 ? Math.round(totalPrice / quantity) : totalPrice,
        });
      }
    }

    if (items.length === 0) {
      warnings.push(`Đơn ${platformOrderId} không có dòng sản phẩm nào, đã bỏ qua.`);
      continue;
    }

    orders.push({
      platform_order_id: platformOrderId,
      status,
      ordered_at: orderedAt,
      completed_at: completedAt,
      refunded_at: refundedAt,
      return_reason: returnReason,
      items,
    });
  }

  if (listViewMissingSkuCount > 0) {
    warnings.push(
      `Lưu ý: ${listViewMissingSkuCount} đơn hàng trên bảng danh sách TikTok không hiển thị mã SKU trong DOM (chỉ có số lượng & tổng tiền). Backend có thể báo SKU_NOT_FOUND cho các đơn thiếu mã SKU.`,
    );
  }

  return {
    items: orders,
    warnings,
    skippedCount,
  };
}

function extractOrderId(card) {
  const fromAttr = readFirstAttr(card, S.orderIdAttr);
  if (fromAttr) return fromAttr;

  const fromText = cleanIdText(readText(card, S.orderIdText));
  if (fromText) return fromText;

  const link = queryFirst(card, ['a[href*="order_no="]']);
  const href = link?.getAttribute('href') || '';
  const match = href.match(/order_no=(\d+)/);
  if (match) return match[1];

  return null;
}
