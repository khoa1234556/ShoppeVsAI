# Kiến trúc và mô hình dữ liệu

## Giả định và phạm vi hiện tại

- Đây là modular monolith: một ứng dụng NestJS, chia module nghiệp vụ; React chỉ gọi REST API.
- Phiên local dùng JWT trong cookie `HttpOnly`, hết hạn sau 12 giờ. OAuth, xác minh email và quy trình phục hồi mật khẩu chưa bật.
- API được giới hạn request theo IP trong bộ nhớ của tiến trình; đăng nhập tối đa 5 lần/phút. Triển khai nhiều instance cần thay bằng store dùng chung.
- Dữ liệu demo chỉ để phát triển local. Không dùng mật khẩu, JWT secret hoặc cấu hình Docker mặc định khi triển khai thật.
- Catalog, chi tiết/gợi ý sản phẩm và đặt hàng COD chạy trên dữ liệu MySQL. Mức giao hàng hiện là demo cố định 30.000₫ cho mỗi shop; chưa có hãng vận chuyển hoặc thanh toán trực tuyến.

## Sơ đồ kiến trúc

```mermaid
flowchart LR
  Browser[React + TypeScript<br/>Vite / Router / Query] -->|HTTP JSON + HttpOnly cookie| API[NestJS modular monolith<br/>/api/v1]
  API --> Auth[Auth module]
  API --> Catalog[Catalog module]
  API --> Checkout[Checkout / Orders]
  API --> Shops[Shop management]
  API --> Prisma[Prisma ORM]
  Prisma --> DB[(MySQL 8<br/>InnoDB / utf8mb4)]
  Seed[Prisma seed] --> Prisma
```

## ERD lõi

```mermaid
erDiagram
  USERS ||--o{ SHOP_MEMBERSHIPS : joins
  SHOPS ||--o{ SHOP_MEMBERSHIPS : grants
  SHOPS ||--o{ PRODUCTS : owns
  CATEGORIES ||--o{ PRODUCTS : classifies
  CATEGORIES o|--o{ CATEGORIES : parent_of
  PRODUCTS ||--|{ PRODUCT_VARIANTS : has
  USERS ||--o{ ORDERS : places
  ORDERS ||--|{ SHOP_ORDERS : splits_into
  SHOPS ||--o{ SHOP_ORDERS : fulfills
  SHOP_ORDERS ||--|{ ORDER_ITEMS : contains
  SHOP_ORDERS ||--o| SHIPMENTS : tracks
  SHOP_ORDERS ||--o| SHOP_RETURN_REQUESTS : return
  PRODUCTS ||--o{ ORDER_ITEMS : snapshot_of
  PRODUCT_VARIANTS ||--o{ ORDER_ITEMS : variant_snapshot
  USERS {
    varchar id PK
    varchar email UK
    varchar passwordHash
    varchar fullName
    boolean isActive
  }
  SHOPS {
    varchar id PK
    varchar slug UK
    enum status
  }
  SHOP_MEMBERSHIPS {
    varchar id PK
    varchar userId FK
    varchar shopId FK
    enum role
  }
  CATEGORIES {
    varchar id PK
    varchar parentId FK
    varchar slug UK
  }
  PRODUCTS {
    varchar id PK
    varchar shopId FK
    varchar categoryId FK
    varchar slug
    enum status
  }
  PRODUCT_VARIANTS {
    varchar id PK
    varchar productId FK
    varchar sku UK
    int priceVnd
    int stockQuantity
  }
  ORDERS {
    varchar id PK
    varchar userId FK
    varchar idempotencyKey
    enum status
    enum paymentMethod
    int totalVnd
  }
  SHOP_ORDERS {
    varchar id PK
    varchar orderId FK
    varchar shopId FK
    enum status
    int shippingFeeVnd
  }
  SHIPMENTS {
    varchar id PK
    varchar shopOrderId FK_UK
    varchar carrier
    varchar trackingNumber
    enum status
  }
  SHOP_RETURN_REQUESTS {
    varchar id PK
    varchar shopOrderId FK_UK
    varchar reason
    enum status
    varchar resolutionNote
  }
  ORDER_ITEMS {
    varchar id PK
    varchar shopOrderId FK
    varchar productId FK
    varchar variantId FK
    varchar sku
    int unitPriceVnd
    int quantity
  }
```

