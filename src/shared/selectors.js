/**
 * Centralized CSS selector configuration for TikTok Seller Center (VN / SEA / Global).
 * Each entry supports an array of fallback selectors (evaluated in order).
 * Verified against real TikTok Seller Center Vietnam HTML snapshots (docs/product-table.html & docs/order-table.html).
 */
export const SELECTORS = {
  // Page-level markers used by detector.js when URL matching is ambiguous
  pageMarkers: {
    PRODUCTS: [
      '[data-id="product.manage.table.columns.id"]',
      'tr.core-table-tr[data-deferred-table-row]',
      '[data-e2e="product-list-table"]',
      '[data-testid="product-manage-table"]',
      '.tts-product-list',
    ],
    PROMOTIONS: [
      '[data-e2e="promotion-list-table"]',
      '[data-testid="promotion-manage-table"]',
      '.tts-promotion-list',
    ],
    ORDERS: [
      'tr[data-log_order_status]',
      '[data-log_click_for="order_id_link"]',
      '[data-e2e="order-list-table"]',
      '[data-testid="order-manage-table"]',
      '.tts-order-list',
    ],
  },

  // Products page (POST /api/v1/sync/products)
  products: {
    productRow: [
      'tr.core-table-tr[data-deferred-table-row]',
      '[data-e2e="product-row"]',
      '[data-testid="product-row"]',
      '.tts-product-row',
      'tr[data-product-id]',
    ],
    productIdAttr: ['data-product-id', 'data-e2e-product-id'],
    productIdInput: ['input[type="checkbox"][value]'],
    productIdBulkAttr: ['[data-bulk-edit-guide-product-id]'],
    productIdText: [
      '[data-id="product.manage.table.columns.id"]',
      '[data-e2e="product-id"]',
      '.tts-product-id',
    ],
    productName: [
      'div[class*="_product_"] .flex.justify-between.w-full > div[translate="no"]',
      '[data-e2e="product-name"]',
      '.tts-product-name',
      '.product-title',
    ],
    productStatus: [
      '[data-tid="m4b_status"]',
      '[data-e2e="product-status"]',
      '.tts-product-status',
      '.status-badge',
    ],
    productPrice: [
      '[data-bulk-edit-guide-type="price"] [class*="_salePrice_"]',
      '[data-e2e="listed-price"]',
      '.tts-listed-price',
      '.sku-price',
    ],
    expandSkuToggle: ['[data-id="product.manage.table.skus.expand"]'],
    expandSkuCount: ['[class*="_totalCount_"]'],
    skuRow: [
      '[data-e2e="sku-row"]',
      '[data-testid="sku-row"]',
      '.tts-sku-row',
      'tr[data-sku-id]',
    ],
    skuIdAttr: ['data-sku-id', 'data-e2e-sku-id'],
    skuIdText: ['[data-e2e="sku-id"]', '.tts-sku-id'],
    sellerSku: ['[data-e2e="seller-sku"]', '.tts-seller-sku', '.seller-sku-code'],
    variantName: ['[data-e2e="variant-name"]', '.tts-variant-name', '.sku-variant'],
    listedPrice: [
      '[data-e2e="listed-price"]',
      '.tts-listed-price',
      '.sku-price',
      '[data-bulk-edit-guide-type="price"] [class*="_salePrice_"]',
    ],
  },

  // Promotions page (POST /api/v1/sync/promotions)
  promotions: {
    promoRow: [
      '[data-e2e="promotion-row"]',
      '[data-testid="promotion-row"]',
      '.tts-promotion-row',
      'tr[data-promo-id]',
    ],
    promoIdAttr: ['data-promo-id', 'data-e2e-promo-id'],
    promoIdText: ['[data-e2e="promo-id"]', '.tts-promo-id'],
    promoName: ['[data-e2e="promo-name"]', '.tts-promo-name', '.promo-title'],
    promoType: ['[data-e2e="promo-type"]', '.tts-promo-type', '.promo-type-badge'],
    startAt: ['[data-e2e="promo-start-at"]', '.tts-promo-start', '[data-start-at]'],
    endAt: ['[data-e2e="promo-end-at"]', '.tts-promo-end', '[data-end-at]'],
    timeRange: ['[data-e2e="promo-time-range"]', '.tts-promo-time-range'],
    itemRow: ['[data-e2e="promo-item-row"]', '.tts-promo-item-row'],
    skuIdAttr: ['data-sku-id', 'data-e2e-sku-id'],
    skuIdText: ['[data-e2e="sku-id"]', '.tts-sku-id'],
    sellerSku: ['[data-e2e="seller-sku"]', '.tts-seller-sku'],
    promoPrice: ['[data-e2e="promo-price"]', '.tts-promo-price'],
  },

  // Orders page (POST /api/v1/sync/orders)
  orders: {
    orderCard: [
      'tr[data-log_order_status]',
      '[data-e2e="order-card"]',
      '[data-testid="order-card"]',
      '.tts-order-card',
      '[data-order-id]',
    ],
    orderIdAttr: ['data-order-id', 'data-e2e-order-id'],
    orderIdText: [
      '[data-log_click_for="order_id_link"]',
      '.order_id_number',
      '[data-e2e="order-id"]',
      '.tts-order-id',
    ],
    orderStatus: [
      '[data-e2e="order-status"]',
      '.tts-order-status',
      '.order-status-badge',
      'td:nth-child(5) .iXpiCG',
      'td:nth-child(5) .line-clamp-2',
    ],
    reverseEntry: ['[data-log_module_name="reverse_entry"]'],
    orderedAt: [
      'td.left-fixed div[elementtiming="important-paragraph"]',
      'td:nth-child(2) div[elementtiming="important-paragraph"]',
      '[data-e2e="ordered-at"]',
      '.tts-ordered-at',
    ],
    completedAt: ['[data-e2e="completed-at"]', '.tts-completed-at'],
    refundedAt: ['[data-e2e="refunded-at"]', '.tts-refunded-at'],
    returnReason: ['[data-e2e="return-reason"]', '.tts-return-reason'],
    productCard: ['[data-log_click_for="product_card"]'],
    orderTotalPrice: ['td:nth-child(8) p', 'td:nth-child(8)'],
    itemRow: ['[data-e2e="order-item-row"]', '.tts-order-item-row'],
    skuIdAttr: ['data-sku-id', 'data-e2e-sku-id'],
    skuIdText: ['[data-e2e="sku-id"]', '.tts-sku-id'],
    sellerSku: ['[data-e2e="seller-sku"]', '.tts-seller-sku'],
    rawSkuName: ['[data-e2e="order-item-name"]', '.tts-item-name', '.item-title'],
    quantity: ['[data-e2e="order-item-qty"]', '.tts-item-qty'],
    actualUnitPrice: ['[data-e2e="order-item-price"]', '.tts-item-price'],
  },
};

/**
 * Query first matching element from a list of fallback selectors.
 */
export function queryFirst(root, selectorList) {
  if (!root || !selectorList) return null;
  for (const selector of selectorList) {
    const el = root.querySelector(selector);
    if (el) return el;
  }
  return null;
}

/**
 * Query all matching elements from the first selector in the list that yields results.
 */
export function queryAllFirstMatch(root, selectorList) {
  if (!root || !selectorList) return [];
  for (const selector of selectorList) {
    const els = root.querySelectorAll(selector);
    if (els.length > 0) return Array.from(els);
  }
  return [];
}

/**
 * Read first non-empty attribute value from a list of candidate attribute names.
 */
export function readFirstAttr(el, attrNames) {
  if (!el || !attrNames) return null;
  for (const attr of attrNames) {
    const val = el.getAttribute(attr);
    if (val && val.trim()) return val.trim();
  }
  return null;
}

/**
 * Extract trimmed text content from the first matching element.
 */
export function readText(root, selectorList) {
  const el = queryFirst(root, selectorList);
  if (!el) return '';
  return (el.textContent || '').replace(/\s+/g, ' ').trim();
}
