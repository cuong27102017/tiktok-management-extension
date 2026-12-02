import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, beforeEach } from 'vitest';
import { parseProductsApi } from '../src/parsers/apiProductParser.js';
import { parseOrdersApi, unixToIsoUtc7 } from '../src/parsers/apiOrderParser.js';
import { matchEndpointKind } from '../src/content/networkInterceptor.js';
import {
  clearApiCache,
  getApiCaptureStatus,
  getCapturedApiEntry,
  handleInterceptorMessage,
  INTERCEPTOR_MESSAGE_SOURCE,
} from '../src/content/apiCache.js';
import { PAGE_TYPES } from '../src/shared/constants.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOCS_DIR = path.resolve(__dirname, '..', 'docs');

const productApiFixture = JSON.parse(
  fs.readFileSync(path.join(DOCS_DIR, 'product-api.json'), 'utf-8'),
);
const orderApiFixture = JSON.parse(
  fs.readFileSync(path.join(DOCS_DIR, 'order-api.json'), 'utf-8'),
);

describe('apiProductParser (Product-level, real TikTok product-api.json)', () => {
  it('parses products strictly at product level without skus[]', () => {
    const result = parseProductsApi(productApiFixture);

    expect(result.items.length).toBeGreaterThan(0);
    expect(result.meta.totalCount).toBe(37);
    expect(result.warnings).toEqual([]);

    for (const product of result.items) {
      expect(product.platform_product_id).toMatch(/^\d+$/);
      expect(product.name.length).toBeGreaterThan(0);
      expect(Number.isInteger(product.listed_price)).toBe(true);
      expect(product.listed_price).toBeGreaterThanOrEqual(0);
      expect(typeof product.is_active).toBe('boolean');
      expect(product).not.toHaveProperty('skus');
    }

    expect(result.items[0]).toMatchObject({
      platform_product_id: '1737877608066746144',
      listed_price: 129000,
      is_active: true,
    });
  });

  it('handles malformed payload gracefully', () => {
    const result = parseProductsApi({});
    expect(result.items).toEqual([]);
    expect(result.warnings.length).toBeGreaterThan(0);
  });
});

