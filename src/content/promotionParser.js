import {
  cleanIdText,
  cleanSellerSku,
  normalizeIsoUtc7,
  normalizePromoType,
  parseVndPrice,
} from '../shared/normalizers.js';
import {
  queryAllFirstMatch,
  queryFirst,
  readFirstAttr,
  readText,
  SELECTORS,
} from '../shared/selectors.js';

const S = SELECTORS.promotions;

/**
 * Parse TikTok Seller Center Promotions/Flashsale page DOM into backend payload items
 * matching `POST /api/v1/sync/promotions` (`promotions[]`).
 */
export function parsePromotions(doc = document) {
  const promoRows = queryAllFirstMatch(doc, S.promoRow);
  const promotions = [];
  const warnings = [];

  for (const row of promoRows) {
    const platformPromoId =
      readFirstAttr(row, S.promoIdAttr) || cleanIdText(readText(row, S.promoIdText));
    const name = readText(row, S.promoName);
    const rawType = readText(row, S.promoType);
    const promoType = normalizePromoType(rawType, name);

    const { startAt, endAt } = extractPromoTimeRange(row);

    if (!platformPromoId || !name) {
      warnings.push(
        `Bỏ qua 1 chương trình khuyến mãi thiếu platform_promo_id hoặc tên (${platformPromoId || name || 'unknown'}).`,
      );
      continue;
    }

    const itemRows = queryAllFirstMatch(row, S.itemRow);
    const items = [];

    for (const itemRow of itemRows) {
      const platformSkuId =
        readFirstAttr(itemRow, S.skuIdAttr) || cleanIdText(readText(itemRow, S.skuIdText)) || null;
      const sellerSku = cleanSellerSku(readText(itemRow, S.sellerSku));
      const promoPrice = parseVndPrice(readText(itemRow, S.promoPrice));

      if (!platformSkuId && !sellerSku) continue;

      items.push({
        platform_sku_id: platformSkuId,
        seller_sku: sellerSku,
        promo_price: promoPrice,
      });
    }

    if (items.length === 0) {
      warnings.push(`Khuyến mãi ${platformPromoId} (${name}) không có SKU item nào, đã bỏ qua.`);
      continue;
    }

    promotions.push({
      platform_promo_id: platformPromoId,
      name,
      promo_type: promoType,
      start_at: startAt,
      end_at: endAt,
      items,
    });
  }

  return {
    items: promotions,
    warnings,
  };
}

function extractPromoTimeRange(row) {
  const startEl = queryFirst(row, S.startAt);
  const endEl = queryFirst(row, S.endAt);

  let startAt = normalizeIsoUtc7(
    startEl?.getAttribute('data-start-at') || startEl?.textContent || '',
  );
  let endAt = normalizeIsoUtc7(endEl?.getAttribute('data-end-at') || endEl?.textContent || '');

  if (!startAt || !endAt) {
    const rangeText = readText(row, S.timeRange);
    if (rangeText) {
      const parts = rangeText.split(/\s*(?:-|–|~|đến|to)\s+/i);
      if (parts.length >= 2) {
        if (!startAt) startAt = normalizeIsoUtc7(parts[0]);
        if (!endAt) endAt = normalizeIsoUtc7(parts[1]);
      }
    }
  }

  return { startAt, endAt };
}
