# TikTok Shop Sync Chrome Extension (Manifest V3)

Chrome Extension dành cho **Squad Extension** thuộc dự án Hệ thống Quản lý Sản phẩm, Đơn hàng & Tính toán Doanh thu/Lợi nhuận TikTok Shop (Ngành hàng Trang sức Inox).

## Tính năng chính (EXT-01 → EXT-07)

- **Manifest V3 (`src/manifest.json`)**: Service Worker ESM, Content Script IIFE, Popup UI, icon PNG 16/48/128.
- **Tự động nhận diện màn hình (`src/content/detector.js`)**: Nhận diện 3 màn hình TikTok Seller Center (`Products`, `Promotions`, `Orders`) theo URL và fallback theo DOM marker.
- **3 DOM Parsers chuẩn OpenAPI v1.0**:
  - `src/content/productParser.js` → `POST /api/v1/sync/products` (hỗ trợ cả case có và không có `platform_sku_id`, trích xuất `variant_attributes` JSONB, giá nguyên VNĐ).
  - `src/content/promotionParser.js` → `POST /api/v1/sync/promotions` (timestamp ISO 8601 `+07:00`).
  - `src/content/orderParser.js` → `POST /api/v1/sync/orders` (chuẩn hóa trạng thái `SHIPPING` / `COMPLETED` / `RETURNED`, bỏ qua đơn chưa thanh toán/hủy trước khi giao, giữ nguyên ngày theo `UTC+7`).
- **Auto-chunking Sync Client (`src/background/syncClient.js`)**: Tự động chia lô tối đa **100 bản ghi/request**, gửi header `Authorization: Bearer <EXT_API_TOKEN>` + `X-Extension-Version`, gộp tổng `total`, `success_count`, `failed_count`, `inserted`, `updated`, và `errors[]`.
- **Popup UI (`src/popup/`)**: Cấu hình `API_BASE_URL` & `EXT_API_TOKEN` lưu trong `chrome.storage.local`, hiển thị tiến độ đồng bộ, KPI kết quả, cảnh báo riêng cho `SKU_NOT_FOUND` (nhắc sync Sản phẩm trước) và `SKU_MISSING_CATEGORY`.

## Lệnh phát triển

```bash
# Cài đặt dependencies
npm install

# Chạy toàn bộ unit tests (Vitest + jsdom)
npm test

# Build bản load unpacked vào thư mục dist/
npm run build

# Watch mode khi dev
npm run build:watch

# Build và đóng gói file .zip phát hành vào release/
npm run package
```

## Cài đặt Load Unpacked trên Chrome

1. Chạy `npm run build`.
2. Mở `chrome://extensions/` → bật **Developer mode**.
3. Nhấn **Load unpacked** → chọn thư mục `dist/`.
4. Mở popup Extension, nhập `API Base URL` (mặc định `http://localhost:4000`) và `EXT_API_TOKEN` tạo từ Web App.
5. Mở TikTok Seller Center theo thứ tự: **Sản phẩm → Khuyến mãi → Đơn hàng** và bấm **Sync Trang Hiện Tại**.

## Cập nhật Selector khi có HTML Snapshot thực tế

Toàn bộ CSS selectors nằm tập trung tại `src/shared/selectors.js` (mỗi trường hỗ trợ danh sách selector fallback theo thứ tự ưu tiên). Khi thu thập DOM thực tế từ `seller-vn.tiktok.com`, thay thế file mẫu trong `tests/fixtures/` và cập nhật `src/shared/selectors.js`, sau đó chạy `npm test` để kiểm chứng.
