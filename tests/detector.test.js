import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { detectPage } from '../src/content/detector.js';
import { PAGE_TYPES } from '../src/shared/constants.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadFixtureDoc(filename) {
  const html = fs.readFileSync(path.join(__dirname, 'fixtures', filename), 'utf8');
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('detector.js', () => {
  it('detects screens by TikTok Seller Center URL', () => {
    expect(detectPage('https://seller-vn.tiktok.com/product/manage?tab=all', null)).toMatchObject({
      pageType: PAGE_TYPES.PRODUCTS,
      supported: true,
      source: 'url',
    });

    expect(
      detectPage('https://seller-vn.tiktok.com/promotion/marketing-tools/flash-sale', null),
    ).toMatchObject({
      pageType: PAGE_TYPES.PROMOTIONS,
      supported: true,
      source: 'url',
    });

    expect(detectPage('https://seller-vn.tiktok.com/order?selected_sort=1', null)).toMatchObject({
      pageType: PAGE_TYPES.ORDERS,
      supported: true,
      source: 'url',
    });

    expect(
      detectPage('https://seller-vn.tiktok.com/order/detail?order_no=587543872511903696', null),
    ).toMatchObject({
      pageType: PAGE_TYPES.UNKNOWN,
      supported: false,
    });
  });

  it('returns UNKNOWN for non-TikTok URLs without DOM markers', () => {
    const emptyDoc = new DOMParser().parseFromString('<html><body></body></html>', 'text/html');
    expect(detectPage('https://google.com/search?q=tiktok', emptyDoc)).toMatchObject({
      pageType: PAGE_TYPES.UNKNOWN,
      supported: false,
    });
  });

  it('falls back to DOM markers on HTML fixtures', () => {
    expect(detectPage('', loadFixtureDoc('products.html')).pageType).toBe(PAGE_TYPES.PRODUCTS);
    expect(detectPage('', loadFixtureDoc('promotions.html')).pageType).toBe(PAGE_TYPES.PROMOTIONS);
    expect(detectPage('', loadFixtureDoc('orders.html')).pageType).toBe(PAGE_TYPES.ORDERS);
  });
});
