# 🍄 Mushie Mushie Cosmetic – Hệ thống Quản lý Kho & Bán hàng mỹ phẩm

Web app quản lý kho cho cửa hàng **Mushie Mushie Cosmetic** – phân phối mỹ phẩm hãng Flower Knows (son, phấn mắt, má hồng, highlight). Logo cửa hàng: `frontend/public/logo.svg` (biểu tượng cây nấm) và `logo-full.svg` (biểu tượng + chữ, dùng cho slide/in ấn). Ứng dụng gồm các phần:

- **Quản lý theo từng màu (SKU)** và **theo lô hàng có hạn sử dụng**, xuất kho theo **FEFO**.
- **Khách vãng lai mua online KHÔNG cần đăng nhập**: số lượng mua được khớp với kho thật; phí ship tính theo tỉnh nhận & khối lượng (kho Hà Nội); có VAT; **thanh toán ZaloPay (sandbox)**; **email** xác nhận gửi về email khách điền.
- Đơn đã thanh toán do **nhân viên duyệt**; admin theo dõi nhân viên nào duyệt đơn nào.
- **Đặt trước** màu đang hết; hàng về thì hệ thống tự **email** cho khách kèm link đặt mua.
- **Thống kê** doanh thu – lợi nhuận – vốn, phân tích **theo tông màu và bộ sưu tập**.
- **Thuật toán đề xuất nhập hàng** dựa trên lịch sử bán.

| Thành phần | Công nghệ |
|---|---|
| Frontend | ReactJS 18 (Vite), React Router, Axios, Recharts |
| Backend | Node.js, Express 5, JWT, bcryptjs, nodemailer, API ZaloPay v2 |
| Database | MySQL 8 hoặc MariaDB (XAMPP), thư viện `mysql2` |

---

## 1. Cài đặt & chạy

**Yêu cầu:** Node.js ≥ 18 và MySQL ≥ 5.7 (dùng được XAMPP, MySQL Workbench hoặc MySQL Server).

### Bước 1: Backend + Database
```bash
cd backend
npm install
cp .env.example .env        # Windows: copy .env.example .env
# Mở .env, sửa DB_USER / DB_PASSWORD cho đúng MySQL của bạn
# (tùy chọn) cấu hình SMTP_*, ZALOPAY_*, PAYMENT_METHODS, VAT_RATE – xem chú thích trong .env.example
npm run seed                # Tạo CSDL inventory_db + bảng + dữ liệu mẫu 120 ngày (XÓA dữ liệu cũ)
npm run images              # (tùy chọn, cần Internet) tải lại ảnh sản phẩm từ web Flower Knows – ảnh đã có sẵn trong frontend/public/images/products
npm run dev                 # API chạy ở http://localhost:5000
```

### Bước 2: Frontend (mở terminal khác)
```bash
cd frontend
npm install
npm run dev                 # Mở http://localhost:5173
```
- Khách: mở `http://localhost:5173/shop` (không cần đăng nhập).
- Nhân viên: `http://localhost:5173/login`.

### Tài khoản mẫu
| Vai trò | Tài khoản | Được làm gì |
|---|---|---|
| Quản trị viên | `admin / admin123` | Xem mọi báo cáo, **xem nhân viên nào duyệt đơn nào**, bán tại quầy, nhập hàng. **Không duyệt đơn online** |
| Nhân viên | `staff`, `staff2`, `staff3` / `staff123` | **Duyệt / từ chối đơn online**, bán tại quầy, nhập hàng, quản lý lô và đặt trước |
| Khách mua hàng | *không có tài khoản* | Mua tại `/shop`, thanh toán, tra cứu đơn bằng **mã đơn + email** |

---

## 2. Chức năng