describe('apiOrderParser (Product-level, real TikTok order-api.json)', () => {
  it('converts Unix seconds and milliseconds to ISO 8601 +07:00', () => {
    expect(unixToIsoUtc7('1796196124')).toBe('2026-12-02T14:22:04+07:00');
    expect(unixToIsoUtc7('1796196124000')).toBe('2026-12-02T14:22:04+07:00');
    expect(unixToIsoUtc7(null)).toBeNull();
  });

  it('parses combo orders with platform_product_id and exact unit price, skipping status 104 cancelled orders', () => {
    const productsResult = parseProductsApi(productApiFixture);
    const productIds = new Set(productsResult.items.map((p) => p.platform_product_id));

    const result = parseOrdersApi(orderApiFixture);

    // 4 cancelled (104) orders skipped, 4 valid SHIPPING orders parsed
    expect(result.skippedCount).toBe(4);
    expect(result.items.length).toBe(4);

    // Every synced order item's platform_product_id exists in the synced products catalog
    for (const order of result.items) {
      for (const item of order.items) {
        expect(productIds.has(item.platform_product_id)).toBe(true);
        expect(item).not.toHaveProperty('platform_sku_id');
        expect(item).not.toHaveProperty('seller_sku');
      }
    }

    const comboOrder = result.items.find((o) => o.platform_order_id === '587522102194767573');
    expect(comboOrder).toBeDefined();
    expect(comboOrder.status).toBe('SHIPPING');
    expect(comboOrder.ordered_at).toBe('2026-12-02T14:22:04+07:00');
    expect(comboOrder.completed_at).toBeNull();
    expect(comboOrder.refunded_at).toBeNull();
    expect(comboOrder.items).toHaveLength(2);

    expect(comboOrder.items[0]).toMatchObject({
      platform_product_id: '1738311579597047584',
      quantity: 1,
      actual_unit_price: 75000,
    });
    expect(comboOrder.items[1]).toMatchObject({
      platform_product_id: '1738182807916414752',
      quantity: 1,
      actual_unit_price: 119000,
    });

    // Cancelled orders must not appear in synced items
    expect(result.items.find((o) => o.platform_order_id === '587529109587527483')).toBeUndefined();
  });

  it('maps COMPLETED (103 / 102+310) and post-ship RETURNED orders correctly', () => {
    const synthetic = {
      data: {
        total_count: 2,
        main_orders: [
          {
            main_order_id: '900001',
            order_status_module: [{ main_order_status: 103, main_sub_order_status: 400 }],
            trade_order_module: { create_time: '1796196124', update_time: '1796282524000' },
            sku_module: [
              {
                product_id: '1737877608066746144',
                product_name: 'Dây chuyền Inox',
                quantity: 2,
                sku_unit_price: { price_val: '89000' },
              },
            ],
          },
          {
            main_order_id: '900002',
            order_status_module: [{ main_order_status: 102, main_sub_order_status: 310 }],
            trade_order_module: { create_time: '1796196124', update_time: '1796282524000' },
            reverse_module: [
              {
                reverse_type: 2,
                reverse_status: 50,
                refund_time: '1796290000',
                reverse_reason: 'Hàng lỗi',
              },
            ],
            sku_module: [
              {
                product_id: '1738740715932321568',
                product_name: 'Nhẫn Inox',
                quantity: 1,
                sku_unit_price: { price_val: '55000' },
              },
            ],
          },
        ],
      },
    };

    const result = parseOrdersApi(synthetic);
    expect(result.items).toHaveLength(2);
    expect(result.items[0].status).toBe('COMPLETED');
    expect(result.items[0].completed_at).toBe('2026-12-03T14:22:04+07:00');
    expect(result.items[0].items[0]).toEqual({
      platform_product_id: '1737877608066746144',
      product_name: 'Dây chuyền Inox',
      quantity: 2,
      actual_unit_price: 89000,
    });

    expect(result.items[1].status).toBe('RETURNED');
    expect(result.items[1].refunded_at).not.toBeNull();
    expect(result.items[1].return_reason).toBe('Hàng lỗi');
    expect(result.items[1].items[0].platform_product_id).toBe('1738740715932321568');
  });
});

describe('networkInterceptor & apiCache', () => {
  beforeEach(() => {
    clearApiCache();
  });

  it('matches TikTok products and orders list endpoints', () => {
    expect(
      matchEndpointKind('https://seller-vn.tiktok.com/api/v1/product/local/products/list?profile=1'),
    ).toBe('PRODUCTS');
    expect(
      matchEndpointKind('https://seller-vn.tiktok.com/api/fulfillment/order/list?aid=4068'),
    ).toBe('ORDERS');
    expect(matchEndpointKind('https://seller-vn.tiktok.com/api/v1/other/endpoint')).toBeNull();
  });

  it('stores and reports captured API payloads via postMessage handler', () => {
    const fakeWin = {};
    expect(getApiCaptureStatus(PAGE_TYPES.ORDERS).hasData).toBe(false);

    const accepted = handleInterceptorMessage(
      {
        source: fakeWin,
        data: {
          source: INTERCEPTOR_MESSAGE_SOURCE,
          kind: PAGE_TYPES.ORDERS,
          url: 'https://seller-vn.tiktok.com/api/fulfillment/order/list?aid=4068',
          payload: orderApiFixture,
          capturedAt: '2026-12-02T14:25:00.000Z',
        },
      },
      fakeWin,
    );

    expect(accepted).toBe(true);
    const status = getApiCaptureStatus(PAGE_TYPES.ORDERS);
    expect(status.hasData).toBe(true);
    expect(status.rawCount).toBe(8);
    expect(getCapturedApiEntry(PAGE_TYPES.ORDERS)?.payload).toBe(orderApiFixture);
  });
});
