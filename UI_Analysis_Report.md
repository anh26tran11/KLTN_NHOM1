# Báo cáo Phân tích & Kết xuất Thiết kế Giao diện Hệ thống RestoHub (Group01)

## 1. Tổng quan Kết quả Bàn giao
- **Tệp tài liệu Word đầu ra**: `WORDS/Group01-ProjectUserInterfaceDesign.docx` (21.48 MB, bảo toàn 100% cấu trúc OOXML, style, mục lục, header/footer và trang bìa chuẩn đồ án Group01).
- **Thông tin chính thức đã đồng bộ** (từ `Group01_ProductBacklog_Final.docx`, `Group01_ProjectPlan_Final.docx`, `Group01_ProjectUserStory_Final.docx`):
  - **Tên đề tài**: *XÂY DỰNG HỆ THỐNG QUẢN LÝ NHÀ HÀNG RESTOHUB TÍCH HỢP TRỢ LÝ AI*
  - **Giảng viên hướng dẫn**: ThS. Trần Huệ Chi (`tranhuechi@dtu.edu.vn`)
  - **Thành viên Nhóm 01**: Trần Tiến Anh, Trần Công Hoàng, Lê Kim Vũ, Bùi Thành Phát, Lâm Gia Huy
  - **Mốc thời gian dự án**: Khởi tạo `28/09/2026` — Cập nhật `30/10/2026` — Hoàn thiện `15/12/2026`
- **Thư viện ảnh chụp thực tế (HD Screenshots)**: **46 tệp PNG** tại `UI_Screenshots/` gồm `00_Sitemap.png` (Sơ đồ điều hướng tổng thể) và **45 ảnh chụp thực tế** đã gắn nhãn số đỏ trực quan đối chiếu 1:1 với **171 thành phần điều khiển (UI Controls)** trên **31 mã màn hình & hộp thoại (`UI_01` – `UI_31`)**.

---

## 2. Danh mục 31 Màn hình (`UI_01` – `UI_31`) & Ma trận Truy vết PB/US

| Mã UI | Tên Màn hình / Hộp thoại | Tuyến đường (Route) | Ảnh | Control | Mã PB / US | Vai trò |
| :--- | :--- | :--- | :---: | :---: | :--- | :--- |
| `UI_01` | Trang chủ RestoHub (Desktop & Mobile) | `/` | 2 | 10 | `PB06, PB09, PB22` / `US06, US09, US22` | Guest, Customer |
| `UI_02` | Đăng nhập Hệ thống | `/login` | 1 | 6 | `PB01` / `US01` | Tất cả 5 vai trò |
| `UI_03` | Đăng ký Tài khoản Khách hàng | `/register` | 1 | 7 | `PB02` / `US02` | Guest |
| `UI_04` | Khôi phục Mật khẩu qua OTP (3 Bước) | `/forgot-password -> /verify-otp -> /reset-password` | 3 | 9 | `PB04` / `US04` | Guest / User |
| `UI_05` | Tra cứu Thực đơn & Tìm kiếm Món ăn | `/menu` | 1 | 6 | `PB06` / `US06` | Guest, Customer |
| `UI_06` | Chi tiết Món ăn & Đánh giá Thực khách | `/menu/:id` | 2 | 7 | `PB06, PB19` / `US06, US19` | Guest, Customer |
| `UI_07` | Quản lý Giỏ hàng | `/cart` | 1 | 5 | `PB23` / `US23` | Customer, Dine-in |
| `UI_08` | Đặt món Tại bàn & Áp dụng Voucher | `/checkout` | 1 | 6 | `PB15, PB12, PB17` / `US15, US12, US17` | Customer, Dine-in |
| `UI_09` | Đặt bàn Trực tuyến | `/booking` | 1 | 6 | `PB09` / `US09` | Guest, Customer |
| `UI_10` | Cổng Thanh toán VietQR SePay | `/payment/sepay/:referenceId` | 1 | 4 | `PB12, PB09` / `US12, US09` | Customer, Cashier |
| `UI_11` | Xác nhận Đặt bàn & Thanh toán Thành công | `/booking/success/:id` | 1 | 3 | `PB09, PB12` / `US09, US12` | Guest, Customer |
| `UI_12` | Trợ lý Ẩm thực AI & Chat Nhân viên Hỗ trợ | Floating Widget | 2 | 7 | `PB22` / `US22` | Guest, Customer |
| `UI_13` | Hồ sơ Cá nhân & Lịch sử Đặt bàn | `/profile` | 2 | 8 | `PB03, PB04, PB09` / `US03, US04, US09` | User đã đăng nhập |
| `UI_14` | Theo dõi Tiến độ Món đã gọi (Real-time) | `/my-orders` | 1 | 4 | `PB11` / `US11` | Customer, Dine-in |
| `UI_15` | Trung tâm Thông báo Khách hàng | `/notifications` | 1 | 3 | `PB21` / `US21` | Customer |
| `UI_16` | Menu Tài khoản & Xác nhận Đăng xuất | Global Header Modal | 1 | 4 | `PB24` / `US24` | User đã đăng nhập |
| `UI_17` | Thu ngân POS — Đơn tại Bàn & Phiếu In K80 | `/admin/orders` | 2 | 6 | `PB11, PB12, PB15` / `US11, US12, US15` | Cashier, Staff, Admin |
| `UI_18` | Điều phối Chế biến Bếp (KDS) | `/admin/kitchen` | 1 | 4 | `PB14` / `US14` | Kitchen, Admin |
| `UI_19` | Quản lý Đặt bàn & Chi tiết Tiền cọc | `/admin/bookings` | 2 | 6 | `PB10` / `US10` | Cashier, Staff, Admin |
| `UI_20` | Quản lý Hóa đơn & Đối soát Thu ngân | `/admin/bills` | 1 | 4 | `PB13, PB12` / `US13, US12` | Cashier, Admin |
| `UI_21` | Quản lý Danh mục Thực đơn Chính | `/admin/categories` | 2 | 5 | `PB07` / `US07` | Admin |
| `UI_22` | Quản lý Danh mục Phụ (Loại Sản phẩm) | `/admin/subcategories` | 1 | 3 | `PB07` / `US07` | Admin |
| `UI_23` | Quản lý Sản phẩm (Món ăn & Tồn kho) | `/admin/products` | 2 | 6 | `PB07` / `US07` | Admin |
| `UI_24` | Quản lý Sơ đồ Bàn ăn & Thông số Phục vụ | `/admin/tables` | 2 | 6 | `PB08` / `US08` | Admin |
| `UI_25` | Quản lý Mã giảm giá (Voucher) | `/admin/vouchers` | 2 | 7 | `PB17` / `US17` | Admin |
| `UI_26` | Quản lý & Kiểm duyệt Đánh giá Món ăn | `/admin/reviews` | 1 | 4 | `PB20` / `US20` | Admin |
| `UI_27` | Quản lý Tài khoản & Phân quyền | `/admin/users` | 1 | 4 | `PB05` / `US05` | Admin |
| `UI_28` | Quản lý Hồ sơ Nhân sự Nội bộ | `/admin/employees` | 2 | 6 | `PB16` / `US16` | Admin |
| `UI_29` | Trung tâm Quản lý Thông báo Vận hành | `/admin/notifications` | 1 | 3 | `PB21` / `US21` | Admin, Cashier |
| `UI_30` | Bàn làm việc Hỗ trợ Trực tuyến (Live Chat) | `/admin/support-chat` | 1 | 3 | `PB22` / `US22` | Admin, CSKH |
| `UI_31` | Báo cáo Thống kê Đa chiều (BI Dashboard) | `/admin/reports` | 2 | 9 | `PB18` / `US18` | Admin |
| **Tổng** | **31 Màn hình / Hộp thoại** | **Full End-to-End** | **45 (+1 Sitemap)** | **171** | **PB01–PB24 / US01–US24** | **5 Vai trò RBAC** |


