# ShoppeVsAI

Sàn thương mại điện tử đa đối tác được triển khai theo từng giai đoạn. Hiện có: MySQL, Prisma schema/seed, NestJS REST API, đăng nhập bằng mật khẩu hoặc OAuth Google/Facebook, workspace theo membership, catalog/chi tiết sản phẩm, giỏ hàng nhiều shop, đặt đơn COD, sổ địa chỉ khách hàng, theo dõi trạng thái đơn, quản lý sản phẩm và media, nhân viên/vận đơn/hoàn hàng, voucher và sự kiện khuyến mãi, link affiliate và sổ cái tài chính. Khách hàng gửi hồ sơ bán hàng/KOL và ADMIN có thể duyệt, từ chối hoặc yêu cầu bổ sung; quyết định tạo workspace/hồ sơ tương ứng trong transaction. Chat buyer–seller hỗ trợ realtime qua Socket.IO; thông báo trạng thái đơn và quyết định hồ sơ được lưu. Tìm kiếm ảnh dùng CLIP chạy cục bộ.

> Thanh toán hiện chỉ hỗ trợ COD; phí giao là mức demo cố định 30.000₫/shop. Vận đơn được nhập thủ công, chưa kết nối hãng vận chuyển; xác nhận gói voucher và thanh toán hoa hồng là thao tác quản trị thủ công. Chatbot n8n chỉ bật khi cấu hình webhook. Không dùng tài khoản và khóa local cho môi trường production.

## Kiến trúc

- `apps/web`: React, TypeScript, Vite, React Router, TanStack Query, React Hook Form, Zod và Tailwind CSS.
- `apps/api`: NestJS modular monolith, REST `/api/v1`, Swagger, Prisma ORM.
- MySQL 8.4 chạy bằng Docker Compose; InnoDB, `utf8mb4`.
- ERD, quan hệ và luồng nghiệp vụ: [docs/architecture.md](./docs/architecture.md).

## Yêu cầu

- Windows 10/11, VS Code, Git.
- Node.js 22 LTS (Node 26 đã có thể gặp vấn đề tương thích với một số gói native).
- Docker Desktop đang chạy.

## Khởi động trên Windows / PowerShell

Mở PowerShell tại thư mục dự án:

```powershell
Copy-Item apps\api\.env.example apps\api\.env
npm install
docker compose up -d mysql
docker compose ps
npm run db:generate
npm run db:migrate
npm run db:seed
```

Chỉ chạy migration khi `docker compose ps` hiển thị MySQL ở trạng thái `healthy`. Migration chỉ áp dụng các thay đổi tăng dần lên database hiện có `shoppe_vs_ai`; không tạo database shadow hay database ứng dụng mới.

Mở **hai terminal PowerShell** trong VS Code:

```powershell
# Terminal 1
npm run dev:api
```

```powershell
# Terminal 2
npm run dev:web
```

Mở `http://localhost:5173`; Swagger tại `http://localhost:3000/api/docs`.

### Tài khoản demo

| Không gian | Email | Mật khẩu |
|---|---|---|
| Chủ cửa hàng Nhà Xinh Demo | `owner@demo.local` | `Demo123!` |
| Khách hàng | `customer@demo.local` | `Demo123!` |
| Khách hàng thứ hai | `customer2@demo.local` | `Demo123!` |
| KOL đã duyệt | `kol@demo.local` | `Demo123!` |
| Quản trị sàn | `admin@demo.local` | `Demo123!` |
| Nhân viên giao hàng | `courier@demo.local` | `Demo123!` |

Các tài khoản được tạo bởi seed; chủ shop có thể chuyển giữa workspace Khách hàng và Nhà Xinh Demo. Seed có voucher `GIAMSAN10`, `NHAXINH20`, gói voucher mẫu và link `demo-kol-link`. Dữ liệu seed có thể chạy lặp lại.

## Kiểm tra Giai đoạn 1 và 2

