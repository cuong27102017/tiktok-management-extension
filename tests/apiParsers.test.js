import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, beforeEach } from 'vitest';
import { parseProductsApi } from '../src/parsers/apiProductParser.js';
import { parseOrdersApi, unixToIsoUtc7 } from '../src/parsers/apiOrderParser.js';
import { parseOrderDetailApi, parseSignedVnd } from '../src/parsers/apiOrderDetailParser.js';
import {
  buildOrderStatementUrl,
  enrichOrdersWithSettlements,
} from '../src/content/settlementFetcher.js';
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
const orderDetailFixture = JSON.parse(
  fs.readFileSync(path.join(DOCS_DIR, 'order-detail.json'), 'utf-8'),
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

describe('apiOrderParser (Order List, real TikTok order-api.json)', () => {
  it('converts Unix seconds and milliseconds to ISO 8601 +07:00', () => {
    expect(unixToIsoUtc7('1796196124')).toBe('2026-12-02T14:22:04+07:00');
    expect(unixToIsoUtc7('1796196124000')).toBe('2026-12-02T14:22:04+07:00');
    expect(unixToIsoUtc7(null)).toBeNull();
  });

  it('parses orders with platform_order_id, status, and product items for COGS lookup (no unit price)', () => {
    const productsResult = parseProductsApi(productApiFixture);
    const productIds = new Set(productsResult.items.map((p) => p.platform_product_id));

    const result = parseOrdersApi(orderApiFixture);

    // 4 cancelled (104) orders skipped, 4 valid SHIPPING orders parsed
    expect(result.skippedCount).toBe(4);
    expect(result.items.length).toBe(4);

    for (const order of result.items) {
      for (const item of order.items) {
        expect(productIds.has(item.platform_product_id)).toBe(true);
        expect(item).not.toHaveProperty('platform_sku_id');
        expect(item).not.toHaveProperty('seller_sku');
        expect(item).not.toHaveProperty('actual_unit_price');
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
    });
    expect(comboOrder.items[1]).toMatchObject({
      platform_product_id: '1738182807916414752',
      quantity: 1,
    });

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
    });

    expect(result.items[1].status).toBe('RETURNED');
    expect(result.items[1].refunded_at).not.toBeNull();
    expect(result.items[1].return_reason).toBe('Hàng lỗi');
    expect(result.items[1].items[0].platform_product_id).toBe('1738740715932321568');
  });
});

describe('apiOrderDetailParser (Order Settlement, real TikTok order-detail.json)', () => {
  it('parses signed VND amounts accurately', () => {
    expect(parseSignedVnd('88015')).toBe(88015);
    expect(parseSignedVnd('-20985')).toBe(-20985);
    expect(parseSignedVnd('-20.985₫')).toBe(-20985);
    expect(parseSignedVnd('109000.00')).toBe(109000);
  });

  it('extracts platform_order_id, revenue (sum_settlement_amount), total_fees (sum_fees_amount), and gross_amount', () => {
    const result = parseOrderDetailApi(
      orderDetailFixture,
      'https://seller-vn.tiktok.com/api/v1/pay/statement/order/list?reference_id=587543872511903696',
    );

    expect(result.warnings).toEqual([]);
    expect(result.items).toEqual([
      {
        platform_order_id: '587543872511903696',
        revenue: 88015,
        total_fees: 20985,
        gross_amount: 109000,
        settlement_status: 1,
      },
    ]);
  });

  it('falls back to reference_id from requestUrl when order_records is empty', () => {
    const result = parseOrderDetailApi(
      {
        data: {
          order_records: [],
          sum_settlement_amount: { amount: '50000' },
          sum_fees_amount: { amount: '-10000' },
          sum_earning_amount: { amount: '60000' },
        },
      },
      'https://seller-vn.tiktok.com/api/v1/pay/statement/order/list?reference_id=587599999999999999',
    );

    expect(result.items).toEqual([
      {
        platform_order_id: '587599999999999999',
        revenue: 50000,
        total_fees: 10000,
        gross_amount: 60000,
        settlement_status: null,
      },
    ]);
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

  it('stores and reports captured API payloads for ORDERS', () => {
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
          capturedAt: '2026-12-03T11:30:00.000Z',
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

describe('settlementFetcher (auto-enrich orders from Order List page)', () => {
  it('builds /api/v1/pay/statement/order/list URL copying seller session params from order list URL', () => {
    const url = buildOrderStatementUrl(
      '587531586301167049',
      'https://seller-vn.tiktok.com/api/fulfillment/order/list?aid=4068&oec_seller_id=7494906031792817952&fp=verify_abc',
      'https://seller-vn.tiktok.com',
    );
    const parsed = new URL(url);
    expect(parsed.pathname).toBe('/api/v1/pay/statement/order/list');
    expect(parsed.searchParams.get('reference_id')).toBe('587531586301167049');
    expect(parsed.searchParams.get('oec_seller_id')).toBe('7494906031792817952');
    expect(parsed.searchParams.get('seller_id')).toBe('7494906031792817952');
    expect(parsed.searchParams.get('fp')).toBe('verify_abc');
    expect(parsed.searchParams.get('page_type')).toBe('12');
    expect(parsed.searchParams.get('need_total_amount')).toBe('true');
  });

  it('enriches orders with revenue & total_fees and falls back to null with warning on error', async () => {
    const baseOrders = [
      { platform_order_id: '587543872511903696', status: 'SHIPPING', items: [] },
      { platform_order_id: '587500000000000000', status: 'SHIPPING', items: [] },
    ];

    const mockFetch = async (url) => {
      if (url.includes('587543872511903696')) {
        return { ok: true, status: 200, data: orderDetailFixture };
      }
      return { ok: false, status: 500, data: null, error: 'HTTP 500' };
    };

    const progressEvents = [];
    const { orders, warnings } = await enrichOrdersWithSettlements(baseOrders, {
      capturedOrderListUrl: 'https://seller-vn.tiktok.com/api/fulfillment/order/list?aid=4068',
      origin: 'https://seller-vn.tiktok.com',
      fetchFn: mockFetch,
      delayMs: 0,
      onProgress: (p) => progressEvents.push(p),
    });

    expect(progressEvents).toHaveLength(2);
    expect(orders[0]).toMatchObject({
      platform_order_id: '587543872511903696',
      revenue: 88015,
      total_fees: 20985,
      gross_amount: 109000,
      settlement_status: 1,
    });
    expect(orders[1]).toMatchObject({
      platform_order_id: '587500000000000000',
      revenue: null,
      total_fees: null,
      gross_amount: null,
      settlement_status: null,
    });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('587500000000000000');
  });
});