### Khu vực nội bộ (admin + nhân viên)
| Trang | Chức năng |
|---|---|
| **Tổng quan** | KPI 30 ngày; khung **Việc cần xử lý** (đơn đã thanh toán chờ duyệt, đơn cần hoàn tiền thủ công, khách đặt trước cần gọi, lô hết hạn hoặc sắp hết hạn); biểu đồ doanh thu; danh sách hàng cần nhập gấp |
| **Đơn hàng & bán** | Tab: chờ duyệt (đã thanh toán) / chờ khách thanh toán / đã duyệt / từ chối / hủy. **Bán tại quầy**: tiền mặt, có VAT, trừ kho ngay. **Đơn online**: xem email, tỉnh, VAT, phí ship, trạng thái thanh toán, email đã gửi; **Duyệt** (chỉ khi đã thanh toán – lúc này mới trừ kho) hoặc **Từ chối** kèm lý do (tự hoàn tiền + email khách). Hủy đơn đã duyệt thì hàng được hoàn về đúng lô |
| **Đặt trước** | Danh sách phiếu đặt trước, nhu cầu đang chờ hàng. Nhân viên nhập hộ phiếu cho khách gọi điện (có email thì tự email), đánh dấu "đã gọi báo khách" với khách chỉ có SĐT |
| **Sản phẩm** | Mỗi màu là một SKU: bộ sưu tập, mã màu, tên màu, tông màu, ô màu, **khối lượng (gram, để tính ship)**; số đang giữ cho đơn online; lọc theo bộ sưu tập và tông màu |
| **Nhập hàng** | Phiếu nhập nhiều dòng; **mỗi dòng là một lô** có số lô và **hạn sử dụng (bắt buộc)**; giá vốn bình quân gia quyền; **tự báo cho khách đặt trước khi hàng về** |
| **Lô hàng & hạn dùng** | Danh sách lô theo thứ tự FEFO; cảnh báo lô hết hạn, còn ≤ 30 ngày, còn ≤ 90 ngày; **hủy hàng** hết hạn/hỏng, ghi nhận tổn thất |
| **Báo cáo** | Doanh thu – vốn – lợi nhuận theo khoảng thời gian; **phân tích theo tông màu và bộ sưu tập** (bán chạy nhất, tồn nhiều nhất, số ngày tồn, lượng đặt trước); top sản phẩm; xuất CSV |
| **Đề xuất nhập hàng** | Thuật toán ROP + Safety Stock + ABC, có cộng thêm lượng khách đặt trước → tạo phiếu nhập tự động |
| **Email đã gửi khách** | Nhật ký mọi email (xác nhận thanh toán, duyệt, hủy, đặt trước, hàng về) kèm link xem nội dung |
| **Nhân viên duyệt đơn** *(chỉ admin)* | Mỗi nhân viên: số đơn duyệt/từ chối, giá trị, **thời gian xử lý trung bình**, doanh số tại quầy; lịch sử từng đơn: ai duyệt, lúc nào, sau bao lâu |

### Khu vực khách hàng (công khai – không cần đăng nhập)
| Trang | Chức năng |
|---|---|
| **Cửa hàng** `/shop` | Sản phẩm theo bộ sưu tập, ô màu, lọc loại/bộ sưu tập/tông màu; hiển thị **số có thể mua** lấy từ kho; nút thêm giỏ bị khóa khi đã đủ số có thể mua; màu đang hết → **Đặt trước** bằng email |
| **Thanh toán** `/checkout` | Sửa số lượng; điền họ tên, SĐT, **email**, **tỉnh/thành (34 tỉnh)**, địa chỉ; báo giá trực tiếp: tạm tính, **VAT**, **khối lượng, tuyến & phí ship**, tổng; chọn ZaloPay / giả lập |
| **Kết quả thanh toán** `/payment/result` | Server hỏi lại ZaloPay để xác nhận; hiện đơn + email đã gửi |
| **Tra cứu đơn** `/track` | Nhập mã đơn + email để xem trạng thái, tiếp tục thanh toán nếu còn hạn giữ hàng |
| `/payment/mock` | Cổng thanh toán **giả lập** để demo khi không có mạng |

---

## 3. Các luồng nghiệp vụ chính

