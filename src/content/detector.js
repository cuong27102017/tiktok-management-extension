import { PAGE_LABELS, PAGE_TYPES } from '../shared/constants.js';
import { queryFirst, SELECTORS } from '../shared/selectors.js';

const TIKTOK_SELLER_HOST_RE = /^seller(?:-[a-z]+)?\.tiktok\.com$/i;

const URL_PATTERNS = [
  {
    type: PAGE_TYPES.PRODUCTS,
    patterns: [/\/product\/manage/i, /\/product\/list/i, /\/products(?:\/|$|\?)/i],
  },
  {
    type: PAGE_TYPES.PROMOTIONS,
    patterns: [
      /\/promotion/i,
      /\/marketing/i,
      /\/campaign/i,
      /\/flash-?sale/i,
      /\/promotions(?:\/|$|\?)/i,
    ],
  },
  {
    type: PAGE_TYPES.ORDERS,
    patterns: [/\/orders?(?:\/?(?:$|\?))/i, /\/order\/manage/i, /\/fulfillment(?:\/?(?:$|\?))/i],
  },
];

/**
 * Detect which TikTok Seller Center screen is currently active.
 * Strategy:
 *   1. Match URL path on TikTok Seller Center domains.
 *   2. Fallback to DOM table markers (also works in unit tests / saved HTML snapshots).
 */
export function detectPage(urlString, doc = typeof document !== 'undefined' ? document : null) {
  let pageType = PAGE_TYPES.UNKNOWN;
  let source = 'none';

  if (urlString) {
    try {
      const url = new URL(urlString);
      const isSellerHost = TIKTOK_SELLER_HOST_RE.test(url.hostname);
      const pathAndHash = `${url.pathname}${url.hash || ''}`;

      if (isSellerHost) {
        for (const entry of URL_PATTERNS) {
          if (entry.patterns.some((re) => re.test(pathAndHash))) {
            pageType = entry.type;
            source = 'url';
            break;
          }
        }
      }
    } catch {
      // Invalid URL string -> fall through to DOM detection
    }
  }

  if (pageType === PAGE_TYPES.UNKNOWN && doc) {
    for (const type of [PAGE_TYPES.PRODUCTS, PAGE_TYPES.PROMOTIONS, PAGE_TYPES.ORDERS]) {
      if (queryFirst(doc, SELECTORS.pageMarkers[type])) {
        pageType = type;
        source = 'dom';
        break;
      }
    }
  }

  return {
    pageType,
    label: PAGE_LABELS[pageType] || PAGE_LABELS[PAGE_TYPES.UNKNOWN],
    supported: pageType !== PAGE_TYPES.UNKNOWN,
    source,
    url: urlString || '',
  };
}
