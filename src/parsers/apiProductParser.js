import { parseVndPrice } from '../shared/normalizers.js';

function resolveProductActive(product) {
  // TikTok Seller Center: product_status === 4 (Live) or product_main_status === 1 (Active/On-shelf)
  if (typeof product?.product_status_view?.product_main_status === 'number') {
    return product.product_status_view.product_main_status === 1;
  }
  if (typeof product?.product_status === 'number') {
    return product.product_status === 4;
  }
  return Boolean(product?.is_online_version ?? true);
}

function resolveProductListedPrice(product) {
  const rawPrice =
    product?.price_range?.min_sale_price ??
    product?.skus?.[0]?.base_price?.sale_price ??
    product?.skus?.[0]?.region_prices?.[0]?.sale_price ??
    product?.sale_price_ranges?.[0]?.price_range ??
    0;

  return parseVndPrice(String(rawPrice));
}

/**
 * Parse TikTok Seller Center `/api/v1/product/local/products/list` JSON response
 * into Product-level payload items for `POST /api/v1/sync/products` (`products[]`).
 */
export function parseProductsApi(apiResponse) {
  const rawProducts = apiResponse?.data?.products;
  if (!Array.isArray(rawProducts)) {
    return {
      items: [],
      warnings: ['Dữ liệu API Sản phẩm không có mảng data.products hợp lệ.'],
      meta: { totalCount: 0 },
    };
  }

  const products = [];
  const warnings = [];

  for (const prod of rawProducts) {
    const platformProductId = prod?.product_id ? String(prod.product_id).trim() : null;
    const name = typeof prod?.product_name === 'string' ? prod.product_name.trim() : '';

    if (!platformProductId || !name) {
      warnings.push('Bỏ qua 1 sản phẩm thiếu product_id hoặc product_name.');
      continue;
    }

    products.push({
      platform_product_id: platformProductId,
      name,
      listed_price: resolveProductListedPrice(prod),
      is_active: resolveProductActive(prod),
    });
  }

  return {
    items: products,
    warnings,
    meta: {
      totalCount: Number(apiResponse?.data?.total_product_count ?? products.length),
    },
  };
}
