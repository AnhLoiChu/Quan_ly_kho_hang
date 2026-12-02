-- =============================================================
--  CSDL: Quản lý kho hàng & thống kê doanh thu
--  Chạy thủ công:  mysql -u root -p < database/schema.sql
--  (hoặc dùng: cd backend && npm run seed  -> tạo bảng + dữ liệu mẫu)
-- =============================================================
CREATE DATABASE IF NOT EXISTS inventory_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE inventory_db;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS email_logs;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS preorders;
DROP TABLE IF EXISTS order_item_batches;
DROP TABLE IF EXISTS batches;
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS import_items;
DROP TABLE IF EXISTS imports;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS suppliers;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS users;
SET FOREIGN_KEY_CHECKS = 1;

-- Người dùng hệ thống
--   admin : quản trị, xem báo cáo + xem nhân viên nào duyệt đơn nào (KHÔNG duyệt đơn)
--   staff : nhân viên – bán tại quầy, nhập hàng, DUYỆT đơn online của khách
--   Khách hàng KHÔNG cần tài khoản: mua hàng như khách vãng lai, thông tin lưu trên đơn hàng.
CREATE TABLE users (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(50)  NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name     VARCHAR(100) NOT NULL,
  role          ENUM('admin','staff') NOT NULL DEFAULT 'staff',
  phone         VARCHAR(20)  NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Danh mục sản phẩm
CREATE TABLE categories (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(100) NOT NULL UNIQUE,
  description VARCHAR(255) NULL
) ENGINE=InnoDB;

-- Nhà cung cấp
CREATE TABLE suppliers (
  id      INT AUTO_INCREMENT PRIMARY KEY,
  name    VARCHAR(150) NOT NULL,
  phone   VARCHAR(20)  NULL,
  email   VARCHAR(100) NULL,
  address VARCHAR(255) NULL
) ENGINE=InnoDB;

-- Sản phẩm (mặt hàng)
--   cost_price: giá vốn bình quân gia quyền, tự cập nhật mỗi lần nhập hàng
--   min_stock : tồn kho tối thiểu mong muốn
--   lead_time_days: số ngày từ lúc đặt đến lúc hàng về (dùng cho thuật toán đề xuất)
--   Mỹ phẩm: MỖI MÀU là 1 sản phẩm (SKU) riêng vì tồn kho/nhập/bán tính theo từng màu.
--     collection  : bộ sưu tập (VD: Little Angel, Strawberry Rococo)
--     shade_code  : mã màu của hãng (VD: S04, C09)
--     shade_name  : tên màu (VD: Strawberry Moon)
--     color_family: tông màu để phân loại/lọc (Hồng, Đỏ, Cam đào, Nude, Nâu...)
--     color_hex   : mã màu gần đúng để hiển thị ô màu trên giao diện
CREATE TABLE products (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  sku            VARCHAR(30)  NOT NULL UNIQUE,
  name           VARCHAR(150) NOT NULL,
  collection     VARCHAR(100) NULL,
  shade_code     VARCHAR(20)  NULL,
  shade_name     VARCHAR(100) NULL,
  color_family   VARCHAR(50)  NULL,
  color_hex      CHAR(7)      NULL,
  weight_grams   INT NOT NULL DEFAULT 100, -- khối lượng 1 sản phẩm kèm hộp (gram) -> tính phí ship
  image_url      VARCHAR(255) NULL,        -- ảnh sản phẩm, VD /images/products/FK-SR01.jpg (tải bằng npm run images)
  category_id    INT NULL,
  supplier_id    INT NULL,
  unit           VARCHAR(20)  NOT NULL DEFAULT 'cái',
  cost_price     DECIMAL(15,2) NOT NULL DEFAULT 0,
  sale_price     DECIMAL(15,2) NOT NULL DEFAULT 0,
  stock          INT NOT NULL DEFAULT 0,
  min_stock      INT NOT NULL DEFAULT 10,
  lead_time_days INT NOT NULL DEFAULT 7,
  is_active      TINYINT(1) NOT NULL DEFAULT 1,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories(id),
  CONSTRAINT fk_products_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(id)
) ENGINE=InnoDB;

-- Phiếu nhập hàng
CREATE TABLE imports (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  code         VARCHAR(30) NOT NULL UNIQUE,
  supplier_id  INT NULL,
  user_id      INT NULL,
  import_date  DATETIME NOT NULL,
  total_amount DECIMAL(15,2) NOT NULL DEFAULT 0,
  note         VARCHAR(255) NULL,
  CONSTRAINT fk_imports_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
  CONSTRAINT fk_imports_user FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX idx_imports_date (import_date)
) ENGINE=InnoDB;

CREATE TABLE import_items (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  import_id  INT NOT NULL,
  product_id INT NOT NULL,
  quantity   INT NOT NULL,
  unit_cost  DECIMAL(15,2) NOT NULL,
  CONSTRAINT fk_import_items_import FOREIGN KEY (import_id) REFERENCES imports(id) ON DELETE CASCADE,
  CONSTRAINT fk_import_items_product FOREIGN KEY (product_id) REFERENCES products(id)
) ENGINE=InnoDB;

-- Hóa đơn bán hàng / đơn đặt hàng online
--   source : pos = bán tại quầy (duyệt ngay) | online = khách vãng lai đặt trên web
--   status : pending  = đơn online chưa xử lý (CHƯA trừ kho, nhưng ĐÃ GIỮ HÀNG cho khách)
--              + payment_status 'unpaid' -> đang chờ khách thanh toán (giữ hàng tới expires_at)
--              + payment_status 'paid'   -> đã thanh toán, chờ NHÂN VIÊN duyệt
--            approved = đã duyệt, đã trừ kho -> mới tính vào doanh thu
--            rejected = staff từ chối (hoàn tiền) | cancelled = đã hủy / quá hạn thanh toán
--   Tiền:  total_amount = tiền hàng CHƯA VAT (dùng cho thống kê doanh thu)
--          vat_amount   = total_amount × vat_rate
--          shipping_fee = phí ship (đã gồm VAT của hãng vận chuyển)
--          grand_total  = total_amount + vat_amount + shipping_fee  (số tiền khách trả)
--          total_cost   = tổng giá vốn -> lợi nhuận = total_amount - total_cost
--   user_id     : nhân viên tạo hóa đơn tại quầy
--   approved_by : nhân viên đã duyệt / từ chối đơn online (admin xem để theo dõi)
CREATE TABLE orders (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  code           VARCHAR(30) NOT NULL UNIQUE,
  source         ENUM('pos','online') NOT NULL DEFAULT 'pos',
  status         ENUM('pending','approved','rejected','cancelled') NOT NULL DEFAULT 'approved',
  customer_name  VARCHAR(150) NULL,
  email          VARCHAR(150) NULL,
  phone          VARCHAR(20)  NULL,
  address        VARCHAR(255) NULL,
  province       VARCHAR(50)  NULL,  -- mã tỉnh/thành nhận hàng (xem services/shipping.js)
  user_id        INT NULL,
  order_date     DATETIME NOT NULL,
  total_amount   DECIMAL(15,2) NOT NULL DEFAULT 0,
  total_cost     DECIMAL(15,2) NOT NULL DEFAULT 0,
  vat_rate       DECIMAL(5,4)  NOT NULL DEFAULT 0,
  vat_amount     DECIMAL(15,2) NOT NULL DEFAULT 0,
  total_weight   INT NOT NULL DEFAULT 0,          -- gram, đã gồm bao bì
  shipping_zone  VARCHAR(30)   NULL,
  shipping_fee   DECIMAL(15,2) NOT NULL DEFAULT 0,
  grand_total    DECIMAL(15,2) NOT NULL DEFAULT 0,
  payment_method ENUM('cash','zalopay','mock') NOT NULL DEFAULT 'cash',
  payment_status ENUM('unpaid','paid','refund_pending','refunded') NOT NULL DEFAULT 'paid',
  payment_ref    VARCHAR(64)  NULL,   -- app_trans_id (ZaloPay) hoặc mã giả lập
  zp_trans_id    VARCHAR(40)  NULL,   -- mã giao dịch phía ZaloPay (để hoàn tiền)
  payment_url    VARCHAR(600) NULL,
  paid_at        DATETIME NULL,
  expires_at     DATETIME NULL,       -- hết hạn giữ hàng nếu chưa thanh toán
  note           VARCHAR(255) NULL,
  approved_by   INT NULL,
  approved_at   DATETIME NULL,
  reject_reason VARCHAR(255) NULL,
  cancelled_by  INT NULL,
  cancelled_at  DATETIME NULL,
  CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_orders_approver FOREIGN KEY (approved_by) REFERENCES users(id),
  CONSTRAINT fk_orders_canceller FOREIGN KEY (cancelled_by) REFERENCES users(id),
  INDEX idx_orders_date (order_date),
  INDEX idx_orders_status (status, order_date),
  INDEX idx_orders_payment (payment_ref)
) ENGINE=InnoDB;

-- unit_cost: giá vốn tại thời điểm bán (chụp lại để tính lợi nhuận chính xác)
CREATE TABLE order_items (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  order_id   INT NOT NULL,
  product_id INT NOT NULL,
  quantity   INT NOT NULL,
  unit_price DECIMAL(15,2) NOT NULL,
  unit_cost  DECIMAL(15,2) NOT NULL,
  CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_order_items_product FOREIGN KEY (product_id) REFERENCES products(id),
  INDEX idx_order_items_product (product_id)
) ENGINE=InnoDB;

-- Lô hàng: mỗi dòng phiếu nhập tạo 1 lô, có số lô + hạn sử dụng
--   remaining    : số lượng còn lại trong lô
--   disposed_qty : số lượng đã hủy (hết hạn/hỏng) -> tính vào tổn thất
--   Quy ước: products.stock = SUM(batches.remaining) của sản phẩm đó
CREATE TABLE batches (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  product_id     INT NOT NULL,
  import_item_id INT NULL,
  batch_code     VARCHAR(40) NOT NULL,
  expiry_date    DATE NOT NULL,
  quantity       INT NOT NULL,
  remaining      INT NOT NULL,
  unit_cost      DECIMAL(15,2) NOT NULL,
  received_at    DATETIME NOT NULL,
  disposed_qty   INT NOT NULL DEFAULT 0,
  disposed_at    DATETIME NULL,
  disposed_by    INT NULL,
  dispose_reason VARCHAR(255) NULL,
  CONSTRAINT fk_batches_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT fk_batches_import_item FOREIGN KEY (import_item_id) REFERENCES import_items(id) ON DELETE SET NULL,
  CONSTRAINT fk_batches_disposer FOREIGN KEY (disposed_by) REFERENCES users(id),
  INDEX idx_batches_fefo (product_id, expiry_date)
) ENGINE=InnoDB;

-- Mỗi dòng hóa đơn lấy hàng từ lô nào, bao nhiêu (để hoàn đúng lô khi hủy đơn & truy xuất nguồn gốc)
CREATE TABLE order_item_batches (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  order_item_id INT NOT NULL,
  batch_id      INT NOT NULL,
  quantity      INT NOT NULL,
  CONSTRAINT fk_oib_item FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE CASCADE,
  CONSTRAINT fk_oib_batch FOREIGN KEY (batch_id) REFERENCES batches(id)
) ENGINE=InnoDB;

-- Đặt trước (pre-order) cho màu đang hết hàng / bộ sưu tập sắp về
--   status: waiting   = đang chờ hàng
--           arrived   = hàng đã về, đã gửi email báo khách, ĐANG GIỮ HÀNG chờ khách đặt mua
--           converted = khách đã đặt đơn từ phiếu này (order_id)
--           cancelled = đã hủy
--   created_by NULL = khách tự đặt trên web; có giá trị = nhân viên nhập hộ (khách gọi điện)
CREATE TABLE preorders (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  code          VARCHAR(30) NOT NULL UNIQUE,
  product_id    INT NOT NULL,
  quantity      INT NOT NULL,
  customer_name VARCHAR(150) NOT NULL,
  email         VARCHAR(150) NULL,
  phone         VARCHAR(20)  NULL,
  note          VARCHAR(255) NULL,
  status        ENUM('waiting','arrived','converted','cancelled') NOT NULL DEFAULT 'waiting',
  created_by    INT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  arrived_at    DATETIME NULL,
  contacted_by  INT NULL,
  contacted_at  DATETIME NULL,
  order_id      INT NULL,
  CONSTRAINT fk_pre_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT fk_pre_creator FOREIGN KEY (created_by) REFERENCES users(id),
  CONSTRAINT fk_pre_contact FOREIGN KEY (contacted_by) REFERENCES users(id),
  CONSTRAINT fk_pre_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL,
  INDEX idx_pre_status (product_id, status)
) ENGINE=InnoDB;

-- Nhật ký email đã gửi cho khách (xác nhận đơn, duyệt/từ chối, hàng đặt trước đã về...)
--   preview_url: link xem thử khi dùng hộp thư test Ethereal (chưa cấu hình SMTP thật)
CREATE TABLE email_logs (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  to_email    VARCHAR(150) NOT NULL,
  subject     VARCHAR(255) NOT NULL,
  kind        VARCHAR(30)  NOT NULL,
  order_id    INT NULL,
  preorder_id INT NULL,
  status      ENUM('sent','failed') NOT NULL,
  preview_url VARCHAR(300) NULL,
  error       VARCHAR(255) NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_email_order (order_id)
) ENGINE=InnoDB;