`ShopMembership` là quan hệ nhiều-nhiều giữa người dùng và cửa hàng; cặp `(userId, shopId)` duy nhất ngăn cấp lặp membership. `Product` thuộc đúng một cửa hàng, SKU là duy nhất toàn hệ thống. Index trạng thái/cửa hàng phục vụ lọc sản phẩm công khai; index `(shopId, role)` và `parentId` phục vụ phân quyền, cây danh mục. Khóa ngoại xóa cascade chỉ dùng membership/biến thể; sản phẩm không cho xóa cửa hàng đang được tham chiếu.

## Luồng đơn hàng hiện tại và mục tiêu

Khách tìm sản phẩm → xem chi tiết và gợi ý → thêm SKU vào giỏ → backend báo giá, kiểm tra tồn kho/giá và phí giao demo → đặt COD (idempotency key) → giảm tồn kho trong transaction → tạo đơn tổng và đơn con theo shop → chủ shop xác nhận → nhân viên đóng gói → nhập vận đơn thủ công → cập nhật đã giao → khách gửi yêu cầu hoàn → shop duyệt/từ chối → khi xác nhận nhận hàng hoàn, tồn kho được cộng lại trong transaction. Chưa kết nối hãng vận chuyển hoặc xử lý hoàn tiền.

## API đang có

| Method | Path | Quyền/phạm vi | Kết quả |
|---|---|---|---|
| POST | `/api/v1/auth/login` | Công khai, email/mật khẩu | Cookie phiên `HttpOnly` và profile |
| POST | `/api/v1/auth/logout` | Công khai | Xóa cookie phiên |
| GET | `/api/v1/auth/me` | Đã đăng nhập | Profile và workspace được cấp |
| POST | `/api/v1/auth/workspace` | Đã đăng nhập; chỉ membership của chính user | Đổi workspace hoặc 401 |
| GET | `/api/v1/products?q=...` | Công khai | Tối đa 50 sản phẩm đang bán ở shop đã duyệt |
| GET | `/api/v1/products/:productId` | Công khai | Chi tiết cùng tối đa 8 gợi ý cùng danh mục/bán chạy |
| GET | `/api/v1/products/categories` | Công khai | Danh mục sản phẩm |
| POST | `/api/v1/checkout/quote` | Công khai | Báo giá COD, tồn kho và phí giao demo theo shop |
| POST | `/api/v1/checkout/orders` | Đã đăng nhập | Đặt COD, key `Idempotency-Key`, giảm tồn kho nguyên tử |
| GET | `/api/v1/me/orders/:orderId` | Chủ đơn | Chi tiết đơn tổng và các đơn con |
| POST | `/api/v1/shops/:shopId/products` | Chủ shop | Tạo sản phẩm và biến thể đầu tiên |
| GET | `/api/v1/shops/:shopId/orders` | Thành viên shop | Danh sách đơn con thuộc shop |
| POST | `/api/v1/shops/:shopId/orders/:shopOrderId/confirm` | Chủ shop | Xác nhận đơn mới |
| GET | `/api/v1/shops/:shopId/products` | Chủ shop | Sản phẩm và tồn kho hiện tại |
| PATCH | `/api/v1/shops/:shopId/variants/:variantId/stock` | Chủ shop; biến thể thuộc shop | Cập nhật số lượng tồn kho |
| GET/POST/DELETE | `/api/v1/shops/:shopId/staff` | Chủ shop | Xem, cấp hoặc thu hồi quyền cho tài khoản hiện có |
| POST | `/api/v1/shops/:shopId/orders/:shopOrderId/pack` | Chủ shop hoặc nhân viên đóng gói | Chuyển đơn đã xác nhận sang đã đóng gói |
| POST | `/api/v1/shops/:shopId/orders/:shopOrderId/shipment` | Chủ shop hoặc nhân viên đóng gói | Tạo vận đơn thủ công |
| POST | `/api/v1/shops/:shopId/orders/:shopOrderId/deliver` | Chủ shop hoặc nhân viên đóng gói | Cập nhật đơn và vận đơn thành đã giao |
| POST | `/api/v1/me/orders/:orderId/shop-orders/:shopOrderId/returns` | Chủ đơn; đơn đã giao | Tạo yêu cầu hoàn hàng |
| POST | `/api/v1/shops/:shopId/orders/:shopOrderId/returns/:returnRequestId/{approve,reject,complete}` | Chủ shop hoặc nhân viên tư vấn | Xử lý yêu cầu; hoàn tất sẽ cộng lại tồn kho |

Swagger: `http://localhost:3000/api/docs`.