### 3.1. Khách vãng lai mua hàng → thanh toán → nhân viên duyệt
```
Khách đặt hàng ──> [Chờ thanh toán] (GIỮ HÀNG 15 phút, chưa trừ kho)
                        ├─(thanh toán ZaloPay OK)──> [Đã thanh toán – chờ duyệt] ✉ email xác nhận
                        │        ├─(staff Duyệt)──> [Đã duyệt] ✉  ← lúc này mới trừ kho (FEFO), chốt giá vốn, tính doanh thu
                        │        │                     └─(Hủy đơn)──> [Đã hủy] + hoàn kho đúng lô + hoàn tiền ✉
                        │        └─(staff Từ chối + lý do)──> [Từ chối] + hoàn tiền ✉ (kho không đổi)
                        └─(khách hủy / quá 15 phút)──> [Đã hủy] – nhả hàng đang giữ
```
- **Số có thể mua** = tồn của các lô còn hạn − hàng đang giữ cho đơn online chưa duyệt − hàng giữ cho khách đặt trước đã được báo "hàng về" (SQL `AVAILABLE_SQL` trong `services/inventory.js`). Cửa hàng, giỏ hàng, báo giá, đặt hàng và cả **bán tại quầy** đều dùng số này, nên hai khách không thể mua cùng một món cuối cùng.
- Khi khách bấm đặt hàng, server **khóa dòng sản phẩm** (`SELECT ... FOR UPDATE`), kiểm tra lại số có thể mua, **tự tính lại toàn bộ tiền** (không tin giá trình duyệt gửi), rồi tạo đơn. Sau đó mới gọi cổng thanh toán (ngoài transaction).
- Mỗi phút server quét đơn quá hạn giữ hàng: với ZaloPay thì **hỏi lại ZaloPay** trước khi hủy (khách có thể đã trả tiền rồi đóng trình duyệt).
- **Vì sao chỉ trừ kho khi duyệt:** đơn chưa duyệt có thể bị từ chối/hủy; trong lúc chờ, hàng đã được giữ nên không ai mua mất. Lúc duyệt, hệ thống khóa dòng bằng `SELECT ... FOR UPDATE` rồi kiểm tra tồn kho lại lần nữa, nên hai nhân viên duyệt cùng lúc cũng không thể bán vượt số hàng có.
- **Phân quyền:** API `POST /api/orders/:id/approve` và `/reject` chỉ cho vai trò `staff`; admin gọi sẽ nhận lỗi 403. Mỗi đơn lưu `approved_by` và `approved_at`, nên admin thống kê được từng nhân viên.
- Đơn online mua theo **giá niêm yết**: server bỏ qua giá do trình duyệt gửi lên.

### 3.1b. Tiền hàng, VAT và phí vận chuyển
- **Giá bán niêm yết là giá CHƯA VAT.** `VAT = tạm tính × thuế suất`: **8%** đến hết 31/12/2026 (giảm 2% theo Nghị quyết 204/2025/QH15), từ 2027 là 10%; có thể ghi đè bằng `VAT_RATE` trong `.env`.
- **Khối lượng tính cước** = Σ(khối lượng sản phẩm × SL) + 100 g bao bì.
- **Tuyến giao** tính từ kho Hà Nội (`services/shipping.js`), giá tham khảo bảng cước J&T Express (đã gồm VAT):

| Tuyến | Áp dụng | ≤ 1 kg | ≤ 1,5 kg | ≤ 2 kg | mỗi 0,5 kg tiếp |
|---|---|---|---|---|---|
| Nội tỉnh | Hà Nội | 20.000 | 24.700 | 28.700 | 2.500 |
| Nội miền | Các tỉnh miền Bắc | 20.700 | 27.500 | 32.500 | 4.000 |
| Cận miền | Các tỉnh miền Trung | 22.500 | 31.200 | 37.200 | 5.000 |
| Đặc biệt | TP. Hồ Chí Minh | 25.200 | 35.800 | 42.800 | 6.000 |
| Liên miền | Các tỉnh miền Nam còn lại | 28.800 | 40.900* | 48.900* | 7.000* |

  \* ước tính (không có số công bố). TP.HCM rẻ hơn các tỉnh miền Nam khác vì tuyến trục Hà Nội ↔ TP.HCM có nhiều chuyến.
