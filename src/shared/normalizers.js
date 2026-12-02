/**
 * Normalization helpers enforcing Engineering Spec v1.0 rules:
 * - Currency: Integer VND (BIGINT on backend), no decimals.
 * - Timestamps: ISO 8601 in Asia/Ho_Chi_Minh (YYYY-MM-DDTHH:mm:ss+07:00).
 * - Order Status: SHIPPING | COMPLETED | RETURNED.
 * - Variant Attributes: JSONB key-value map parsed from jewelry variant strings.
 */

/**
 * Parse a VND currency string (e.g. "120.000₫", "₫ 89,000", "89000 VND") into an integer.
 * If a price range is given (e.g. "159.000₫ - 179.000₫"), parses the first (lowest) price.
 * Returns 0 if unparseable.
 */
export function parseVndPrice(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.round(raw);
  }
  if (!raw || typeof raw !== 'string') return 0;

  // Handle price ranges like "159.000₫ - 179.000₫" or "159.000₫ ~ 179.000₫"
  const firstSegment = raw.split(/\s*[-–~]\s*/)[0] || raw;

  // Strip everything except digits (VND has no fractional minor units)
  const digits = firstSegment.replace(/[^\d]/g, '');
  if (!digits) return 0;
  const parsed = Number.parseInt(digits, 10);
  return Number.isSafeInteger(parsed) ? parsed : 0;
}

/**
 * Parse an integer quantity (e.g. "x2", "SL: 3", "2 mặt hàng", "1") into a positive integer (>= 1).
 */
export function parseQuantity(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  if (!raw || typeof raw !== 'string') return 1;
  const match = raw.match(/\d+/);
  if (!match) return 1;
  const parsed = Number.parseInt(match[0], 10);
  return parsed > 0 ? parsed : 1;
}

/**
 * Extract numeric/alphanumeric platform ID from labels like "ID: 1729384756000001", "ID:1737877608066746144" or "SKU ID: 12345".
 * Returns null if empty.
 */