1. Chạy các lệnh khởi động ở trên; xác nhận Docker container MySQL healthy và chạy `npm run db:seed`. Seed có thể chạy lặp lại; có hai shop để thử giỏ nhiều shop.
2. Vào web, tìm `cà phê` hoặc `COFFEE-GLASS-01`, mở chi tiết sản phẩm và xem gợi ý cùng danh mục/bán chạy.
3. Thêm sản phẩm từ hai shop vào giỏ. Đăng nhập `customer@demo.local` / `Demo123!`, nhập địa chỉ, lấy báo giá rồi đặt COD; tra cứu đơn trong mục **Đơn mua**.
4. Đăng nhập `owner@demo.local` / `Demo123!`, chuyển workspace sang từng shop để xem đơn con, cập nhật tồn kho hoặc đăng sản phẩm; chủ shop có thể xác nhận đơn mới.
5. Gọi `GET http://localhost:3000/api/v1/auth/me` không cookie; API trả `401`. Gọi `GET /api/v1/products` trả danh sách sản phẩm công khai.
6. Chạy `npm test`, `npm run lint` và `npm run build`.
 Nếu chạy ứng dụng trên database khác, hãy chạy npm run db:migrate để áp dụng migration
## Kiểm tra Giai đoạn 3

1. Đăng nhập chủ shop, mở **Nhân viên** và cấp vai trò **Đóng gói** hoặc **Tư vấn và xử lý hoàn hàng** cho email đã có tài khoản, ví dụ `customer@demo.local`.
2. Tạo đơn COD. Chủ shop xác nhận đơn; nhân viên đóng gói chuyển đơn sang **PACKED**, nhập đơn vị vận chuyển và mã vận đơn để chuyển sang **SHIPPED**, sau đó xác nhận đã giao.
3. Mở đơn bằng tài khoản khách và gửi yêu cầu hoàn hàng. Chủ shop hoặc nhân viên tư vấn duyệt/từ chối; sau khi nhận hàng hoàn, xác nhận hoàn tất để cộng lại tồn kho.

## Kiểm tra Giai đoạn 4

1. Với `customer@demo.local`, nhập voucher `GIAMSAN10` hoặc `NHAXINH20` ở checkout; báo giá trả riêng giảm giá và tổng COD. Voucher chỉ được tính trong transaction đặt hàng khi còn lượt và ngân sách.
2. Với `owner@demo.local`, mở **Tài chính**, tạo voucher shop hoặc gửi yêu cầu mua gói. Với `admin@demo.local`, mở **Quản trị sàn**, xác nhận giao dịch đã nhận tiền để cấp hạn mức; xác nhận lặp lại không cấp thêm.
3. Với `kol@demo.local`, mở **KOL** và chia sẻ link mẫu `http://localhost:5173/affiliate/links/demo-kol-link`. Đơn hàng sản phẩm được giới thiệu tạo hoa hồng; hoa hồng chỉ khả dụng sau khi đơn đã giao và qua 14 ngày.
4. Dashboard shop/sàn lấy số liệu từ sổ cái. Hoàn tất yêu cầu trả hàng tạo bút toán đảo cho các khoản liên quan của đơn con.

## Chat buyer–seller và kết nối n8n

Chat được lưu trong MySQL: người mua chỉ xem cuộc trò chuyện của mình; chủ shop và nhân viên tư vấn chỉ xem hộp thư của shop mình. Từ trang chi tiết sản phẩm, chọn **Trò chuyện với người bán** để mở thread của đúng shop; sản phẩm và SKU đang chọn được ghim thành liên kết ở đầu cuộc trò chuyện để cả hai bên cùng mở. Khi hỏi n8n, backend gửi `productId`, `sku` và URL đầy đủ của sản phẩm cùng câu hỏi/shop. Chủ shop/tư vấn có thể mở **Tin nhắn** để trả lời.

Để bật nút **Hỏi trợ lý AI**:

1. Tạo workflow trong n8n với node **Webhook**, method `POST`, path `shop-assistant`, response mode **When Last Node Finishes** (hoặc dùng **Respond to Webhook**).
2. Bật **Header Auth** cho Webhook, đặt header `Authorization` với giá trị `Bearer <một-secret-ngẫu-nhiên>`. Dùng cùng giá trị ở `N8N_CHAT_WEBHOOK_SECRET`; giữ secret trong backend, không đặt trong web app hoặc đưa vào Git.
3. Nối Webhook tới node AI của bạn. Dữ liệu webhook nằm trong `body` và có dạng:

   ```json
   {
     "action": "buyer_question",
     "question": "Shop còn sản phẩm này không?",
     "shop": { "id": "shop-id", "name": "Tên cửa hàng" },
     "productId": "product-id",
     "sku": "PRODUCT-SKU",
     "product": {
       "id": "product-id",
       "name": "Tên sản phẩm",
       "sku": "PRODUCT-SKU",
       "url": "http://localhost:5173/products/product-id"
     }
   }
   ```

   Nếu cần dữ liệu catalog mới nhất, nối thêm **HTTP Request** tới API công khai `GET <API_BASE>/products?q=<từ-khóa>&categoryId=<id-danh-mục>` rồi chỉ cung cấp kết quả của shop tương ứng cho node AI. API chỉ trả sản phẩm đang bán của shop đã duyệt.