- **Tổng khách trả** (`grand_total`) = tạm tính + VAT + phí ship. **Doanh thu trong báo cáo** vẫn là tiền hàng chưa VAT (`total_amount`), vì VAT là tiền nộp Nhà nước và phí ship là tiền trả hãng vận chuyển.

### 3.1c. Thanh toán ZaloPay (sandbox) & email
- Dùng **ZaloPay API v2 môi trường sandbox** (tiền ảo) với bộ khóa test công khai `app_id 2554` trong tài liệu ZaloPay. Chọn ZaloPay thay vì PayPal vì PayPal sandbox cần tạo tài khoản developer và **không hỗ trợ VNĐ**.
- Luồng: server ký HMAC-SHA256 (key1) gọi `/v2/create` → chuyển khách sang `order_url` → ZaloPay chuyển về `/payment/result?apptransid=...` → server gọi `/v2/query` **hỏi lại trạng thái thật** (không tin tham số trên URL). Callback server-to-server (key2) cũng được hỗ trợ nếu backend có địa chỉ public (`ZALOPAY_CALLBACK_URL`).
- Thẻ test: Visa `4111 1111 1111 1111` – NGUYEN VAN A – 01/25 – CVV 123; ATM `9704 5400 0000 0062` – NGUYEN VAN A – 10/18; OTP `111111`.
- Hoàn tiền: gọi `/v2/refund`; nếu cổng lỗi, đơn chuyển "Chờ hoàn tiền" để nhân viên xử lý thủ công.
- **Email** (`services/mailer.js`, nodemailer): gửi khi đã thanh toán, được duyệt, bị từ chối/hủy, nhận đặt trước, hàng đặt trước về. Chưa cấu hình `SMTP_HOST` → gửi vào hộp thư test **Ethereal** (có link xem nội dung, khách không nhận thật). Gmail: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_PASS` = mật khẩu ứng dụng.

### 3.2. Lô hàng, hạn sử dụng & FEFO
- Mỗi dòng phiếu nhập tạo một bản ghi `batches` gồm số lô, hạn dùng và số lượng còn (`remaining`).
- `products.stock` luôn bằng tổng `remaining` của các lô (được cập nhật trong cùng transaction).
- **FEFO (First Expired, First Out):** khi xuất kho, hệ thống lấy lô có hạn dùng **gần nhất** trước. Bảng `order_item_batches` ghi lại mỗi dòng hóa đơn đã lấy từ lô nào, bao nhiêu, để truy xuất nguồn gốc và hoàn kho đúng lô khi hủy đơn.
- **Hàng hết hạn không được bán:** "còn bán được" chỉ tính các lô có `expiry_date >= hôm nay`. Lô hết hạn phải được **hủy** ở trang Lô hàng; giá trị hủy (SL × giá nhập của lô) tính là tổn thất.

### 3.3. Đặt trước (pre-order)
```
[Đang chờ hàng] ──(nhập hàng về)──> [Hàng đã về] + ✉ email (giữ hàng riêng) ──(khách bấm link, thanh toán)──> [Đã thành đơn]
        └──────────────(hủy)──────────────┴──> [Đã hủy]
