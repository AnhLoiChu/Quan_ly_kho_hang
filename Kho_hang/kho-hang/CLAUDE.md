# Dự án: Mushie Mushie Cosmetic – quản lý kho hàng & thống kê doanh thu (đồ án môn học)

Luôn trả lời bằng **tiếng Việt**. Giải thích code dễ hiểu vì đây là đồ án sinh viên cần thuyết trình với giảng viên.

## Công nghệ
- `frontend/`: React 18 + Vite, React Router v6, Axios, Recharts. CSS thuần trong `src/index.css` (không dùng UI library).
- `backend/`: Node.js + Express 5 (CommonJS), mysql2/promise, JWT, bcryptjs.
- `database/schema.sql`: MySQL. Dữ liệu mẫu tạo bằng `backend/src/seed.js`.

## Chạy dự án
- Backend: `cd backend && npm run dev` (cổng 5000). Tạo lại dữ liệu mẫu: `npm run seed` (XÓA toàn bộ dữ liệu cũ).
- Frontend: `cd frontend && npm run dev` (cổng 5173, proxy `/api` → `localhost:5000`).
- Đăng nhập: admin / admin123.

## Quy ước
- Route API nằm trong `backend/src/routes/`, đăng ký trong `src/server.js`; mọi route trừ `/api/auth` đều qua middleware `auth`.
- Express 5 tự bắt lỗi async: chỉ cần `throw` (có thể gắn `err.status`), error handler ở cuối `server.js`.
- Thao tác thay đổi tồn kho (nhập/bán/hủy) phải dùng transaction + `SELECT ... FOR UPDATE` (khóa sản phẩm theo thứ tự id tăng dần, rồi mới khóa lô). Dùng các hàm trong `backend/src/services/inventory.js` (`withTransaction`, `createOrder`, `fulfillOrder`, `restoreOrder`, `addBatch`...) thay vì viết lại.
- Không sửa tồn kho trực tiếp ở trang sản phẩm; tồn kho chỉ đổi qua phiếu nhập/hóa đơn/hủy lô.
- Tồn kho theo **lô** (`batches`, có hạn dùng): `products.stock` = tổng `batches.remaining`, phải cập nhật cả hai cùng lúc. Xuất kho theo FEFO, không bán lô đã hết hạn ("còn bán được" chỉ tính lô `expiry_date >= CURDATE()`).
- Vai trò: chỉ `admin`, `staff` có tài khoản. API nội bộ qua `requireRole('admin','staff')`. `/api/shop` là API CÔNG KHAI cho khách vãng lai (không đăng nhập; tra cứu đơn bằng mã đơn + email). Chỉ `staff` được duyệt/từ chối đơn online (admin chỉ xem thống kê duyệt).
- Đơn online `pending` CHƯA trừ kho nhưng ĐÃ GIỮ HÀNG; `payment_status` unpaid (giữ tới `expires_at`, 15 phút, quá hạn `expireUnpaid` tự hủy) → paid (chờ staff duyệt) → staff duyệt mới trừ kho. Chỉ duyệt đơn đã `paid`; từ chối/hủy đơn đã trả tiền thì `refundPayment`. Mọi thống kê doanh thu/đề xuất chỉ tính `orders.status = 'approved'`.
- "Có thể mua" = lô còn hạn − giữ cho đơn online pending − giữ cho phiếu đặt trước `arrived` (`AVAILABLE_SQL` trong inventory.js); dùng cho cửa hàng, báo giá, checkout và cả bán tại quầy.
- Tiền: `sale_price` là giá CHƯA VAT; `total_amount` = tiền hàng chưa VAT (dùng cho doanh thu); `grand_total` = total_amount + VAT + phí ship. VAT/ship tính ở `services/shipping.js` (34 tỉnh, kho Hà Nội, bảng cước tham khảo J&T, VAT 8% đến hết 2026 rồi 10%, ghi đè bằng `VAT_RATE`). Server luôn tự tính lại tiền, không tin số liệu từ trình duyệt.
- Thanh toán: `services/payment.js` (ZaloPay sandbox app_id 2554 + cổng `mock`), `services/orderPayments.js` (confirmPaid, syncZaloPay, expireUnpaid). Gọi cổng thanh toán / gửi email NGOÀI transaction, sau khi commit.
- Email: `services/mailer.js` (SMTP nếu có `SMTP_HOST`, không thì Ethereal); mọi email ghi vào `email_logs`.
- Mỗi màu son là 1 sản phẩm (SKU) với `collection`, `shade_code`, `shade_name`, `color_family`, `color_hex`, `weight_grams` (gram, tính phí ship). Dữ liệu sản phẩm mẫu nằm trong mảng `lines` của `seed.js`.
- Tài khoản mẫu: admin/admin123, staff|staff2|staff3/staff123. Khách trong seed là khách vãng lai giả (email @example.com).
- Giá vốn = bình quân gia quyền, cập nhật khi nhập. `order_items.unit_cost` lưu giá vốn lúc bán để tính lợi nhuận.
- Thuật toán đề xuất nhập hàng: `backend/src/services/recommendation.js` (ROP + Safety Stock + ABC). Nếu sửa công thức thì cập nhật luôn phần giải thích trong `README.md` và cuối trang `frontend/src/pages/Recommendations.jsx`.
- Định dạng tiền/ngày dùng hàm trong `frontend/src/utils/format.js`.
- Gọi API ở frontend qua `src/api.js` (tự gắn token), báo lỗi bằng `errMsg(e)`.
- Không commit file `.env`.
- Tên cửa hàng: **Mushie Mushie Cosmetic** (phân phối hàng Flower Knows). Logo: `frontend/public/logo.svg` + component `components/Logo.jsx`.
- Ảnh sản phẩm: cột `products.image_url` (đường dẫn `/images/products/<SKU>.jpg` trong `frontend/public`). Tải bằng `npm run images` (`backend/src/downloadImages.js`, ghi `sources.json`); `seed.js` đọc `sources.json` để gán lại ảnh. Sản phẩm không có ảnh thì giao diện hiển thị ô màu `color_hex`.