4. Trả kết quả từ workflow dưới dạng JSON có `reply` là chuỗi dài tối đa 2.000 ký tự, ví dụ:

   ```json
   { "reply": "Shop hiện còn hàng. Bạn muốn mình kiểm tra màu nào?" }
   ```

5. Đặt cấu hình trong `apps/api/.env`, rồi khởi động lại API:

   ```dotenv
   N8N_CHAT_WEBHOOK_URL="http://localhost:5678/webhook/shop-assistant"
   N8N_CHAT_WEBHOOK_SECRET="thay-bang-secret-ngau-nhien"
   ```

   Nếu API chạy trong Docker, thay `localhost` bằng hostname có thể truy cập từ container API (ví dụ `host.docker.internal` khi n8n chạy trên host). Production phải dùng HTTPS và webhook URL có thể truy cập được từ backend.
6. Đăng nhập người mua, mở trang sản phẩm, vào chat và chọn **Hỏi trợ lý AI**. Nếu chưa cấu hình, chat người mua–người bán vẫn hoạt động bình thường; nút AI sẽ ẩn.

Backend chuyển câu hỏi, tên/ID shop và ngữ cảnh sản phẩm (tên, `productId`, SKU, URL) sang n8n; không gửi email, tên tài khoản, địa chỉ, lịch sử chat hoặc thông tin đăng nhập. Nhắc người dùng không nhập dữ liệu cá nhân vào câu hỏi. Webhook timeout sau 15 giây; lỗi hoặc response sai định dạng hiển thị ngay trong chat.

## Sự kiện khuyến mãi

Quản trị viên mở **Quản lý sự kiện**, tạo chương trình với thời gian bắt đầu/kết thúc, chọn ít nhất một shop hoặc sản phẩm đang bán và gắn ít nhất một voucher hiện có còn hiệu lực trong một phần của khoảng thời gian sự kiện. Khách mở **Sự kiện**, chọn sản phẩm, thêm vào giỏ và nhập mã sự kiện tại checkout. Giá/giảm giá được xác nhận bởi đúng quy tắc và giới hạn voucher hiện có; sự kiện không thay đổi cách tính checkout.

Kiểm tra bằng tài khoản `admin@demo.local`: tạo một voucher có thời gian giao với sự kiện, tạo sự kiện đang diễn ra và chọn sản phẩm seed. Sau đó đăng nhập `customer@demo.local`, mở **Sự kiện**, thêm sản phẩm vào giỏ, nhập voucher ở checkout, lấy báo giá và kiểm tra phần giảm giá. Cần migration schema đã áp dụng; không cần thông tin cấu hình bên thứ ba.

## Tài khoản, địa chỉ và sản phẩm

