import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parsePromotions } from '../src/content/promotionParser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadDoc(filename) {
  const html = fs.readFileSync(path.join(__dirname, 'fixtures', filename), 'utf8');
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('promotionParser.js (EXT-04)', () => {
  it('parses flashsale livestream and product discount promotions from promotions.html fixture', () => {
    const doc = loadDoc('promotions.html');
    const { items, warnings } = parsePromotions(doc);

    expect(warnings).toEqual([]);
    expect(items).toHaveLength(2);

    expect(items[0]).toEqual({
      platform_promo_id: '7382910475829102',
      name: 'Flashsale Livestream Tối 01/12',
      promo_type: 'FLASHSALE_LIVESTREAM',
      start_at: '2026-12-01T20:00:00+07:00',
      end_at: '2026-12-01T22:00:00+07:00',
      items: [
        {
          platform_sku_id: '1729384756102938',
          seller_sku: 'DC-INOX-45-1LI',
          promo_price: 89000,
        },
        {
          platform_sku_id: null,
          seller_sku: 'LC-INOX-01',
          promo_price: 69000,
        },
      ],
    });

    expect(items[1]).toEqual({
      platform_promo_id: '7382910475829200',
      name: 'Giảm giá cuối tuần 12.12',
      promo_type: 'PRODUCT_DISCOUNT',
      start_at: '2026-12-12T00:00:00+07:00',
      end_at: '2026-12-12T23:59:59+07:00',
      items: [
        {
          platform_sku_id: '1729384756102939',
          seller_sku: 'DC-INOX-50-2LI',
          promo_price: 119000,
        },
      ],
    });
  });
});
