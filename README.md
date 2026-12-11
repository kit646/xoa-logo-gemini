# Xóa Logo Gemini

Ứng dụng web tĩnh (100% client-side) giúp **xóa logo ✦ của Google Gemini** bằng thuật toán **Reverse Alpha Blending** trong Web Worker, tích hợp **tạo ảnh AI** với `gemini-nano-banana-2.1` và **đồng bộ dữ liệu mã hóa AES-GCM** giữa nhiều thiết bị qua GitHub.

Trang web trực tuyến: https://kit646.github.io/xoa-logo-gemini/

## Tính năng chính

- **Xóa logo Gemini (100% tại trình duyệt)**:
  - Hỗ trợ kéo thả, chọn nhiều tệp hoặc dán nhanh (`Ctrl+V`) với định dạng PNG, JPG, WebP.
  - Tự động dò vị trí logo ✦ ở góc dưới phải bằng **Normalized Cross-Correlation (NCC)** quanh vị trí chuẩn `±12px` (96×96px lề 64px cho ảnh cạnh dài > 1024px; 48×48px lề 32px cho ảnh nhỏ hơn).
  - Khôi phục pixel gốc bằng công thức `C = (C' − α·255) / (1 − α)` (giới hạn `α ≤ 0.99`) chạy trong **Web Worker** để không làm đơ giao diện.
  - Thanh trượt so sánh **Trước / Sau**, **kính lúp 4x** soi vùng logo và tùy chọn chỉnh tay tọa độ nếu cần.
  - Tải từng ảnh dạng PNG hoặc **Tải tất cả dạng ZIP**.
- **Tạo ảnh AI**:
  - Gọi trực tiếp Gemini API (`ai.interactions.create`), mặc định `gemini-3-pro-image` (Nano Banana Pro — Gemini 3) và hỗ trợ chọn `gemini-nano-banana-2.1` (Nano Banana 2.1) hoặc `gemini-3.1-flash-lite-image` (Nano Banana 2 Lite).
  - Hỗ trợ tải ảnh xuống hoặc bấm **Chuyển sang Xóa logo** ngay lập tức.
- **Lịch sử & Đồng bộ mã hóa đa thiết bị**:
  - Lưu cục bộ bằng **IndexedDB** (dùng được khi offline).
  - Mã hóa **AES-GCM** (khóa sinh từ PBKDF2 200.000 vòng từ API key) và đẩy lên repo riêng tư `kit646/xoa-logo-gemini-data`.
  - Đồng bộ tự động khi mở trang, mỗi 60 giây và khi bấm **Đồng bộ ngay**, gộp theo mục sửa sau cùng (Last-Write-Wins) có tombstone và xử lý xung đột `sha` (409).

## Hướng dẫn lấy Gemini API Key

1. Truy cập [Google AI Studio — API Keys](https://aistudio.google.com/apikey).
2. Đăng nhập bằng tài khoản Google và bấm **Create API key**.
3. Sao chép API key và dán vào tab **Tạo ảnh AI** hoặc **Cài đặt** trên web. Key chỉ được lưu trong `localStorage` của trình duyệt trên máy bạn.

## Hướng dẫn tạo GitHub Fine-grained Token (tùy chọn để đồng bộ)

1. Vào **GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens** (`https://github.com/settings/tokens?type=beta`).
2. Bấm **Generate new token**:
   - **Repository access**: chọn **Only select repositories** → chọn `kit646/xoa-logo-gemini-data`.
   - **Permissions → Repository permissions**: đặt **Contents** thành **Read and write** (các quyền khác giữ *No access*).
3. Sao chép token và dán vào mục **Cài đặt** trên web.
4. Trên máy khác, chỉ cần nhập **cùng Gemini API key** và token để thấy toàn bộ lịch sử ảnh & prompt đã đồng bộ.

## Chạy cục bộ

```bash
npm install
npm test
npm run dev
```

Build bản production:

```bash
npm run build
```

## Lưu ý về SynthID

Công cụ này chỉ xóa logo hiển thị (✦) ở góc ảnh bằng toán học, **không can thiệp** vào chữ ký số ẩn **SynthID** của Google. Ảnh sau khi xóa vẫn có thể được các hệ thống kiểm tra nhận diện là ảnh tạo bởi AI.
