import { describe, expect, it } from 'vitest';
import {
  normalizeIsoUtc7,
  normalizeOrderStatus,
  normalizeProductActive,
  normalizePromoType,
  parseQuantity,
  parseVariantAttributes,
  parseVndPrice,
} from '../src/shared/normalizers.js';

describe('normalizers', () => {
  it('parses VND currency formats and price ranges into integers', () => {
    expect(parseVndPrice('120.000₫')).toBe(120000);
    expect(parseVndPrice('₫145,000')).toBe(145000);
    expect(parseVndPrice('95.000 VNĐ')).toBe(95000);
    expect(parseVndPrice('159.000₫ - 179.000₫')).toBe(159000);
    expect(parseVndPrice('89000')).toBe(89000);
    expect(parseVndPrice('')).toBe(0);
  });

  it('normalizes absolute and Vietnamese relative timestamps to ISO 8601 +07:00', () => {
    const fixedNow = new Date('2026-12-02T20:30:00+07:00'); // Wednesday

    expect(normalizeIsoUtc7('01/12/2026 23:30:00', fixedNow)).toBe('2026-12-01T23:30:00+07:00');
    expect(normalizeIsoUtc7('28/11/2026 14:20', fixedNow)).toBe('2026-11-28T14:20:00+07:00');
    expect(normalizeIsoUtc7('2026-12-01T20:00:00+07:00', fixedNow)).toBe(
      '2026-12-01T20:00:00+07:00',
    );
    // UTC Z -> shifted +7h
    expect(normalizeIsoUtc7('2026-12-01T16:30:00Z', fixedNow)).toBe('2026-12-01T23:30:00+07:00');
    // Relative formats from live TikTok Seller Center
    expect(normalizeIsoUtc7('7 phút trước', fixedNow)).toBe('2026-12-02T20:23:00+07:00');
    expect(normalizeIsoUtc7('14:22:04 hôm nay', fixedNow)).toBe('2026-12-02T14:22:04+07:00');
    expect(normalizeIsoUtc7('Thứ Ba 23:28:27', fixedNow)).toBe('2026-12-01T23:28:27+07:00');
    expect(normalizeIsoUtc7('Thứ Năm 12:23:43', fixedNow)).toBe('2026-11-26T12:23:43+07:00');
    expect(normalizeIsoUtc7(null, fixedNow)).toBeNull();
    expect(normalizeIsoUtc7('--', fixedNow)).toBeNull();
  });

  it('parses jewelry variant_attributes JSONB accurately', () => {
    expect(parseVariantAttributes('45cm - 1li')).toEqual({
      length: '45cm',
      width: '1li',
    });
    expect(parseVariantAttributes('Màu: Bạc, Chiều dài: 22cm')).toEqual({
      color: 'Bạc',
      length: '22cm',
    });
    expect(parseVariantAttributes('Size 7 - 4mm - Vàng')).toEqual({
      size: 'Size 7',
      width: '4mm',
      color: 'Vàng',
    });
    expect(parseVariantAttributes('Mặc định')).toEqual({});
  });

  it('normalizes order statuses to SHIPPING / COMPLETED / RETURNED or null', () => {
    expect(normalizeOrderStatus('Đang vận chuyển')).toBe('SHIPPING');
    expect(normalizeOrderStatus('Đang trung chuyển')).toBe('SHIPPING');
    expect(normalizeOrderStatus('Đã giao hàng')).toBe('COMPLETED');
    expect(normalizeOrderStatus('Đã hoàn thành')).toBe('COMPLETED');
    expect(normalizeOrderStatus('Đã hoàn thành', { hasRefund: true })).toBe('RETURNED');
    expect(normalizeOrderStatus('Đã hoàn tiền / Trả hàng')).toBe('RETURNED');
    expect(normalizeOrderStatus('Chờ thanh toán')).toBeNull();
    expect(normalizeOrderStatus('Đã hủy')).toBeNull();
  });

  it('normalizes product active status, promo type, and quantity', () => {
    expect(normalizeProductActive('Trên kệ')).toBe(true);
    expect(normalizeProductActive('Đang hoạt động')).toBe(true);
    expect(normalizeProductActive('Ngừng bán')).toBe(false);
    expect(normalizeProductActive('Hết hàng')).toBe(false);
    expect(normalizePromoType('Flash Sale Livestream')).toBe('FLASHSALE_LIVESTREAM');
    expect(normalizePromoType('Giảm giá sản phẩm')).toBe('PRODUCT_DISCOUNT');
    expect(parseQuantity('x2')).toBe(2);
    expect(parseQuantity('SL: 3')).toBe(3);
    expect(parseQuantity('2 mặt hàng')).toBe(2);
  });
});