```
- Chỉ đặt trước được khi lượng hàng còn hạn **không đủ**; còn đủ thì khách đặt hàng bình thường.
- Khi nhập hàng, hệ thống duyệt các phiếu đang chờ **theo thứ tự ai đặt trước**, và chỉ báo cho số phiếu mà lượng hàng về đủ đáp ứng (đã trừ phần báo cho các phiếu trước đó nhưng khách chưa xác nhận). Phiếu "đã về" bị hủy thì phần hàng đó được báo tiếp cho người xếp sau.
- Khách có email nhận **email kèm link** `/shop?preorder=MÃ`: giỏ hàng được điền sẵn và khách được mua phần hàng đang giữ riêng. Khách chỉ để lại SĐT thì nhân viên gọi báo, rồi bấm "Đánh dấu đã gọi".

### 3.4. Phân tích theo tông màu & bộ sưu tập
Với mỗi tông màu (hoặc bộ sưu tập) trong khoảng thời gian chọn:
- **Đã bán, doanh thu, lợi nhuận, % doanh thu.** Chỉ tính đơn đã duyệt.
- **Tồn còn hạn** và giá trị tồn.
- **Số ngày tồn** = tồn kho ÷ bán trung bình mỗi ngày. Con số càng lớn nghĩa là hàng càng "tồn nhiều" so với tốc độ bán.
- Hệ thống tự rút ra nhận xét dạng *"Hồng bán chạy nhất, Tím mận tồn nhiều"*: nhóm bán nhiều nhất và nhóm có số ngày tồn cao nhất.

---

## 4. Thuật toán đề xuất nhập hàng

Mã nguồn: `backend/src/services/recommendation.js`

**Đầu vào:**
- Lượng bán theo từng ngày của mỗi sản phẩm trong N ngày gần nhất (mặc định 30, chỉ tính **đơn đã duyệt**, không tính hôm nay).
- **Tồn kho còn hạn sử dụng**.
- Số lượng khách **đang đặt trước** (P).
- Thời gian chờ hàng về **L**, chu kỳ nhập **R** và mức phục vụ (90/95/99%).

| Bước | Công thức | Ý nghĩa |
|---|---|---|
| 1 | μ = tổng bán / N | Nhu cầu trung bình mỗi ngày |
| 2 | σ = độ lệch chuẩn lượng bán/ngày | Mức dao động của nhu cầu |
| 3 | μ₇ = trung bình 7 ngày gần nhất | Nhu cầu gần đây |
| 4 | **D = 0,6·μ₇ + 0,4·μ** | Dự báo nhu cầu (trung bình có trọng số, ưu tiên dữ liệu mới) |
| 5 | Xu hướng = (μ₇ − μ) / μ | Nhu cầu đang tăng hay giảm |
| 6 | **SS = z · σ · √L** | Tồn kho an toàn (z = 1,28 / 1,65 / 2,33) |
| 7 | **ROP = D · L + SS** | Điểm đặt hàng lại: tồn ≤ ROP thì phải nhập ngay |
| 8 | DoC = tồn kho / D | Số ngày còn bán được |
| 9 | **Q = D · (L + R) + SS − tồn kho + P** | Số lượng đề xuất nhập (cộng thêm hàng khách đã đặt trước) |
| 10 | Phân loại **ABC** theo doanh thu | A: 80% doanh thu đầu, B: 15% tiếp theo, C: 5% còn lại |

**Phân loại trạng thái:**
- 🔴 **Hết hàng**: tồn ≤ 0
- 🟠 **Sắp hết, nhập ngay**: tồn ≤ ROP hoặc ≤ tồn tối thiểu
- 🟡 **Nên nhập sớm**: số ngày còn bán ≤ L + R
- ⚪ **Bán chậm, hạn chế nhập**: không bán được trong kỳ hoặc còn đủ bán > 90 ngày
- 🟢 **Đủ hàng**

Theo chính sách (s, S), hàng "đủ hàng" và "bán chậm" không được đề xuất nhập. **Riêng phần P (khách đặt trước) luôn được cộng vào**, vì đã chắc chắn có người mua.

**Độ ưu tiên** = điểm trạng thái (100/80/50/10/0) + điểm ABC (A: 20, B: 10) + 10 nếu nhu cầu tăng > 20%.

**Trường hợp đặc biệt:** khi hết hàng, doanh số gần đây thấp vì *không có hàng để bán* chứ không phải vì nhu cầu giảm. Khi đó hệ thống dùng D = max(μ, công thức bước 4) và bỏ qua chỉ số xu hướng.

---

## 5. Cách tính doanh thu, vốn, lợi nhuận

- Chỉ tính **đơn đã duyệt**: đơn bán tại quầy, hoặc đơn online đã được nhân viên duyệt. Đơn chờ duyệt, bị từ chối hoặc đã hủy không được tính.
- **Doanh thu** = Σ (số lượng bán × đơn giá bán)
- **Vốn (giá vốn hàng bán, COGS)** = Σ (số lượng bán × giá vốn **tại thời điểm xuất kho**)
- **Lợi nhuận gộp** = Doanh thu − Giá vốn; **Biên lợi nhuận** = Lợi nhuận / Doanh thu
- **Tiền nhập hàng** = tổng tiền các phiếu nhập trong kỳ
- **Giá vốn bình quân gia quyền** khi nhập hàng:
  `giá vốn mới = (tồn cũ × giá vốn cũ + SL nhập × giá nhập) / (tồn cũ + SL nhập)`
- **Tổn thất do hủy hàng** = Σ (SL hủy × giá nhập của lô)

---

## 6. Cơ sở dữ liệu

```
users ──< imports ──< import_items ──< batches >── products >── categories, suppliers
  │                                       │            │
  ├──< orders ──< order_items ──< order_item_batches   │
  │       (user_id, approved_by, cancelled_by)          │
  └──< preorders >─────────────────────────────────────┘
