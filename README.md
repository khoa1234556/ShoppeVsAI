# ShoppeVsAI

Sàn thương mại điện tử nhiều cửa hàng, hỗ trợ khách mua, người bán, nhân viên, KOL và quản trị viên.

## Chức năng

- **Khách hàng:** tìm sản phẩm, giỏ hàng nhiều shop, đặt hàng COD, quản lý địa chỉ, theo dõi đơn và yêu cầu hoàn hàng.
- **Cửa hàng:** quản lý sản phẩm, tồn kho, nhân viên, đơn hàng, vận đơn, voucher và tài chính.
- **Quản trị sàn:** quản lý sản phẩm, duyệt hồ sơ bán hàng/KOL, tổ chức khuyến mãi và theo dõi tài chính.
- **KOL và giao hàng:** tạo liên kết giới thiệu, theo dõi hoa hồng; nhân viên giao hàng xử lý vận đơn được giao.
- **Trao đổi và AI:** chat người mua–người bán và thông báo thời gian thực; chat AI qua n8n, đăng nhập Google/Facebook và tìm kiếm bằng ảnh là các tính năng tùy chọn.

Hiện hệ thống chỉ hỗ trợ thanh toán COD, phí giao hàng demo 30.000₫/shop; vận đơn, xác nhận mua gói voucher và thanh toán hoa hồng được xử lý thủ công.

## Công nghệ và cấu trúc

- `apps/web`: React, TypeScript, Vite, React Router, TanStack Query, React Hook Form và Zod.
- `apps/api`: NestJS, REST API (`/api/v1`), Prisma, MySQL 8.4, Socket.IO và Jest.
- `apps/api/prisma`: cấu trúc dữ liệu, migration và dữ liệu mẫu.
- `apps/image-search`: Python, FastAPI và CLIP cho tìm kiếm bằng ảnh tùy chọn.
- `docker-compose.yml`: MySQL cho môi trường phát triển. Xem [kiến trúc và luồng nghiệp vụ](docs/architecture.md).

## Cài đặt trên Windows

Cần Node.js 22, npm, Docker Desktop đang chạy và PowerShell. Python 3.13 chỉ cần cho tìm kiếm bằng ảnh.

Tại thư mục dự án, tạo cấu hình nếu chưa có và thay `JWT_SECRET` trong `apps/api/.env` bằng chuỗi ngẫu nhiên riêng:

```powershell
if (-not (Test-Path apps\api\.env)) { Copy-Item apps\api\.env.example apps\api\.env }
npm ci
docker compose up -d mysql
docker compose ps
```

Khi MySQL hiện `healthy`, chạy:

```powershell
npm run db:generate
npm run db:migrate
npm run db:seed
```

`db:migrate` áp dụng các migration đã có lên cơ sở dữ liệu được cấu hình; không đặt lại dữ liệu. `db:seed` tạo dữ liệu demo và có thể chạy lặp lại.

Mở hai terminal tại thư mục dự án:

```powershell
npm run dev:api
```

```powershell
npm run dev:web
```

Mở web tại <http://localhost:5173> và tài liệu API tại <http://localhost:3000/api/docs>. Dừng từng ứng dụng bằng `Ctrl+C`; dừng MySQL bằng `docker compose stop mysql`. Không dùng `docker compose down -v` nếu muốn giữ dữ liệu.

## Tài khoản demo

| Vai trò | Email |
|---|---|
| Khách hàng | `customer@demo.local` |
| Khách hàng thứ hai | `customer2@demo.local` |
| Chủ cửa hàng | `owner@demo.local` |
| Quản trị sàn | `admin@demo.local` |
| KOL | `kol@demo.local` |
| Nhân viên giao hàng | `courier@demo.local` |

Mật khẩu demo: `Demo123!`. Có thể thử voucher `GIAMSAN10`, `NHAXINH20` và liên kết KOL `demo-kol-link`. Không sử dụng tài khoản hoặc khóa demo khi triển khai công khai.

## Kiểm tra

```powershell
npm run lint   # Kiểm tra kiểu dữ liệu API và web
npm test       # Chạy kiểm thử API
npm run build  # Tạo bản dựng API và web
```

Thử luồng cơ bản: đăng nhập khách hàng → thêm sản phẩm từ hai shop → báo giá và đặt COD → chuyển sang tài khoản chủ shop để xác nhận đơn.

## Tích hợp tùy chọn

- **Google/Facebook:** điền các biến `GOOGLE_*` hoặc `FACEBOOK_*` trong `apps/api/.env`; đăng ký đường dẫn trả về `http://localhost:3000/api/v1/auth/google/callback` hoặc `/auth/facebook/callback` tại nhà cung cấp. Khởi động lại API sau khi cấu hình.
- **Chat AI qua n8n:** điền `N8N_CHAT_WEBHOOK_URL` và `N8N_CHAT_WEBHOOK_SECRET`. Webhook nhận yêu cầu `POST` có header `Authorization: Bearer <secret>` và trả JSON chứa `reply`. Có hai loại yêu cầu: `buyer_question` cho chat với shop và `assistant_chat` cho chat AI riêng.
- **Tìm bằng ảnh:** đặt `IMAGE_SEARCH_SERVICE_URL` và `IMAGE_SEARCH_API_KEY` trong `apps/api/.env`, rồi chạy dịch vụ Python bên dưới. Lần đầu cần Internet để tải mô hình CLIP.

```powershell
Set-Location apps\image-search
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
$env:IMAGE_SEARCH_API_KEY = "khoa-ngau-nhien-giong-trong-api-env"
$env:IMAGE_SEARCH_MEDIA_BASE_URL = "http://127.0.0.1:3000"
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Tìm ảnh hiện xét tối đa 100 sản phẩm mới nhất có ảnh; ảnh ứng viên lớn hơn 768 KiB bị bỏ qua.

## Lưu trữ và cấu hình

Ảnh/video lưu trong `UPLOAD_DIR` (mặc định `uploads` trong thư mục chạy API), còn MySQL lưu đường dẫn. Hãy sao lưu cả hai. Ảnh/video sản phẩm tối đa 8 tệp, 20 MB/tệp; ảnh đại diện tối đa 5 MB. Giỏ hàng lưu trên trình duyệt và không đồng bộ giữa các thiết bị.

`apps/api/.env.example` liệt kê biến cấu hình. Nếu đổi cổng MySQL, cập nhật `DATABASE_URL`; nếu đổi địa chỉ web hoặc API, cập nhật `WEB_ORIGIN`, `API_PUBLIC_URL` và `VITE_API_URL` tương ứng. Không đưa `.env` và khóa bí mật lên Git.
