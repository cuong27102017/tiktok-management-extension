import {
  cleanIdText,
  cleanSellerSku,
  normalizeProductActive,
  parseVariantAttributes,
  parseVndPrice,
} from '../shared/normalizers.js';
import {
  queryAllFirstMatch,
  queryFirst,
  readFirstAttr,
  readText,
  SELECTORS,
} from '../shared/selectors.js';

const S = SELECTORS.products;

/**
 * Parse TikTok Seller Center Products page DOM into backend payload items
 * matching `POST /api/v1/sync/products` (`products[]`).
 */
export function parseProducts(doc = document) {
  const productRows = queryAllFirstMatch(doc, S.productRow);
  const products = [];
  const warnings = [];
  let deferredPlaceholderCount = 0;

  for (const row of productRows) {
    // Skip TikTok Seller Center virtual-scroll placeholder rows (<td aria-hidden="true" colspan="8">)
    if (isDeferredPlaceholderRow(row)) {
      deferredPlaceholderCount += 1;
      continue;
    }

    const platformProductId = extractProductId(row);
    const name = readText(row, S.productName);
    const statusText = readText(row, S.productStatus);
    const isActive = normalizeProductActive(statusText);

    if (!platformProductId || !name) {
      warnings.push(
        `Bỏ qua 1 dòng sản phẩm thiếu platform_product_id hoặc tên sản phẩm (${platformProductId || name || 'unknown'}).`,
      );
      continue;
    }

    const expandRow = getFollowingExpandRow(row);
    let skuRows = queryAllFirstMatch(row, S.skuRow);
    if (skuRows.length === 0 && expandRow) {
      skuRows = queryAllFirstMatch(expandRow, S.skuRow);
    }

    const skus = [];

    if (skuRows.length > 0) {
      for (const skuRow of skuRows) {
        const sku = parseSkuRow(skuRow);
        if (sku) skus.push(sku);
      }
    } else {
      // Fallback 1: SKU info directly on the product row
      const fallbackSku = parseSkuRow(row);
      if (fallbackSku) {
        skus.push(fallbackSku);
      } else {
        // Fallback 2: Real TikTok Seller Center single-SKU or collapsed multi-SKU row
        const listedPrice = parseVndPrice(readText(row, S.productPrice));
        const collapsedSkuCount = expandRow ? readText(expandRow, S.expandSkuCount) : '';

        if (expandRow && queryFirst(expandRow, S.expandSkuToggle)) {
          warnings.push(
            `Sản phẩm ${platformProductId} có ${collapsedSkuCount || 'nhiều SKU'} đang thu gọn; đã tạm đồng bộ ở mức sản phẩm (bấm "Mở rộng" nếu cần sync chi tiết từng SKU).`,
          );
        }

        skus.push({
          platform_sku_id: platformProductId,
          seller_sku: platformProductId,
          variant_name: 'Mặc định',
          variant_attributes: {},
          listed_price: listedPrice,
        });
      }
    }

    if (skus.length === 0) {
      warnings.push(`Sản phẩm ${platformProductId} (${name}) không có SKU hợp lệ, đã bỏ qua.`);
      continue;
    }

    products.push({
      platform_product_id: platformProductId,
      name,
      is_active: isActive,
      skus,
    });
  }

  if (deferredPlaceholderCount > 0) {
    warnings.push(
      `Có ${deferredPlaceholderCount} sản phẩm nằm ngoài khung nhìn (virtual scroll) chưa được TikTok render; hãy cuộn trang xuống nếu muốn đồng bộ thêm.`,
    );
  }

  return {
    items: products,
    warnings,
    deferredPlaceholderCount,
  };
}

function isDeferredPlaceholderRow(row) {
  if (!row || row.tagName !== 'TR') return false;
  const cells = row.querySelectorAll('td');
  return cells.length === 1 && cells[0].getAttribute('aria-hidden') === 'true';
}

function getFollowingExpandRow(row) {
  const next = row?.nextElementSibling;
  if (next && next.classList && next.classList.contains('core-table-expand-content')) {
    return next;
  }
  return null;
}

function extractProductId(row) {
  const fromAttr = readFirstAttr(row, S.productIdAttr);
  if (fromAttr) return fromAttr;

  const fromText = cleanIdText(readText(row, S.productIdText));
  if (fromText) return fromText;

  const checkbox = queryFirst(row, S.productIdInput);
  const fromCheckbox = checkbox?.getAttribute('value')?.trim();
  if (fromCheckbox && /^\d+$/.test(fromCheckbox)) return fromCheckbox;

  const bulkEl = queryFirst(row, S.productIdBulkAttr);
  const fromBulk = bulkEl?.getAttribute('data-bulk-edit-guide-product-id')?.trim();
  if (fromBulk) return fromBulk;

  return null;
}

function parseSkuRow(skuEl) {
  const platformSkuId =
    readFirstAttr(skuEl, S.skuIdAttr) || cleanIdText(readText(skuEl, S.skuIdText)) || null;
  const sellerSku = cleanSellerSku(readText(skuEl, S.sellerSku));
  const variantName = readText(skuEl, S.variantName) || 'Mặc định';
  const listedPrice = parseVndPrice(readText(skuEl, S.listedPrice));

  // Need at least platform_sku_id or seller_sku to identify the SKU
  if (!platformSkuId && !sellerSku) {
    return null;
  }

  return {
    platform_sku_id: platformSkuId,
    seller_sku: sellerSku,
    variant_name: variantName,
    variant_attributes: parseVariantAttributes(variantName),
    listed_price: listedPrice,
  };
}
