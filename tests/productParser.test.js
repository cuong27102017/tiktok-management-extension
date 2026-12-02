import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseProducts } from '../src/content/productParser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadDoc(relPath) {
  const html = fs.readFileSync(path.resolve(__dirname, relPath), 'utf8');
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('productParser.js (EXT-03)', () => {
  it('parses all products and SKUs from products.html fixture matching OpenAPI contract', () => {
    const doc = loadDoc('./fixtures/products.html');
    const { items, warnings } = parseProducts(doc);

    expect(warnings).toEqual([]);
    expect(items).toHaveLength(3);

    expect(items[0]).toEqual({
      platform_product_id: '1729384756000001',
      name: 'Dây chuyền inox trơn không gỉ',
      is_active: true,
      skus: [
        {
          platform_sku_id: '1729384756102938',
          seller_sku: 'DC-INOX-45-1LI',
          variant_name: '45cm - 1li',
          variant_attributes: { length: '45cm', width: '1li' },
          listed_price: 120000,
        },
        {
          platform_sku_id: '1729384756102939',
          seller_sku: 'DC-INOX-50-2LI',
          variant_name: '50cm - 2li',
          variant_attributes: { length: '50cm', width: '2li' },
          listed_price: 145000,
        },
      ],
    });

    expect(items[1]).toEqual({
      platform_product_id: '1729384756000002',
      name: 'Lắc chân inox bi tròn Titan',
      is_active: true,
      skus: [
        {
          platform_sku_id: null,
          seller_sku: 'LC-INOX-01',
          variant_name: 'Màu: Bạc, Chiều dài: 22cm',
          variant_attributes: { color: 'Bạc', length: '22cm' },
          listed_price: 95000,
        },
      ],
    });

    expect(items[2]).toEqual({
      platform_product_id: '1729384756000003',
      name: 'Nhẫn inox bản trơn 4mm',
      is_active: false,
      skus: [
        {
          platform_sku_id: '1729384756102950',
          seller_sku: 'NH-INOX-4MM-S7',
          variant_name: 'Size 7 - 4mm - Vàng',
          variant_attributes: { size: 'Size 7', width: '4mm', color: 'Vàng' },
          listed_price: 65000,
        },
      ],
    });
  });

  it('parses real TikTok Seller Center snapshot (docs/product-table.html)', () => {
    const doc = loadDoc('../docs/product-table.html');
    const { items, warnings, deferredPlaceholderCount } = parseProducts(doc);

    // 6 rendered products in viewport, 31 virtualized placeholder rows skipped
    expect(items).toHaveLength(6);
    expect(deferredPlaceholderCount).toBe(31);
    expect(warnings.length).toBeGreaterThan(0);

    // First product: single-SKU product
    expect(items[0]).toEqual({
      platform_product_id: '1737877608066746144',
      name: 'Dây Vuông Trơn 3Li - INOX Cao Cấp, không ĐEN, không GỈ. Dây chuyền INOX sáng đẹp, phụ kiện thời trang',
      is_active: true,
      skus: [
        {
          platform_sku_id: '1737877608066746144',
          seller_sku: '1737877608066746144',
          variant_name: 'Mặc định',
          variant_attributes: {},
          listed_price: 129000,
        },
      ],
    });

    // Third product: multi-SKU range ("159.000₫ - 179.000₫" -> 159000)
    expect(items[2]).toMatchObject({
      platform_product_id: '1737879566377453344',
      is_active: true,
      skus: [
        {
          platform_sku_id: '1737879566377453344',
          listed_price: 159000,
        },
      ],
    });
  });
});