- Khách mới có thể đăng ký tại **Đăng ký**, lưu nhiều địa chỉ và chọn địa chỉ đã lưu khi thanh toán. Mục **Đơn mua của tôi** tự tải lại trạng thái đơn định kỳ.
- Trang chủ khách hàng có tìm kiếm sản phẩm, tìm bằng ảnh, giỏ hàng, menu tài khoản và dải lọc danh mục; Chat AI mở từ nút nổi. API catalog lọc danh mục qua `categoryId`.
- **Cài đặt** gồm ảnh đại diện, mật khẩu, sổ địa chỉ và yêu cầu xóa tài khoản. Xóa tài khoản sẽ vô hiệu hóa và ẩn danh hồ sơ/địa chỉ giao nhận, xóa dữ liệu chat và đăng nhập mạng xã hội, giữ lịch sử đơn; không cho phép khi còn đơn đang xử lý hoặc quyền workspace nghiệp vụ. Phiên của tài khoản đã vô hiệu hóa bị từ chối ở API.
- Giỏ hàng được lưu trong `localStorage` theo ID tài khoản; khách chưa đăng nhập có giỏ riêng. Đăng xuất/đăng nhập lại cùng tài khoản trên cùng trình duyệt sẽ khôi phục giỏ; xóa dữ liệu trình duyệt hoặc đổi thiết bị sẽ không đồng bộ. Giá và tồn kho luôn được máy chủ kiểm tra lại tại bước báo giá/checkout.
- ADMIN có màn hình **Quản lý sản phẩm** trên toàn sàn: tìm tên/SKU, lọc cửa hàng/danh mục/trạng thái, phân trang, tạo cho cửa hàng được chọn, sửa theo biến thể được chọn và tải media. Xóa sản phẩm chưa có đơn; sản phẩm đã có giao dịch được ẩn để giữ lịch sử.
- Chủ shop có thể đăng/sửa/xóa sản phẩm, cập nhật SKU đầu tiên, giá, tồn kho, ảnh và video. Sản phẩm đã có đơn sẽ được ẩn thay vì xóa vật lý để giữ lịch sử mua hàng.
- Ảnh/video được lưu tại thư mục `UPLOAD_DIR` (mặc định `uploads` trong thư mục chạy API), giới hạn 8 tệp/sản phẩm, 20 MB/tệp; hỗ trợ JPEG, PNG, WebP, GIF, MP4 và WebM. Khi triển khai nhiều máy chủ, cần dùng thư mục dùng chung hoặc dịch vụ lưu trữ đối tượng.
- Sau khi cập nhật schema, chạy `npm run db:generate` và `npm run db:migrate`.

## Yêu cầu đăng ký bán hàng và KOL

- Khách hàng đã đăng nhập mở **Đăng ký bán hàng** hoặc **Đăng ký làm KOL** trên thanh điều hướng; hồ sơ và trạng thái được lưu riêng theo tài khoản tại `/api/v1/me/applications`.
- Trang **Yêu cầu của tôi** hiển thị lịch sử và lý do phản hồi. Hồ sơ cần bổ sung có thể gửi lại; yêu cầu đang chờ có thể rút. Tài khoản không thể gửi trùng yêu cầu cùng loại khi một hồ sơ đang chờ.
- ADMIN mở **Duyệt yêu cầu bán hàng và KOL** hoặc API `/api/v1/admin/applications`; các thao tác duyệt/từ chối/yêu cầu bổ sung được kiểm tra quyền ở backend. Từ chối và yêu cầu bổ sung bắt buộc có lý do.
- Chấp thuận hồ sơ bán hàng tạo cửa hàng đã duyệt cùng membership OWNER; chấp thuận KOL tạo/cập nhật hồ sơ affiliate đã duyệt. Mọi thay đổi và thông báo cho người gửi cùng nằm trong transaction; lặp quyết định chấp thuận không tạo thêm cửa hàng.
- Migration `20261210160000_workspace_applications` tạo bảng `workspace_applications` và mở rộng loại thông báo; áp dụng theo thứ tự bằng `npm run db:migrate`.

## Cấu hình

`apps/api/.env.example` là mẫu biến môi trường backend. `JWT_SECRET` cần được thay bằng chuỗi bí mật ngẫu nhiên riêng cho môi trường chạy. CORS mặc định chỉ cho `http://localhost:5173`. Google/Facebook OAuth, tìm ảnh và chatbot n8n là tích hợp tùy chọn; chỉ cấu hình khi muốn kiểm tra các tính năng tương ứng.

### Đăng nhập OAuth trên localhost

OAuth dùng callback phía backend; giữ đăng nhập email/mật khẩu hiện có. Đặt các giá trị dưới đây trong `apps/api/.env`, không đưa client secret vào frontend hoặc Git:

```dotenv
API_PUBLIC_URL="http://localhost:3000/api/v1"
WEB_ORIGIN="http://localhost:5173"
GOOGLE_CLIENT_ID=""
GOOGLE_CLIENT_SECRET=""
FACEBOOK_APP_ID=""
FACEBOOK_APP_SECRET=""
FACEBOOK_GRAPH_VERSION=""
```