export function cleanIdText(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(/^(product\s*id|sku\s*id|order\s*id|promo\s*id|mã\s*đơn|id)\s*[:#-]?\s*/i, '')
    .trim();
  return cleaned || null;
}

/**
 * Clean seller SKU code from labels like "Seller SKU: DC-INOX-45-1LI" or "SKU người bán: ...".
 */
export function cleanSellerSku(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(/^(seller\s*sku|sku\s*người\s*bán|mã\s*sku|sku)\s*[:#-]?\s*/i, '')
    .trim();
  return cleaned || null;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

const UTC7_OFFSET_MS = 7 * 60 * 60 * 1000;

function formatDateAsUtc7(date) {
  const shifted = new Date(date.getTime() + UTC7_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = pad2(shifted.getUTCMonth() + 1);
  const d = pad2(shifted.getUTCDate());
  const hh = pad2(shifted.getUTCHours());
  const mm = pad2(shifted.getUTCMinutes());
  const ss = pad2(shifted.getUTCSeconds());
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}+07:00`;
}

function getUtc7Parts(date) {
  const shifted = new Date(date.getTime() + UTC7_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    dayOfWeek: shifted.getUTCDay(), // 0 = Sun, 1 = Mon, ..., 6 = Sat
  };
}

const VN_WEEKDAYS = [
  { re: /chủ\s*nhật/i, dow: 0 },
  { re: /thứ\s*hai|thứ\s*2/i, dow: 1 },
  { re: /thứ\s*ba|thứ\s*3/i, dow: 2 },
  { re: /thứ\s*tư|thứ\s*4/i, dow: 3 },
  { re: /thứ\s*năm|thứ\s*5/i, dow: 4 },
  { re: /thứ\s*sáu|thứ\s*6/i, dow: 5 },
  { re: /thứ\s*bảy|thứ\s*7/i, dow: 6 },
];

/**
 * Convert a Date or TikTok Seller Center date string into ISO 8601 UTC+7:
 * `YYYY-MM-DDTHH:mm:ss+07:00`.
 *
 * Supported formats:
 * - Already ISO 8601 with +07:00: "2026-12-01T20:00:00+07:00"
 * - ISO 8601 with Z or other offset -> converted to +07:00
 * - DD/MM/YYYY HH:mm:ss or DD/MM/YYYY HH:mm (VN Seller Center standard)
 * - YYYY-MM-DD HH:mm:ss or YYYY-MM-DD HH:mm
 * - Vietnamese relative formats used on live TikTok Seller Center:
 *   - "7 phút trước", "2 giờ trước", "30 giây trước"
 *   - "14:22:04 hôm nay", "09:15:00 hôm qua"
 *   - "Thứ Ba 23:28:27", "Thứ Năm 12:23:43", "Chủ Nhật 08:00:00"
 */
export function normalizeIsoUtc7(raw, now = new Date()) {
  if (!raw) return null;

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return formatDateAsUtc7(raw);
  }

  if (typeof raw !== 'string') return null;
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text || /^(-|--|n\/a|null|chưa có)$/i.test(text)) return null;

  // 1. ISO 8601 with explicit timezone (+HH:mm, -HH:mm, or Z)
  const isoTzMatch = text.match(
    /(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:\d{2})/,
  );
  if (isoTzMatch) {
    const [, y, m, d, hh, mm, ss = '00', tz] = isoTzMatch;
    if (tz === '+07:00') {
      return `${y}-${m}-${d}T${hh}:${mm}:${ss}+07:00`;
    }
    const parsed = new Date(`${y}-${m}-${d}T${hh}:${mm}:${ss}${tz}`);
    if (!Number.isNaN(parsed.getTime())) {
      return formatDateAsUtc7(parsed);
    }
  }

  // 2. VN format: DD/MM/YYYY HH:mm(:ss)? (assumed already in Asia/Ho_Chi_Minh UTC+7)
  const vnMatch = text.match(
    /(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/,
  );
  if (vnMatch) {
    const [, d, m, y, hh = '00', mm = '00', ss = '00'] = vnMatch;
    return `${y}-${pad2(m)}-${pad2(d)}T${pad2(hh)}:${pad2(mm)}:${pad2(ss)}+07:00`;
  }

  // 3. YYYY-MM-DD HH:mm(:ss)? (no timezone -> assumed Asia/Ho_Chi_Minh UTC+7)
  const ymdMatch = text.match(
    /(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/,
  );
  if (ymdMatch) {
    const [, y, m, d, hh = '00', mm = '00', ss = '00'] = ymdMatch;
    return `${y}-${pad2(m)}-${pad2(d)}T${pad2(hh)}:${pad2(mm)}:${pad2(ss)}+07:00`;
  }

  // 4. Relative: "7 phút trước" / "2 giờ trước" / "30 giây trước"
  const agoMatch = text.match(/(\d+)\s*(giây|phút|giờ|ngày)\s*trước/i);
  if (agoMatch) {
    const amount = Number.parseInt(agoMatch[1], 10);
    const unit = agoMatch[2].toLowerCase();
    const unitMs =
      unit === 'giây'
        ? 1000
        : unit === 'phút'
          ? 60 * 1000
          : unit === 'giờ'
            ? 60 * 60 * 1000
            : 24 * 60 * 60 * 1000;
    return formatDateAsUtc7(new Date(now.getTime() - amount * unitMs));
  }

  // 5. Relative: "14:22:04 hôm nay" / "14:22:04 hôm qua"
  const todayMatch = text.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(hôm\s*nay|hôm\s*qua)/i);
  if (todayMatch) {
    const [, hh, mm, ss = '00', dayWord] = todayMatch;
    const daysBack = /qua/i.test(dayWord) ? 1 : 0;
    const base = new Date(now.getTime() - daysBack * 24 * 60 * 60 * 1000);
    const { year, month, day } = getUtc7Parts(base);
    return `${year}-${pad2(month)}-${pad2(day)}T${pad2(hh)}:${pad2(mm)}:${pad2(ss)}+07:00`;
  }

  // 6. Relative weekday: "Thứ Ba 23:28:27", "Thứ Năm 12:23:43", "Chủ Nhật 09:00:00"
  const timeMatch = text.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (timeMatch) {
    for (const wd of VN_WEEKDAYS) {
      if (wd.re.test(text)) {
        const [, hh, mm, ss = '00'] = timeMatch;
        const { dayOfWeek } = getUtc7Parts(now);
        let diff = (dayOfWeek - wd.dow + 7) % 7;
        if (diff === 0) diff = 7; // Weekday label without "hôm nay" refers to previous occurrence
        const target = new Date(now.getTime() - diff * 24 * 60 * 60 * 1000);
        const { year, month, day } = getUtc7Parts(target);
        return `${year}-${pad2(month)}-${pad2(day)}T${pad2(hh)}:${pad2(mm)}:${pad2(ss)}+07:00`;
      }
    }
  }

  return null;
}

/**
 * Parse jewelry variant strings into structured `variant_attributes` JSONB object.
 * Examples:
 * - "45cm - 1li" -> { length: "45cm", width: "1li" }
 * - "Màu: Bạc, Size: 18cm" -> { color: "Bạc", size: "18cm" }
 * - "50cm / 2mm / Vàng" -> { length: "50cm", width: "2mm", color: "Vàng" }
 */
export function parseVariantAttributes(variantName) {
  if (!variantName || typeof variantName !== 'string') return {};
  const trimmed = variantName.trim();
  if (!trimmed || /^mặc\s*định$/i.test(trimmed)) return {};

  const attrs = {};
  const parts = trimmed
    .split(/\s*(?:,|\/|\|| - )\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  let extraIdx = 1;

  for (const part of parts) {
    // Explicit "Key: Value" pattern
    const kv = part.match(/^([^:：]+)\s*[:：]\s*(.+)$/);
    if (kv) {
      const rawKey = kv[1].trim().toLowerCase();
      const val = kv[2].trim();
      const mappedKey = mapAttributeKey(rawKey);
      attrs[mappedKey] = val;
      continue;
    }

    // Heuristic inference for Inox Jewelry (dây chuyền, lắc tay, nhẫn...)
    if (/^\d+(?:\.\d+)?\s*cm$/i.test(part)) {
      attrs.length = part.replace(/\s+/g, '');
    } else if (/^\d+(?:\.\d+)?\s*(?:li|ly|mm)$/i.test(part)) {
      attrs.width = part.replace(/\s+/g, '');
    } else if (/^(?:size\s*)?\d{1,2}$/i.test(part)) {
      attrs.size = part;
    } else if (/^(bạc|vàng|vàng hồng|đen|trắng|silver|gold|rose gold|black)$/i.test(part)) {
      attrs.color = part;
    } else {
      attrs[`attr_${extraIdx++}`] = part;
    }
  }

  return attrs;
}

function mapAttributeKey(rawKey) {
  if (/^(chiều dài|dài|length)$/.test(rawKey)) return 'length';
  if (/^(độ dày|bản|rộng|width|thickness)$/.test(rawKey)) return 'width';
  if (/^(màu|màu sắc|color)$/.test(rawKey)) return 'color';
  if (/^(kích cỡ|size|ni)$/.test(rawKey)) return 'size';
  if (/^(kiểu|mẫu|style|design)$/.test(rawKey)) return 'style';
  return rawKey.replace(/\s+/g, '_');
}

/**
 * Normalize TikTok Seller Center product active state.
 */
export function normalizeProductActive(rawStatus) {
  if (typeof rawStatus === 'boolean') return rawStatus;
  if (!rawStatus || typeof rawStatus !== 'string') return true;
  const s = rawStatus.trim().toLowerCase();
  if (
    /ngừng bán|đã ẩn|tạm ngưng|hết hàng|đã hủy kích hoạt|bị đình chỉ|bị xóa|bản nháp|inactive|deactivated|suspended|deleted|frozen|draft|out of stock/.test(
      s,
    )
  ) {
    return false;
  }
  return true;
}

/**
 * Normalize promotion type strings into backend enum-like codes.
 */
export function normalizePromoType(rawType, promoName = '') {
  const combined = `${rawType || ''} ${promoName || ''}`.toLowerCase();
  if (/flash\s*sale.*live|livestream.*flash|live\s*flash/.test(combined)) {
    return 'FLASHSALE_LIVESTREAM';
  }
  if (/flash\s*sale|flash\s*deal/.test(combined)) {
    return 'FLASHSALE';
  }
  if (/voucher|mã giảm giá|coupon/.test(combined)) {
    return 'VOUCHER';
  }
  if (/combo|bundle|mua kèm/.test(combined)) {
    return 'BUNDLE_DEAL';
  }
  if (/giảm giá|discount|product discount/.test(combined)) {
    return 'PRODUCT_DISCOUNT';
  }
  return (rawType || 'OTHER').trim().toUpperCase().replace(/\s+/g, '_');
}

/**
 * Normalize TikTok Seller Center order status into the 3 Financial Engine states:
 * SHIPPING | COMPLETED | RETURNED.
 * Returns null if the order is in a pre-shipment/unpaid/cancelled-before-ship state
 * that does not map to the 3 recognized states.
 */
export function normalizeOrderStatus(rawStatus, { statusCode = null, subStatusCode = null, hasRefund = false } = {}) {
  if (hasRefund) return 'RETURNED';

  if (rawStatus && typeof rawStatus === 'string') {
    const s = rawStatus.trim().toLowerCase();

    // Exact canonical values
    if (s === 'shipping') return 'SHIPPING';
    if (s === 'completed') return 'COMPLETED';
    if (s === 'returned') return 'RETURNED';

    // Cancelled / Unpaid -> skip
    if (/đã hủy|chờ thanh toán|cancelled|canceled|unpaid/.test(s)) {
      return null;
    }

    // Returned / Refunded (avoid matching "đã hoàn thành")
    if (/hoàn tiền|trả hàng|hoàn đơn|return|refund/.test(s)) {
      return 'RETURNED';
    }

    // Completed / Delivered
    if (/hoàn thành|đã giao|giao thành công|completed|delivered/.test(s)) {
      return 'COMPLETED';
    }

    // Shipping / In transit / Shipped / Awaiting collection
    if (
      /đang giao|đang vận chuyển|chờ lấy hàng|đã bàn giao|đang trung chuyển|shipping|in transit|shipped|to receive|awaiting collection/.test(
        s,
      )
    ) {
      return 'SHIPPING';
    }
  }

  // Fallback to TikTok Seller Center numeric `data-log_order_status` / `data-log_order_sub_status`
  if (statusCode === '104') return null; // Cancelled
  if (statusCode === '103') return 'COMPLETED';
  if (statusCode === '102') {
    if (subStatusCode === '310') return 'COMPLETED'; // Delivered
    return 'SHIPPING'; // 305 = In transit
  }

  return null;
}
