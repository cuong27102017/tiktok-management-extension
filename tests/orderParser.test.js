import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseOrders } from '../src/content/orderParser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadDoc(relPath) {
  const raw = fs.readFileSync(path.resolve(__dirname, relPath), 'utf8');
  const html = raw.trim().startsWith('<tbody') ? `<table>${raw}</table>` : raw;
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('orderParser.js (EXT-05)', () => {
  it('parses COMPLETED, SHIPPING combo, and RETURNED orders while skipping unpaid orders', () => {
    const doc = loadDoc('./fixtures/orders.html');
    const { items, warnings, skippedCount } = parseOrders(doc);

    expect(items).toHaveLength(3);
    expect(skippedCount).toBe(1);
    expect(warnings).toHaveLength(1);

    expect(items[0]).toEqual({
      platform_order_id: '577123456789012345',
      status: 'COMPLETED',
      ordered_at: '2026-11-28T14:20:00+07:00',
      completed_at: '2026-11-29T10:05:00+07:00',
      refunded_at: null,
      return_reason: null,
      items: [
        {
          platform_sku_id: '1729384756102938',
          seller_sku: 'DC-INOX-45-1LI',
          raw_sku_name: 'Dây chuyền inox trơn 45cm 1li',
          quantity: 1,
          actual_unit_price: 89000,
        },
      ],
    });

    expect(items[1]).toEqual({
      platform_order_id: '577123456789012346',
      status: 'SHIPPING',
      ordered_at: '2026-12-01T23:30:00+07:00',
      completed_at: null,
      refunded_at: null,
      return_reason: null,
      items: [
        {
          platform_sku_id: '1729384756102939',
          seller_sku: 'DC-INOX-50-2LI',
          raw_sku_name: 'Dây chuyền inox trơn 50cm 2li',
          quantity: 2,
          actual_unit_price: 135000,
        },
        {
          platform_sku_id: null,
          seller_sku: 'LC-INOX-01',
          raw_sku_name: 'Lắc chân inox bi tròn Titan - Bạc 22cm',
          quantity: 1,
          actual_unit_price: 75000,
        },
      ],
    });

    expect(items[2]).toEqual({
      platform_order_id: '577123456789012347',
      status: 'RETURNED',
      ordered_at: '2026-11-25T09:15:00+07:00',
      completed_at: '2026-11-27T16:00:00+07:00',
      refunded_at: '2026-11-30T11:45:00+07:00',
      return_reason: 'Khách đổi ý - Không vừa kích thước',
      items: [
        {
          platform_sku_id: '1729384756102950',
          seller_sku: 'NH-INOX-4MM-S7',
          raw_sku_name: 'Nhẫn inox bản trơn 4mm Size 7',
          quantity: 1,
          actual_unit_price: 65000,
        },
      ],
    });
  });

  it('parses real TikTok Seller Center snapshot (docs/order-table.html)', () => {
    const doc = loadDoc('../docs/order-table.html');
    const fixedNow = new Date('2026-12-02T20:30:00+07:00');
    const { items, skippedCount } = parseOrders(doc, { now: fixedNow });

    // 50 total rows in snapshot; cancelled ("Đã hủy") rows are skipped
    expect(items.length + skippedCount).toBe(50);
    expect(items.length).toBeGreaterThan(30);
    expect(skippedCount).toBeGreaterThan(0);

    // Check SHIPPING order ("Đang trung chuyển", 2 items, 194.000₫, "14:22:04 hôm nay")
    const shippingOrder = items.find((o) => o.platform_order_id === '587522102194767573');
    expect(shippingOrder).toEqual({
      platform_order_id: '587522102194767573',
      status: 'SHIPPING',
      ordered_at: '2026-12-02T14:22:04+07:00',
      completed_at: null,
      refunded_at: null,
      return_reason: null,
      items: [
        {
          platform_sku_id: null,
          seller_sku: null,
          raw_sku_name: 'Đơn 587522102194767573 (2 mặt hàng)',
          quantity: 2,
          actual_unit_price: 97000,
        },
      ],
    });

    // Check COMPLETED order ("Đã giao hàng", 119.000₫, "25/11/2026 20:30:49")
    const completedOrder = items.find((o) => o.platform_order_id === '587384069510432018');
    expect(completedOrder).toMatchObject({
      platform_order_id: '587384069510432018',
      status: 'COMPLETED',
      ordered_at: '2026-11-25T20:30:49+07:00',
    });
    expect(completedOrder.items[0].actual_unit_price).toBe(119000);

    // Check RETURNED order ("Đã hoàn thành" + reverse_entry "Khoản hoàn tiền đã cấp")
    const refundedOrder = items.find((o) => o.platform_order_id === '587323064072308604');
    expect(refundedOrder).toMatchObject({
      platform_order_id: '587323064072308604',
      status: 'RETURNED',
      ordered_at: '2026-11-22T14:52:01+07:00',
      return_reason: 'Khoản hoàn tiền đã cấp',
    });

    // Cancelled order ("Đã hủy") should NOT be included
    expect(items.find((o) => o.platform_order_id === '587529109587527483')).toBeUndefined();
  });
});