- Google: tạo OAuth Client ID loại **Web application** trong Google Cloud Console, thêm redirect URI `http://localhost:3000/api/v1/auth/google/callback`, bật consent screen và thêm tài khoản kiểm thử nếu ứng dụng còn ở chế độ Testing.
- Facebook: tạo ứng dụng tại Meta for Developers, bật Facebook Login, khai báo redirect URI `http://localhost:3000/api/v1/auth/facebook/callback`, cấp quyền `email` và `public_profile`, rồi điền phiên bản Graph API đang được ứng dụng hỗ trợ vào `FACEBOOK_GRAPH_VERSION` (dạng `vXX.X`).
- Khởi động lại API, mở **Đăng nhập** và chọn Google hoặc Facebook. Cả hai provider cần chạy qua backend; production phải dùng HTTPS và callback URL chính xác đã đăng ký ở nhà cung cấp.
- Tài khoản OAuth chỉ được tạo khi provider trả email hợp lệ. Nếu email đã thuộc tài khoản mật khẩu, đăng nhập bằng mật khẩu hiện có; hệ thống không tự gộp tài khoản.
- Nút Google/Facebook có ở cả trang đăng nhập và đăng ký; lần đăng nhập OAuth đầu tiên sẽ tạo tài khoản nếu email chưa tồn tại.
- Kiểm tra trên giao diện: đăng nhập thành công phải trở về trang chủ và hiện tên người dùng/trạng thái đăng nhập; thử đăng xuất rồi đăng nhập lại. Từ chối quyền hoặc dùng email đã có phải trở về trang đăng nhập với thông báo. Cần cấu hình OAuth Client ID/secret của Google và App ID/secret cùng Graph API version của Facebook để thử thật.

### Tìm kiếm sản phẩm bằng ảnh (CLIP chạy cục bộ)

Tính năng dùng mô hình mã nguồn mở `sentence-transformers/clip-ViT-B-32`; vector ảnh và độ tương đồng được tính trên dịch vụ Python local, không gọi API AI trả phí. Dùng Python 3.13 cho môi trường này; Python mới hơn có thể chưa có bản tương thích của Pillow/Torch trong các giới hạn hiện tại. Lần chạy đầu cần Internet để tải model; các lần inference tiếp theo chạy trên máy. Bản MVP đối chiếu tối đa 100 sản phẩm đang bán mới nhất có ảnh.

1. Trong `apps/api/.env`, đặt `IMAGE_SEARCH_SERVICE_URL="http://127.0.0.1:8000"` và một khóa ngẫu nhiên vào `IMAGE_SEARCH_API_KEY`.
2. Mở terminal PowerShell riêng tại thư mục dự án, chạy dịch vụ Python:

   ```powershell
   Set-Location apps\image-search
   py -3.13 -m venv .venv
   .\.venv\Scripts\Activate.ps1
   python -m pip install -r requirements.txt
   $env:IMAGE_SEARCH_API_KEY = "khong-thay-do-may-lam-nen"
   $env:IMAGE_SEARCH_MEDIA_BASE_URL = "http://127.0.0.1:3000"
   python -m uvicorn main:app --host 127.0.0.1 --port 8000
   ```

3. Khởi động API/web như bình thường. Mở **Tìm bằng ảnh** trên thanh điều hướng, tải JPEG/PNG/WebP/GIF tối đa 5 MB lên và chọn **Tìm sản phẩm**. Kết quả chỉ chứa sản phẩm đang bán của shop đã duyệt; nhấn thẻ để mở chi tiết. Cần bạn tự tạo một khóa ngẫu nhiên và dùng cùng giá trị ở cả hai terminal; không cần credential nhà cung cấp trả phí.

## Chat realtime và thông báo đơn hàng

Socket.IO dùng cùng API, cookie đăng nhập hiện có và `WEB_ORIGIN`; frontend lấy host từ `VITE_API_URL`. Không cần cấu hình thêm dịch vụ bên thứ ba. Người mua chỉ nhận tin nhắn trong cuộc trò chuyện của mình; chỉ chủ shop/nhân viên tư vấn được tham gia room chat của shop.

