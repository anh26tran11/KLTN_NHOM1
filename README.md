<div align="center">

# RestoHub

### Hệ thống quản lý nhà hàng thông minh tích hợp đặt bàn, gọi món POS, màn hình bếp KDS, thanh toán SePay VietQR và Trợ lý AI

![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=111)
![Vite](https://img.shields.io/badge/Vite-7-646CFF?style=for-the-badge&logo=vite&logoColor=fff)
![Node.js](https://img.shields.io/badge/Node.js-Express%205-339933?style=for-the-badge&logo=node.js&logoColor=fff)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose%208-47A248?style=for-the-badge&logo=mongodb&logoColor=fff)
![Supabase](https://img.shields.io/badge/Supabase-pgvector-3ECF8E?style=for-the-badge&logo=supabase&logoColor=111)
![Tailwind](https://img.shields.io/badge/TailwindCSS-3-38BDF8?style=for-the-badge&logo=tailwindcss&logoColor=fff)
![Socket.io](https://img.shields.io/badge/Socket.io-4-010101?style=for-the-badge&logo=socket.io&logoColor=fff)
![Gemini](https://img.shields.io/badge/Gemini-AI-8E75FF?style=for-the-badge&logo=google&logoColor=fff)

</div>

---

## Tổng quan

**RestoHub** là nền tảng quản lý và vận hành nhà hàng phục vụ tại chỗ (**dine-in**) giúp kết nối **Khách vãng lai**, **Khách hàng (`USER`)**, **Phục vụ (`WAITER`)**, **Thu ngân (`CASHIER`)**, **Đầu bếp (`CHEF`)** và **Quản lý (`MANAGER`)** trong cùng một hệ thống. Dự án hỗ trợ trọn quy trình từ đặt bàn trực tuyến có đặt cọc, chia sẻ liên kết theo dõi đặt bàn công khai, gọi món tại bàn, điều phối bếp thời gian thực (KDS), thanh toán VietQR tự động qua SePay, đánh giá món ăn, báo cáo doanh thu đến Trợ lý AI tư vấn thực đơn và gợi ý mâm cơm/bàn tiệc theo ngân sách.

Hệ thống được xây dựng theo mô hình tách riêng:

- **Frontend (`client/`)**: React 19, Vite 7, JavaScript ES6+ & TypeScript, Tailwind CSS 3, Shadcn/Radix UI, Redux Toolkit, Socket.io Client.
- **Backend (`server/`)**: Node.js 20+, Express 5, MongoDB & Mongoose 8, Supabase `pgvector`, Socket.io 4, JWT & Google OAuth 2.0, Cloudinary, SePay VietQR, Google Gemini AI & Embedding, Nodemailer.

---

## Mục lục

- [Tính năng nổi bật](#tính-năng-nổi-bật)
- [Công nghệ sử dụng](#công-nghệ-sử-dụng)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục)
- [Yêu cầu môi trường](#yêu-cầu-môi-trường)
- [Cài đặt nhanh](#cài-đặt-nhanh)
- [Cấu hình môi trường](#cấu-hình-môi-trường)
- [Cấu hình Knowledge Base](#cấu-hình-knowledge-base)
- [Route chính](#route-chính)
- [API Backend](#api-backend)
- [Build production](#build-production)
- [Kiểm tra nhanh](#kiểm-tra-nhanh)
- [Ghi chú bảo mật](#ghi-chú-bảo-mật)
- [Đề tài](#đề-tài)

---

## Tính năng nổi bật

| Nhóm người dùng | Chức năng |
| --- | --- |
| **Khách vãng lai (Guest)** | Xem trang chủ & thực đơn song ngữ VI/EN, tìm kiếm/lọc món ăn, xem chi tiết món, đăng ký tài khoản, theo dõi đặt bàn công khai (`/track/:code`), tương tác Trợ lý AI |
| **Khách hàng (`USER`)** | Đặt bàn trực tuyến & đặt cọc SePay VietQR, chia sẻ link tracking công khai, quản lý giỏ hàng, gọi món tại bàn, theo dõi tiến độ món realtime, áp mã giảm giá, thanh toán, đánh giá món ăn, nhận thông báo & chat hỗ trợ |
| **Phục vụ (`WAITER`)** | Xem sơ đồ & cập nhật trạng thái bàn, quản lý danh sách đặt bàn, quản lý đơn gọi món tại bàn (POS), theo dõi tiến độ món từ bếp, xác nhận thanh toán & in hóa đơn K80 |
| **Thu ngân (`CASHIER`)** | Quản lý hóa đơn & lịch sử thanh toán, xác nhận thu tiền mặt / đối soát VietQR, in phiếu K80, xuất hóa đơn Excel, xử lý đơn tại bàn & đặt bàn |
| **Đầu bếp (`CHEF`)** | Màn hình điều phối bếp **KDS** realtime qua Socket.io, nhận âm báo món mới, lọc theo bàn/trạng thái, cập nhật tiến độ (`pending` → `cooking` → `done` → `served`) & cảnh báo món trễ |
| **Quản lý (`MANAGER`)** | Toàn quyền vận hành: quản lý thực đơn (danh mục, loại sản phẩm, món ăn, xóa mềm & nội dung song ngữ `i18n.en`), bàn ăn, nhân viên, khách hàng (khóa & thu hồi phiên tức thì), voucher, đánh giá, thông báo, hộp thư hỗ trợ trực tuyến, kho tri thức Chatbot (`KnowledgeDoc` có gợi ý từ khóa bằng AI & tự đồng bộ vector sang Supabase) và báo cáo doanh thu (Excel/PDF) |
| **AI Assistant** | Chatbot Hybrid RAG (kết hợp tìm từ khóa MongoDB/RAM cache + tìm hiểu ý nghĩa qua Supabase `pgvector` & Gemini Embedding, tự lùi về từ khóa nếu timeout/lỗi + truy vấn trực tiếp MongoDB cho `Product`, `Voucher`, bàn trống, đơn cá nhân), gợi ý mâm/bàn tiệc theo ngân sách & tối ưu Voucher, chuyển tiếp chat Quản lý |

Các điểm đáng chú ý:

- **Trợ lý AI gợi ý mâm cơm / bàn tiệc** theo số khách, ngân sách (hỗ trợ giới hạn cứng) và khẩu vị; Backend tính tổng tiền chính xác 100% và tự đề xuất mã Voucher có lợi nhất.
- **Product Cards** trong khung chat AI hiển thị ảnh, tên món, giá, liên kết xem chi tiết và nút điều hướng nhanh sang trang Đặt bàn (`/booking`).
- Hỗ trợ chuyển đổi ngôn ngữ **VI/EN** toàn hệ thống (từ khu vực khách hàng, xác thực, `/ai-chat`, `/track/:code` đến khu vực quản trị `/dashboard/*`) kết hợp dữ liệu động `i18n.en` từ MongoDB.
- Thanh toán chuyển khoản **VietQR tự động qua SePay** (tải cấu hình ngân hàng động từ Backend, đối soát Webhook idempotent + khóa `Idempotency-Key` chống tạo trùng đơn).
- **Theo dõi đặt bàn công khai (`/track/:code`)** không cần đăng nhập, mã `shareCode` 96-bit khó đoán, đồng bộ trạng thái bàn/món realtime và ẩn tuyệt đối thông tin cá nhân (PII).
- Đồng bộ thời gian thực qua **Socket.io** giữa POS tại bàn, màn hình bếp KDS, đặt bàn, thông báo và hỗ trợ trực tuyến; tự động đặt lại trạng thái bàn lúc `00:00` (UTC+7).
- Tích hợp **bộ lọc kiểm duyệt ngôn từ phản cảm** cho đánh giá món ăn, Chatbot AI và kho tri thức `KnowledgeDoc`.
- Upload ảnh món ăn & ảnh đại diện qua **Cloudinary** (giới hạn 5MB; JPEG, PNG, WebP, GIF).

---

## Công nghệ sử dụng

### Frontend

| Công nghệ | Vai trò |
| --- | --- |
| React 19 + TypeScript / JS ES6+ | Xây dựng giao diện SPA |
| Vite 7 | Dev server và build tool |
| Tailwind CSS 3 | Styling responsive đa thiết bị |
| Shadcn / Radix UI | Hệ thống UI component |
| Redux Toolkit & React Context | Quản lý trạng thái & song ngữ `i18n` (VI/EN) |
| React Router DOM v6 | Định tuyến và phân quyền giao diện |
| Socket.io Client | Đồng bộ realtime (POS, KDS, Chat, Thông báo) |
| Axios | Gọi REST API kèm tự động làm mới token |
| Recharts / Chart.js / TanStack Table | Biểu đồ báo cáo và bảng dữ liệu |
| Framer Motion | Hiệu ứng chuyển động |
| jsPDF & SheetJS (`xlsx`) | Xuất hóa đơn, báo cáo PDF & Excel |
| `@react-oauth/google` | Đăng nhập nhanh Google OAuth 2.0 |

### Backend

| Công nghệ | Vai trò |
| --- | --- |
| Node.js 20+ & Express 5 | Máy chủ REST API (ESM) |
| MongoDB & Mongoose 8 | Cơ sở dữ liệu chính (17 collection chuẩn hóa) |
| Socket.io 4 | Kênh WebSocket thời gian thực |
| JWT & `bcryptjs` | Xác thực Access/Refresh Token, mã hóa mật khẩu |
| `google-auth-library` | Xác thực Google OAuth 2.0 |
| `@google/generative-ai` & `@google/genai` | Trợ lý AI Gemini (chuỗi dự phòng + Fallback 429), tạo vector embedding (`gemini-embedding-001`, 768 chiều) và gợi ý từ khóa tri thức tự động |
| `@supabase/supabase-js` (`pgvector`) | Lưu trữ vector (HNSW index) và truy vấn ngữ nghĩa (`match_documents`) cho tìm kiếm Hybrid RAG |
| SePay & VietQR (`qrcode`) | Sinh mã QR thanh toán và đối soát Webhook tự động |
| Cloudinary & Multer | Tải lên và lưu trữ hình ảnh |
| Nodemailer | Gửi email xác thực tài khoản, OTP và xác nhận đặt bàn |
| Helmet & CORS | Bảo mật HTTP header và kiểm soát truy cập chéo |

---

## Cấu trúc thư mục

```text
RestoHub/
+-- client/
|   +-- public/
|   +-- src/
|   |   +-- assets/
|   |   +-- common/          # Định nghĩa endpoint API (SummaryApi)
|   |   +-- components/      # UI components, K80, AI Chat & các tab báo cáo
|   |   +-- context/         # LanguageContext (i18n VI/EN)
|   |   +-- contexts/        # React Contexts
|   |   +-- data/
|   |   +-- hooks/           # Custom hooks
|   |   +-- i18n/            # Từ điển song ngữ VI/EN toàn hệ thống
|   |   +-- layouts/         # Layout & guard phân quyền (Admin, Manager, TableOrders)
|   |   +-- lib/
|   |   +-- pages/           # Các trang giao diện (Home, Booking, KDS, Report, ...)
|   |   +-- provider/        # GlobalProvider
|   |   +-- route/           # Cấu hình React Router & ProtectedRoute
|   |   +-- store/           # Redux Toolkit slices
|   |   +-- utils/           # Axios, Socket.io client, routePermissions
|   |   +-- main.jsx
|   +-- package.json
+-- server/
|   +-- config/              # Kết nối MongoDB, Nodemailer, SePay/VietQR
|   +-- controllers/         # Xử lý nghiệp vụ các module
|   +-- middleware/          # Xác thực JWT, phân quyền RBAC, Multer, rate-limit
|   +-- models/              # 16 file Mongoose schemas (tổng 17 collection gồm BookingLock)
|   +-- route/               # 17 nhóm REST API routes
|   +-- services/            # Dịch vụ vector Hybrid RAG (Gemini Embedding + Supabase pgvector) & gợi ý từ khóa AI
|   +-- socket/              # appSocket & supportChat socket (Socket.io)
|   +-- utils/               # Token, OTP, email templates, menuPlanner, knowledgeCache (Hybrid RRF), contentModeration, i18n
|   +-- index.js
|   +-- package.json
+-- package.json
+-- README.md
```

---

## Yêu cầu môi trường

- **Node.js 20** trở lên (khuyến nghị LTS).
- **MongoDB Atlas** hoặc **MongoDB local** tại `mongodb://127.0.0.1:27017/RestoHub` (backend có cơ chế fallback về local nếu `MONGODB_URL` lỗi kết nối).
- Tài khoản **Cloudinary** (upload ảnh món ăn & avatar).
- Tài khoản **SePay** (đối soát thanh toán chuyển khoản VietQR).
- **Google Gemini API key** (Trợ lý AI, Gemini Embedding và gợi ý từ khóa tri thức).
- **Supabase project** có bật `pgvector` *(tùy chọn — dùng cho nhánh tìm kiếm ngữ nghĩa Hybrid RAG; nếu bỏ trống, chatbot tự động chạy theo tìm kiếm từ khóa trên MongoDB)*.
- **Google OAuth Client ID** (đăng nhập bằng Google).
- Tài khoản **SMTP / Gmail App Password** (gửi email xác thực, OTP và xác nhận đặt bàn).

---

## Cài đặt nhanh

### 1. Cài Backend

```bash
cd server
npm install
```

### 2. Cài Frontend

```bash
cd client
npm install
```

### 3. Chạy Backend

```bash
cd server
npm run dev
```

Backend mặc định chạy tại:

```text
http://localhost:8080
```

### 4. Chạy Frontend

```bash
cd client
npm run dev
```

Frontend mặc định chạy tại:

```text
http://localhost:5173
```

### Chạy nhanh đồng thời trên Windows (tùy chọn)

Tại thư mục gốc dự án:

```bash
npm run dev
```

Hoặc chạy trực tiếp `start-dev.bat` / `.\start-dev.ps1` (tự kiểm tra và cài `node_modules` nếu thiếu).

---

## Cấu hình môi trường

Tạo file `.env` trong `server/` và `client/`.

> Không commit `.env` thật hoặc `tai_khoan_va_mat_khau.txt` lên Git.

### Backend `.env` (`server/.env`)

```env
PORT=8080
FRONTEND_URL=http://localhost:5173

# Database
MONGODB_URL=mongodb+srv://<user>:<password>@<cluster>/RestoHub
# MONGODB_FALLBACK_URL=mongodb://127.0.0.1:27017/RestoHub

# JWT
SECRET_KEY_ACCESS_TOKEN=your_access_token_secret
SECRET_KEY_REFRESH_TOKEN=your_refresh_token_secret
# ACCESS_TOKEN_TTL=15m
# REFRESH_TOKEN_TTL=7d

# Google OAuth 2.0
GOOGLE_CLIENT_ID=your_google_client_id

# Email (mặc định dùng Gmail nếu bỏ trống SMTP_HOST)
EMAIL_USER=your_email@gmail.com
EMAIL_PASS=your_app_password
# SMTP_HOST=smtp.gmail.com
# SMTP_PORT=587
# SMTP_SECURE=false
# SMTP_FROM=RestoHub

# Cloudinary
CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
CLOUDINARY_API_KEY=your_cloudinary_api_key
CLOUDINARY_API_SECRET=your_cloudinary_api_secret
# CLOUDINARY_FOLDER=restohub

# Google Gemini AI
GEMINI_API_KEY=your_gemini_api_key

# Supabase pgvector (tùy chọn — dùng cho Hybrid RAG)
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_SECRET_KEY=your_supabase_secret_key
# (cũng hỗ trợ tên biến SUPABASE_SERVICE_ROLE_KEY)

# SePay & VietQR
SEPAY_BANK_NAME=your_bank_code_or_name
SEPAY_ACCOUNT_NUMBER=your_account_number
SEPAY_ACCOUNT_NAME=your_account_holder_name
SEPAY_API_KEY=your_sepay_webhook_api_key
```

### Frontend `.env` (`client/.env`)

```env
VITE_API_URL=http://localhost:8080
VITE_GOOGLE_CLIENT_ID=your_google_client_id
```

*(Thông tin tài khoản ngân hàng SePay/VietQR được Frontend tải động từ Backend qua `GET /api/order/payment-config`, không cấu hình cứng trên trình duyệt.)*

### Webhook SePay (khi kiểm thử local)

Để SePay gọi callback tự động xác nhận chuyển khoản VietQR ở môi trường local, expose cổng backend `8080` ra HTTPS (ví dụ bằng **ngrok**) và cấu hình Webhook URL trong bảng điều khiển SePay trỏ tới:

```text
POST https://<your-public-domain>/api/order/sepay-webhook
```

---

## Cấu hình Knowledge Base

Trợ lý AI RestoHub sử dụng kiến trúc **Hybrid RAG**:

- **MongoDB (`KnowledgeDoc`)** vẫn là nguồn dữ liệu gốc (Source of Truth), kèm bộ nhớ đệm RAM (`knowledgeCache.js`) tự động làm mới sau mỗi thay đổi.
- **Supabase (`pgvector`) + Gemini Embedding (`gemini-embedding-001`, 768 chiều)** bổ sung nhánh tìm kiếm theo ý nghĩa:
  - Khi Quản lý **thêm / sửa / bật-tắt / xóa / nạp mẫu** tại `/dashboard/knowledge`, backend tự động đồng bộ vector sang bảng `public.documents` trên Supabase (bài bị tắt hoặc xóa sẽ tự được gỡ vector; lỗi mạng/Supabase không làm gián đoạn thao tác MongoDB).
  - Khi khách nhắn tin, chatbot chạy **song song** tìm từ khóa + tìm ngữ nghĩa trên Supabase (giới hạn chờ `1,5 giây`) rồi gộp xếp hạng (ưu tiên bài khớp cả 2 nhánh, vẫn dùng độ ưu tiên `priority` khi đồng hạng). Nếu Supabase/Gemini quá tải hoặc chưa cấu hình, hệ thống tự động lùi về tìm kiếm từ khóa trên RAM cache.
- **Gợi ý từ khóa bằng AI:** Trong form thêm/sửa tri thức tại `/dashboard/knowledge`, Quản lý có thể bấm nút **"Gợi ý bằng AI"** (`POST /api/knowledge/generate-keywords`) để Gemini đọc tiêu đề + nội dung và đề xuất cụm từ khóa ngắn gọn sát nội dung (gộp thêm vào từ khóa đã nhập tay để duyệt lại trước khi lưu).

### 1. Khởi tạo bảng vector trên Supabase (chạy 1 lần trong SQL Editor)

```sql
create extension if not exists vector with schema extensions;

create table if not exists public.documents (
  id bigint generated always as identity primary key,
  content text not null,
  metadata jsonb default '{}'::jsonb,
  embedding extensions.vector(768) not null,
  created_at timestamptz default now()
);

create index if not exists documents_embedding_idx
  on public.documents
  using hnsw (embedding extensions.vector_cosine_ops);

create or replace function public.match_documents (
  query_embedding extensions.vector(768),
  match_threshold float default 0.5,
  match_count int default 5
)
returns table (
  id bigint,
  content text,
  metadata jsonb,
  similarity float
)
language sql stable
set search_path = public, extensions
as $$
  select
    d.id,
    d.content,
    d.metadata,
    1 - (d.embedding <=> query_embedding) as similarity
  from public.documents d
  where 1 - (d.embedding <=> query_embedding) > match_threshold
  order by d.embedding <=> query_embedding
  limit match_count;
$$;

grant usage on schema public, extensions to service_role;
grant select, insert, update, delete on table public.documents to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on function public.match_documents(extensions.vector, float, int) to service_role;
```

### 2. Nạp dữ liệu tri thức mẫu & đồng bộ vector

1. Đăng nhập bằng tài khoản có vai trò **`MANAGER`**.
2. Truy cập trang quản trị kho tri thức tại:

```text
/dashboard/knowledge
```

3. Nhấn nút **"Nạp tri thức mẫu"** (gọi `POST /api/knowledge/seed`), hoặc thêm/chỉnh sửa trực tiếp từng tài liệu (hỗ trợ phân loại `policy`, `faq`, `menu_guide`, `booking_guide`, `promotion`, `other`, độ ưu tiên `1–10`, gợi ý từ khóa bằng AI và bản dịch song ngữ `i18n.en`).
4. Nếu cần đồng bộ lại toàn bộ bài viết đang có từ MongoDB sang Supabase sau khi cấu hình mới, Quản lý có thể gọi `POST /api/knowledge/sync-vectors`.

Chỉ các bản ghi có `isActive = true` và `isDeleted = false` mới được Trợ lý AI truy xuất khi trả lời khách hàng.

---

## Route chính

### Public / Guest

| Route | Mô tả |
| --- | --- |
| `/` | Trang chủ & thực đơn nổi bật |
| `/products`, `/:category`, `/:category/:subCategory` | Duyệt thực đơn theo danh mục / loại sản phẩm |
| `/product/:product` | Chi tiết món ăn & đánh giá |
| `/search` | Tìm kiếm & lọc món ăn |
| `/track/:code` | Theo dõi trạng thái đặt bàn & món công khai (ẩn PII, không cần đăng nhập) |
| `/ai-chat` | Giao diện Trợ lý AI toàn màn hình (di động) |
| `/login`, `/register`, `/registration-success`, `/verify-email` | Đăng nhập, đăng ký & xác thực email |
| `/forgot-password`, `/verification-otp`, `/reset-password` | Khôi phục mật khẩu qua OTP email |

### Customer (`USER`)

| Route | Mô tả |
| --- | --- |
| `/booking` | Đặt bàn trực tuyến (Ca trưa `10:00–13:30`, Ca tối `17:00–21:30`; giờ mở cửa `08:00–22:00`) |
| `/booking/success` | Xác nhận đặt bàn & liên kết chia sẻ `/track/:code` |
| `/cart` | Giỏ hàng cá nhân |
| `/checkout` | Xác nhận đặt món tại bàn & áp Voucher |
| `/payment/sepay`, `/success`, `/cancel` | Thanh toán SePay VietQR & kết quả thanh toán |
| `/dashboard/my-orders` | Đơn món, tiến độ chế biến realtime & lịch sử đơn |
| `/dashboard/profile` | Hồ sơ cá nhân & lịch sử đặt bàn |
| `/dashboard/notifications` | Hộp thông báo cá nhân |

### Waiter & Cashier (`WAITER`, `CASHIER`)

| Route | Mô tả |
| --- | --- |
| `/dashboard/table-orders` | Quản lý đơn gọi món tại bàn (POS) *(mặc định sau đăng nhập của `WAITER`)* |
| `/dashboard/bill` | Quản lý hóa đơn, in K80 & xuất Excel *(mặc định sau đăng nhập của `CASHIER`)* |
| `/dashboard/booking` | Quản lý và xác nhận danh sách đặt bàn |
| `/dashboard/table` | Sơ đồ & cập nhật trạng thái bàn ăn (`WAITER` & `MANAGER`) |
| `/dashboard/notifications` | Thông báo nội bộ |

### Chef (`CHEF`)

| Route | Mô tả |
| --- | --- |
| `/dashboard/kitchen` | Màn hình bếp **KDS** realtime *(mặc định sau đăng nhập của `CHEF`)* |
| `/dashboard/notifications` | Thông báo nội bộ |

### Manager (`MANAGER`)

| Route | Mô tả |
| --- | --- |
| `/dashboard/report` | Báo cáo & thống kê doanh thu, đặt bàn, khách hàng *(mặc định sau đăng nhập)* |
| `/dashboard/category`, `/dashboard/sub-category`, `/dashboard/product` | Quản lý danh mục, loại sản phẩm & thực đơn (song ngữ `i18n.en`) |
| `/dashboard/table`, `/dashboard/booking`, `/dashboard/table-orders`, `/dashboard/bill`, `/dashboard/kitchen` | Giám sát toàn bộ vận hành bàn, đặt bàn, POS, hóa đơn & bếp |
| `/dashboard/voucher` | Quản lý mã giảm giá & phân tích hiệu quả |
| `/dashboard/employee-management` | Quản lý hồ sơ & vai trò nhân viên |
| `/dashboard/user-management` | Quản lý & khóa/mở khóa tài khoản khách hàng |
| `/dashboard/review-management` | Kiểm duyệt & phản hồi đánh giá món ăn |
| `/dashboard/notification-management` | Soạn & phát thông báo realtime theo vai trò |
| `/dashboard/support-chat` | Hộp thư hỗ trợ trực tuyến & chuyển đổi AI / Quản lý |
| `/dashboard/knowledge` | Quản lý kho tri thức Chatbot AI động (`KnowledgeDoc`) |

---

## API Backend

Backend mount **17 nhóm route** chính dưới prefix `/api` (xem tại `server/index.js`):

```text
/api/user
/api/category
/api/sub-category
/api/file
/api/product
/api/cart
/api/order
/api/voucher
/api/table
/api/booking
/api/employee
/api/table-order
/api/chat
/api/support
/api/notification
/api/review
/api/knowledge
```

---

## Build production

### Frontend

```bash
cd client
npm run build
```

Preview bản build:

```bash
cd client
npm run preview
```

### Backend

```bash
cd server
npm start
```

---

## Kiểm tra nhanh

Build và kiểm tra lint Frontend:

```bash
cd client
npm run build
npm run lint
```

Kiểm tra syntax và chạy test Backend (Hybrid RAG & gợi ý từ khóa):

```bash
cd server
node --check index.js
node --check controllers/chat.controller.js
node --test services/vector.service.test.js
# Chạy kèm kiểm tra trực tiếp Gemini + Supabase (PowerShell):
# $env:LIVE_TEST="1"; node --test services/vector.service.test.js
```

---

## Ghi chú bảo mật

- Không commit `.env`, API key, secret key hoặc `tai_khoan_va_mat_khau.txt` lên Git (đã khai báo trong `.gitignore`).
- Xác thực JWT kết hợp Refresh Token băm SHA-256 và `tokenVersion` thu hồi phiên tức thì khi khóa tài khoản hoặc đổi mật khẩu.
- Backend bật `helmet`, chặn khóa nguy hiểm trong JSON body (`$`, `__proto__`, `constructor`, `prototype`) và áp dụng rate limiting cho endpoint nhạy cảm cũng như sự kiện Socket.io.
- `SEPAY_API_KEY`, `CLOUDINARY_API_SECRET`, `GEMINI_API_KEY` và `SUPABASE_SECRET_KEY` chỉ được đặt ở Backend; đối soát thanh toán dùng khóa `Idempotency-Key` (`CheckoutIdempotency`) và nhật ký `PaymentWebhookLog` chống xử lý trùng.
- Liên kết theo dõi công khai `/track/:code` dùng mã `shareCode` 96-bit khó đoán, có rate-limit chống dò mã và loại bỏ hoàn toàn thông tin định danh cá nhân (PII).
- Google Gemini free tier có giới hạn hạn mức (HTTP 429); khi hết quota, Trợ lý AI tự động chuyển sang chuỗi mô hình dự phòng và chế độ Fallback dựa trên dữ liệu thực tế từ MongoDB.

---

## Đề tài

```text
Xây dựng Hệ thống Quản lý Nhà hàng RestoHub Tích hợp Trợ lý AI
```

<div align="center">

**RestoHub** - Smart dine-in restaurant management, booking, POS, KDS and AI assistant platform.

</div>
