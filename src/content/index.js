import { MESSAGE_TYPES, PAGE_TYPES } from '../shared/constants.js';
import { parseOrdersApi } from '../parsers/apiOrderParser.js';
import { parseProductsApi } from '../parsers/apiProductParser.js';
import { getApiCaptureStatus, getCapturedApiEntry, initApiCacheListener } from './apiCache.js';
import { detectPage } from './detector.js';
import { parsePromotions } from './promotionParser.js';
import { enrichOrdersWithSettlements } from './settlementFetcher.js';

// Start listening for MAIN-world intercepted API responses immediately (document_start)
initApiCacheListener();

const API_BASED_PAGES = new Set([PAGE_TYPES.PRODUCTS, PAGE_TYPES.ORDERS]);

function reportProgress(message) {
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
    chrome.runtime
      .sendMessage({
        type: MESSAGE_TYPES.SYNC_PROGRESS,
        progress: { message },
      })
      .catch(() => {});
  }
}

async function parseFromApiCache(pageType) {
  const entry = getCapturedApiEntry(pageType);
  if (!entry) {
    return {
      ok: false,
      code: 'API_NOT_CAPTURED',
      error:
        'Chưa bắt được dữ liệu API từ TikTok Seller Center. Vui lòng nhấn F5 tải lại trang (hoặc chuyển trang/lọc lại) rồi bấm Sync.',
    };
  }

  if (pageType === PAGE_TYPES.PRODUCTS) {
    const parsed = parseProductsApi(entry.payload);
    return {
      ok: true,
      dataSource: 'api',
      capturedAt: entry.capturedAt,
      items: parsed.items,
      warnings: parsed.warnings || [],
      skippedCount: parsed.skippedCount || 0,
    };
  }

  // PAGE_TYPES.ORDERS: parse order list, then automatically enrich each order with settlement revenue & fees
  const parsed = parseOrdersApi(entry.payload);
  const warnings = [...(parsed.warnings || [])];

  if (parsed.items.length === 0) {
    return {
      ok: true,
      dataSource: 'api',
      capturedAt: entry.capturedAt,
      items: [],
      warnings,
      skippedCount: parsed.skippedCount || 0,
    };
  }

  const enriched = await enrichOrdersWithSettlements(parsed.items, {
    capturedOrderListUrl: entry.url,
    origin: window.location.origin,
    onProgress: ({ current, total }) => {
      reportProgress(`Đang lấy doanh thu & phí đơn ${current}/${total}...`);
    },
  });

  warnings.push(...enriched.warnings);

  return {
    ok: true,
    dataSource: 'api',
    capturedAt: entry.capturedAt,
    items: enriched.orders,
    warnings,
    skippedCount: parsed.skippedCount || 0,
  };
}

async function parseCurrentPageData(pageType) {
  if (API_BASED_PAGES.has(pageType)) {
    return parseFromApiCache(pageType);
  }

  if (pageType === PAGE_TYPES.PROMOTIONS) {
    const parsed = parsePromotions(document);
    return {
      ok: true,
      dataSource: 'dom',
      items: parsed.items,
      warnings: parsed.warnings || [],
      skippedCount: parsed.skippedCount || 0,
    };
  }

  return {
    ok: false,
    code: 'UNSUPPORTED_PAGE',
    error: 'Màn hình hiện tại không được hỗ trợ đồng bộ.',
  };
}

if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return false;

    if (message.type === MESSAGE_TYPES.DETECT_PAGE) {
      const info = detectPage(window.location.href, document);
      const usesApi = API_BASED_PAGES.has(info.pageType);
      sendResponse({
        ok: true,
        ...info,
        usesApi,
        apiCapture: usesApi ? getApiCaptureStatus(info.pageType) : null,
      });
      return false;
    }

    if (message.type === MESSAGE_TYPES.PARSE_CURRENT_PAGE) {
      (async () => {
        const info = detectPage(window.location.href, document);
        if (!info.supported) {
          sendResponse({
            ok: false,
            code: 'UNSUPPORTED_PAGE',
            error:
              'Trang hiện tại không phải màn hình Sản phẩm, Khuyến mãi hoặc Đơn hàng của TikTok Seller Center.',
            ...info,
          });
          return;
        }

        const result = await parseCurrentPageData(info.pageType);
        sendResponse({
          ...info,
          ...result,
        });
      })().catch((err) => {
        sendResponse({
          ok: false,
          code: 'PARSE_ERROR',
          error:
            err instanceof Error
              ? err.message
              : 'Lỗi không xác định khi trích xuất dữ liệu trang hiện tại.',
        });
      });

      // Keep message channel open for async response
      return true;
    }

    return false;
  });
}