---

## 3. Độ phủ Phân quyền 5 Vai trò (RBAC) & Tích hợp Thời gian thực
1. **Guest / Customer (Thực khách)**: Phủ trọn hành trình từ `UI_01` → `UI_16` (Desktop & Mobile responsive, Đăng nhập/Google OAuth, Đăng ký, Quên mật khẩu OTP 3 bước, Tìm kiếm thực đơn, Chi tiết & Đánh giá món, Giỏ hàng, Đặt món tại bàn kèm Voucher, Đặt bàn, Thanh toán VietQR SePay, Trợ lý AI & Chat nhân viên, Theo dõi tiến độ món, Hồ sơ & Thông báo).
2. **Staff (Nhân viên Phục vụ)**: Truy cập POS tại bàn (`UI_17`), quản lý danh sách đặt bàn (`UI_19`) và nhận thông báo bếp lên món.
3. **Kitchen (Đầu bếp)**: Vận hành màn hình chuyên biệt KDS (`UI_18`) đồng bộ trạng thái chế biến theo thời gian thực qua `Socket.IO` tới `UI_14` và `UI_17`.
4. **Cashier (Thu ngân)**: Quản lý POS tại bàn & xuất phiếu in nhiệt K80 (`UI_17`), đối soát đặt bàn/tiền cọc (`UI_19`), sổ hóa đơn (`UI_20`) và trung tâm thông báo (`UI_29`).
5. **Admin (Quản lý)**: Toàn quyền quản trị thực đơn 2 cấp (`UI_21`–`UI_23`), bàn ăn (`UI_24`), Voucher (`UI_25`), kiểm duyệt đánh giá (`UI_26`), người dùng & nhân sự (`UI_27`–`UI_28`), thông báo & CSKH (`UI_29`–`UI_30`) và BI Dashboard (`UI_31`).

---

## 4. Kiểm định Kỹ thuật & Đảm bảo Chất lượng
- **Kiểm định XML OOXML (`verify_uid_docx.cjs`)**:
  - `20/20` tệp XML và `.rels` trong gói `.docx` hợp lệ cú pháp (`parseErrors: 0`).
  - Tất cả `46/46` ảnh `media/ui_*.png` tồn tại và liên kết `r:embed` phân giải 100% (`missingEmbeds: []`).
  - Toàn bộ `48` thẻ `<wp:docPr id="..."/>` duy nhất (`dupDocPr: 0`), toàn bộ `46` ảnh nội dung `<wp:inline>` nằm gọn trong khổ lề A4 (`<= 5502910` EMU, `overflowExtents: 0`).
  - `93` tiêu đề UI (`31` mục `UI_01`–`UI_31` × `3` cấp heading chính/ảnh/đặc tả) khớp 1:1 với mục lục tự động và bảng tổng hợp.
  - Không còn sót bất kỳ thông tin mẫu cũ nào trong nội dung và header (`leftoverLegacyTerms: []`, `hasTrầnHuệChi: true`, `hasAI: true`, `headerHasAI: true`).
- **Kiểm định Hình ảnh Gắn nhãn (Callout Audit)**:
  - Các hộp thoại (`19b_Modal_BookingDetail.png`, `23b_Modal_Product.png`, `24b_Modal_Table.png`, `25b_Modal_Voucher.png`) đã được chụp lại và xác minh nhãn số đỏ nằm chính xác bên trong thẻ modal đang mở, khớp 1:1 với bảng đặc tả kỹ thuật 7 cột trong tài liệu Word.