1. Đăng nhập người mua trong một cửa sổ trình duyệt và chủ shop hoặc nhân viên tư vấn trong cửa sổ riêng. Hai bên mở **Tin nhắn** và gửi tin; tin mới phải xuất hiện tức thì, không cần tải lại trang. Mở trang sản phẩm, chọn **Trò chuyện với người bán** để kiểm tra đúng shop cùng đường dẫn sản phẩm/SKU được ghim ở đầu cuộc trò chuyện.
2. Từ tài khoản người mua, mở **Thông báo**. Với một đơn mới, chủ shop xác nhận đơn; nhân viên đóng gói có thể đóng gói, tạo vận đơn (đơn chuyển sang đang giao), sau đó xác nhận đã giao. Người mua sẽ nhận thông báo đã lưu cho các trạng thái **đã xác nhận**, **đã đóng gói**, **đang giao** và **đã giao**; trang tự cập nhật khi thông báo mới đến. Có thể chọn **Xem đơn hàng** hoặc đánh dấu đã đọc.
3. Nếu chạy web/API khác origin mặc định, đặt `WEB_ORIGIN` trong `apps/api/.env` đúng origin của web và `VITE_API_URL` đúng URL API rồi khởi động lại. Giữ cookie đăng nhập được bật; Socket.IO xác thực bằng cookie `shoppe_session`, không truyền JWT qua query string.

## Dashboard vai trò, cài đặt tài khoản và chat AI riêng

- Tài khoản quản trị sàn, nhân viên giao hàng, chủ cửa hàng và KOL đã duyệt có trang tổng quan theo vai trò, với các mục điều hướng ở cột dọc. Dashboard KOL/cửa hàng lấy doanh số và thu nhập từ dữ liệu giao dịch; phần lợi nhuận cửa hàng là số tạm tính trước giá vốn hàng hóa.
- Dashboard giao hàng chỉ hiển thị vận đơn được gán cho tài khoản nhân viên giao hàng. Nhân viên có thể xác nhận đã giao; tài khoản demo `courier@demo.local` được gán vai trò giao hàng khi chạy seed.
- **Chat với AI** là khu vực riêng, lịch sử và tin nhắn được lưu trong các bảng `ai_conversations`/`ai_messages`, tách khỏi chat người mua–người bán. Mọi tài khoản đăng nhập đều có điểm mở chat; trang chi tiết sản phẩm có thể mở AI với sản phẩm/SKU đã chọn.
- Webhook nhận `action: "assistant_chat"`, `conversationId`, `question`, `messages` (danh sách `{ role, content }`) và `product` (null hoặc ngữ cảnh sản phẩm đã được backend xác thực); trả JSON `{ "reply": "..." }`. Câu hỏi chung không cần shop/sản phẩm. Dùng chung `N8N_CHAT_WEBHOOK_URL` và `N8N_CHAT_WEBHOOK_SECRET` với tích hợp n8n hiện tại. Cấu hình trong `apps/api/.env`; nếu chưa có webhook, trang chat sẽ báo rõ và không gửi câu hỏi.
- API không tự gửi hồ sơ, email, địa chỉ hoặc dữ liệu đơn hàng tới n8n. Khi câu hỏi gắn với một sản phẩm, backend chỉ chuyển tên/mã sản phẩm, SKU hợp lệ, giá/tồn hiện tại và shop của sản phẩm đang bán.
- Trang **Cài đặt** hỗ trợ tải ảnh đại diện (JPEG/PNG/WebP/GIF, tối đa 5 MB), đổi mật khẩu và đăng xuất để chuyển sang tài khoản khác. Tài khoản OAuth-only có thể đặt mật khẩu mà không cần mật khẩu hiện tại.
- Sau khi cập nhật schema, áp dụng migration bằng `npm run db:migrate`, tạo Prisma Client bằng `npm run db:generate` và chạy `npm run db:seed` để cập nhật tài khoản demo giao hàng.

## Tiến độ

- [x] Giai đoạn 1 — nền tảng, catalog thật từ MySQL, đăng nhập và workspace demo.
- [x] Giai đoạn 2 cơ bản — chi tiết/gợi ý sản phẩm, giỏ nhiều shop, báo giá, checkout COD và đơn con theo shop.
- [x] Giai đoạn 3 — nhân viên, đóng gói, vận đơn thủ công và hoàn hàng.
- [x] Giai đoạn 4 — voucher, affiliate, sổ cái và dashboard tài chính.
- [x] Giai đoạn 5 — chat có link sản phẩm/SKU và gửi ngữ cảnh `productId`/`sku` cho AI, sự kiện khuyến mãi, OAuth Google/Facebook, tìm kiếm ảnh CLIP local, chat Socket.IO realtime và thông báo trạng thái đơn hàng.
- [x] Giai đoạn 6 — dashboard theo vai trò, chat AI riêng, cài đặt tài khoản và vận đơn nhân viên giao hàng.

- [ ] Giai đoạn 7 — hoàn thiện kịch bản nghiệm thu và triển khai.