email_logs (order_id / preorder_id)
```

| Bảng | Mô tả |
|---|---|
| `users` | Tài khoản nhân viên `admin` / `staff` (khách không có tài khoản), mật khẩu mã hóa bcrypt |
| `categories`, `suppliers` | Loại sản phẩm, nhà cung cấp |
| `products` | Mỗi màu một SKU: bộ sưu tập, mã/tên màu, tông màu, mã hex, giá vốn, giá bán, tồn kho, tồn tối thiểu, lead time, **khối lượng (gram)** |
| `imports`, `import_items` | Phiếu nhập và chi tiết |
| `batches` | **Lô hàng**: số lô, hạn sử dụng, SL nhập, SL còn, SL đã hủy, người hủy, lý do |
| `orders` | Đơn hàng: `source` (pos/online), `status`, thông tin khách (tên, **email**, SĐT, địa chỉ, **tỉnh**), `total_amount` (chưa VAT), `vat_rate/vat_amount`, `total_weight`, `shipping_zone/shipping_fee`, `grand_total`, **thanh toán** (`payment_method`, `payment_status` unpaid/paid/refund_pending/refunded, `payment_ref`, `zp_trans_id`, `paid_at`, `expires_at`), **người duyệt + thời điểm duyệt**, lý do, người hủy |
| `order_items` | Dòng hàng; lưu `unit_cost` (giá vốn lúc xuất) để tính lãi |
| `order_item_batches` | Dòng hàng đã lấy từ lô nào, bao nhiêu (FEFO, hoàn kho đúng lô) |
| `preorders` | Phiếu đặt trước: tên, email, SĐT, trạng thái, người nhập hộ, người gọi báo, đơn được tạo ra |
| `email_logs` | Nhật ký email đã gửi (người nhận, loại, trạng thái, link xem thử) |

---

## 7. Danh sách API

- `/api/auth/login` và `/api/shop/*` là **công khai** (khách vãng lai).
- Các API còn lại cần header `Authorization: Bearer <token>` của **admin / nhân viên**.

| Method | Endpoint | Mô tả |
|---|---|---|
| POST | `/api/auth/login` | Nhân viên đăng nhập |
| GET/POST/PUT/DELETE | `/api/categories`, `/api/suppliers` | CRUD danh mục, nhà cung cấp |
| GET | `/api/products?search=&category_id=&collection=&color_family=&stock_status=` | Danh sách sản phẩm (kèm `sellable` = còn hạn, `reserved` = đang giữ, `available` = có thể bán) |
| GET | `/api/products/options` | Danh sách bộ sưu tập, tông màu |
| POST/PUT/DELETE | `/api/products/:id` | Thêm/sửa/xóa sản phẩm |
| GET/POST | `/api/imports` | Danh sách / tạo phiếu nhập (mỗi dòng cần `expiry_date`, tùy chọn `batch_code`) |
| GET | `/api/orders?status=&payment_status=&source=&from=&to=&search=` | Danh sách đơn |
| GET | `/api/orders/:id` | Chi tiết đơn (lô đã xuất / số còn bán được) |
| POST | `/api/orders` | Bán tại quầy |
| POST | `/api/orders/:id/approve` | **Duyệt đơn đã thanh toán (chỉ staff)** + email |
| POST | `/api/orders/:id/reject` `{reason}` | **Từ chối đơn (chỉ staff)** + hoàn tiền + email |
| POST | `/api/orders/:id/cancel` `{reason}` | Hủy đơn (đã duyệt thì hoàn kho) + hoàn tiền + email |
| POST | `/api/orders/:id/refunded` | Đánh dấu đã hoàn tiền thủ công |
| GET | `/api/batches?status=expired\|critical\|warning\|ok&search=` | Danh sách lô |
| GET | `/api/batches/summary` | Thống kê lô theo mức cảnh báo, tổn thất |
| POST | `/api/batches/:id/dispose` `{quantity, reason}` | Hủy hàng trong lô |
| GET/POST | `/api/preorders` | Danh sách / nhân viên nhập hộ phiếu đặt trước |
| GET | `/api/preorders/demand` | Tổng nhu cầu đặt trước theo sản phẩm |
| POST | `/api/preorders/:id/contacted` \| `cancel` | Đã gọi báo khách / hủy |
| GET | `/api/stats/summary`, `timeseries`, `top-products`, `by-category` | Báo cáo doanh thu |
| GET | `/api/stats/by-attribute?dim=color_family\|collection&from=&to=` | Phân tích theo tông màu / bộ sưu tập |
| GET | `/api/stats/approvals?from=&to=` | **Thống kê duyệt đơn theo nhân viên (chỉ admin)** |
| GET | `/api/stats/alerts` | Số liệu cảnh báo (menu, Tổng quan) |
| GET | `/api/recommendations?days=30&review=14&service=0.95` | Đề xuất nhập hàng |
| GET | `/api/emails?search=&kind=` | Nhật ký email đã gửi |
| GET | `/api/shop/products`, `/api/shop/options` | *(công khai)* Sản phẩm + số có thể mua; tỉnh, tuyến ship, phương thức thanh toán |
| POST | `/api/shop/quote` `{items, province}` | Báo giá: tạm tính, VAT, khối lượng, phí ship, tổng |
| POST | `/api/shop/checkout` `{items, customer, payment_method, preorder_code}` | Tạo đơn (giữ hàng) → trả `payment_url` |
| POST | `/api/shop/payments/zalopay/return` `{apptransid}` | Hỏi lại ZaloPay sau khi khách quay về |
| POST | `/api/shop/payments/zalopay/callback` | Callback ZaloPay (kiểm tra chữ ký key2) |
| GET/POST | `/api/shop/payments/mock/:ref` `{action: pay\|cancel}` | Cổng giả lập |
| GET | `/api/shop/orders/lookup?code=&email=` | Tra cứu đơn |
| POST / GET | `/api/shop/preorders` / `/api/shop/preorders/:code` | Đặt trước bằng email / đọc phiếu (link trong email) |

---

## 8. Cấu trúc thư mục

```
kho-hang/
├── database/schema.sql
├── backend/
│   ├── .env.example
│   └── src/
│       ├── server.js                  # Khởi tạo Express, đăng ký route + phân quyền theo vai trò
│       ├── seed.js                    # Dữ liệu mẫu Flower Knows (lô, đơn khách vãng lai giả, thanh toán, duyệt, đặt trước)
│       ├── downloadImages.js          # Tải ảnh sản phẩm từ flowerknows.co (khớp theo tên màu) -> frontend/public/images/products
│       ├── config/db.js               # Kết nối MySQL
│       ├── middleware/auth.js         # Xác thực JWT, requireRole(...)
│       ├── routes/                    # auth, shop, products, imports, orders, batches, preorders, stats, ...
│       └── services/
│           ├── inventory.js           # Nghiệp vụ kho: lô, FEFO, số có thể mua, báo giá giỏ hàng, tạo/hủy đơn, đặt trước
│           ├── shipping.js            # 34 tỉnh/thành, tuyến giao từ kho Hà Nội, bảng cước, VAT
│           ├── payment.js             # ZaloPay sandbox (create/query/refund) + cổng giả lập
│           ├── orderPayments.js       # Xác nhận thanh toán, hủy đơn quá hạn giữ hàng
│           ├── mailer.js              # Gửi email (SMTP hoặc Ethereal) + mẫu email
│           └── recommendation.js      # Thuật toán đề xuất nhập hàng
└── frontend/
    ├── public/                        # logo.svg, logo-full.svg, images/products/<SKU>.jpg (+ sources.json = nguồn từng ảnh)
    └── src/
        ├── api.js                     # Axios + token
        ├── components/                # Layout, ShopLayout, OrderView, Modal, StatCard, LineItemsForm, AttributeAnalysis
        ├── pages/                     # Nội bộ: Dashboard, Orders, Preorders, Batches, Products, Imports, Reports,
        │                              #   Recommendations, ApprovalStats, Emails • Khách: Shop, Checkout, PaymentResult, MockPay, Track • Login
        └── utils/                     # format.js (tiền, ngày, nhãn trạng thái), auth.js (người đăng nhập), cart.js (giỏ hàng)
```

## 9. Lỗi thường gặp
- **`ER_ACCESS_DENIED_ERROR`**: sai `DB_USER`/`DB_PASSWORD` trong `backend/.env`.
- **`ECONNREFUSED 3306`**: MySQL chưa chạy (bật MySQL trong XAMPP hoặc trong Services).
- **Frontend báo lỗi mạng**: backend chưa chạy ở cổng 5000 (Vite proxy `/api` → `localhost:5000`).
- **Đăng nhập xong bị đá ra / lỗi 403**: token cũ từ trước khi seed lại. Hãy đăng xuất rồi đăng nhập lại.
- **MySQL 8 báo lỗi xác thực**: chạy `ALTER USER 'root'@'localhost' IDENTIFIED WITH mysql_native_password BY 'matkhau';`
- **ZaloPay báo lỗi / không có Internet**: dùng phương thức "Thanh toán giả lập" (`PAYMENT_METHODS=zalopay,mock`).
- **Không thấy email trong hộp thư**: chưa cấu hình SMTP nên email đi vào hộp thư test Ethereal – xem ở trang "Email đã gửi khách".

## 10. Nguồn tham khảo
- ZaloPay API v2: https://developers.zalopay.vn/v2/general/overview.html • FAQ/thẻ test: https://developers.zalopay.vn/v2/reference/faq/overview.html
- Bảng cước giao hàng: https://nhanh.vn/bang-gia-van-chuyen • https://www.pos365.vn/so-sanh-phi-ship-cod-6031.html
- 34 tỉnh/thành theo vùng: https://baolamdong.vn/danh-sach-34-tinh-thanh-cua-viet-nam-theo-vung-mien-394955.html
- Giảm VAT 2% đến hết 2026 (NQ 204/2025/QH15): https://thuvienphapluat.vn/van-ban/Thue-Phi-Le-Phi/Resolution-204-2025-QH15-reduction-in-value-added-tax-663154.aspx
- Ảnh sản phẩm: website chính hãng Flower Knows https://flowerknows.co (danh sách nguồn từng ảnh trong `frontend/public/images/products/sources.json`). Ảnh thuộc bản quyền của hãng, chỉ dùng minh họa cho đồ án.
