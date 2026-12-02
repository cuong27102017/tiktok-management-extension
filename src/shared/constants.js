export const EXTENSION_VERSION = '1.0.0';

export const DEFAULT_API_BASE_URL = 'http://localhost:4000';

export const MAX_BATCH_SIZE = 100;

export const PAGE_TYPES = Object.freeze({
  PRODUCTS: 'PRODUCTS',
  PROMOTIONS: 'PROMOTIONS',
  ORDERS: 'ORDERS',
  UNKNOWN: 'UNKNOWN',
});

export const PAGE_LABELS = Object.freeze({
  [PAGE_TYPES.PRODUCTS]: 'Sản phẩm (Products)',
  [PAGE_TYPES.PROMOTIONS]: 'Khuyến mãi (Promotions)',
  [PAGE_TYPES.ORDERS]: 'Đơn hàng (Orders)',
  [PAGE_TYPES.UNKNOWN]: 'Không phải màn hình hỗ trợ',
});

export const SYNC_ENDPOINTS = Object.freeze({
  [PAGE_TYPES.PRODUCTS]: '/api/v1/sync/products',
  [PAGE_TYPES.PROMOTIONS]: '/api/v1/sync/promotions',
  [PAGE_TYPES.ORDERS]: '/api/v1/sync/orders',
});

export const PAYLOAD_KEYS = Object.freeze({
  [PAGE_TYPES.PRODUCTS]: 'products',
  [PAGE_TYPES.PROMOTIONS]: 'promotions',
  [PAGE_TYPES.ORDERS]: 'orders',
});

export const MESSAGE_TYPES = Object.freeze({
  DETECT_PAGE: 'DETECT_PAGE',
  PARSE_CURRENT_PAGE: 'PARSE_CURRENT_PAGE',
  SYNC_CURRENT_PAGE: 'SYNC_CURRENT_PAGE',
  SYNC_PROGRESS: 'SYNC_PROGRESS',
  GET_CONFIG: 'GET_CONFIG',
  SAVE_CONFIG: 'SAVE_CONFIG',
});

export const STORAGE_KEYS = Object.freeze({
  API_BASE_URL: 'api_base_url',
  EXT_API_TOKEN: 'ext_api_token',
  LAST_SYNC_RESULT: 'last_sync_result',
});

export const ERROR_CODE_HINTS = Object.freeze({
  PRODUCT_NOT_FOUND:
    'Sản phẩm chưa tồn tại trên hệ thống. Vui lòng mở màn hình Sản phẩm trên TikTok Seller Center và bấm Sync trước.',
  PRODUCT_MISSING_CATEGORY:
    'Sản phẩm chưa được gán nhóm ngành hàng. Vui lòng vào Web App -> Danh mục Sản phẩm để gán Category.',
  SKU_NOT_FOUND:
    'SKU chưa tồn tại trên hệ thống. Vui lòng mở màn hình Sản phẩm trên TikTok Seller Center và bấm Sync trước.',
  SKU_MISSING_CATEGORY:
    'SKU chưa được gán nhóm ngành hàng. Vui lòng vào Web App -> Danh mục Sản phẩm & SKU để gán Category.',
});
