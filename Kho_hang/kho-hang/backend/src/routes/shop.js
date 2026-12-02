/**
 * API CÔNG KHAI cho khách mua hàng – KHÔNG cần đăng nhập, gắn tại /api/shop
 *  - Chỉ trả thông tin công khai (KHÔNG có giá vốn, nhà cung cấp, lợi nhuận)
 *  - Mọi số tiền (giá, VAT, phí ship) đều do SERVER tính lại, không tin số liệu trình duyệt gửi
 *  - Khách tra cứu đơn bằng MÃ ĐƠN + EMAIL (thay cho tài khoản)
 */
const router = require('express').Router();
const pool = require('../config/db');
const {
  httpError, isEmail, AVAILABLE_SQL, priceCart, createOnlineOrder, cancelUnpaidOrder, createPreorder, withTransaction,
} = require('../services/inventory');
const { PROVINCES, ZONES, findProvince } = require('../services/shipping');
const payment = require('../services/payment');
const { confirmPaid, syncZaloPay, expireUnpaid } = require('../services/orderPayments');
const mailer = require('../services/mailer');

// GET /api/shop/products?search=&category_id=&collection=&color_family=
//  available = số khách CÓ THỂ MUA (tồn còn hạn − hàng đang giữ cho đơn khác / khách đặt trước)
router.get('/products', async (req, res) => {
  const { search, category_id, collection, color_family } = req.query;
  const where = ['p.is_active = 1'];
  const params = [];
  if (search) {
    where.push('(p.name LIKE ? OR p.shade_name LIKE ? OR p.shade_code LIKE ?)');
    params.push(...Array(3).fill(`%${search}%`));
  }
  if (category_id) { where.push('p.category_id = ?'); params.push(category_id); }
  if (collection) { where.push('p.collection = ?'); params.push(collection); }
  if (color_family) { where.push('p.color_family = ?'); params.push(color_family); }
  const [rows] = await pool.query(
    `SELECT p.id, p.sku, p.name, p.collection, p.shade_code, p.shade_name, p.color_family, p.color_hex, p.image_url,
            p.unit, p.sale_price, p.weight_grams, c.name AS category_name, ${AVAILABLE_SQL()} AS available
       FROM products p LEFT JOIN categories c ON c.id = p.category_id
      WHERE ${where.join(' AND ')}
      ORDER BY p.collection, p.category_id, p.sku`,
    params
  );
  for (const r of rows) r.available = Number(r.available);
  res.json(rows);
});

// GET /api/shop/options – dữ liệu cho ô lọc, danh sách tỉnh/thành, phương thức thanh toán
router.get('/options', async (req, res) => {
  const [cats] = await pool.query('SELECT id, name FROM categories ORDER BY name');
  const [cols] = await pool.query('SELECT DISTINCT collection FROM products WHERE is_active = 1 AND collection IS NOT NULL ORDER BY collection');
  const [fams] = await pool.query('SELECT DISTINCT color_family FROM products WHERE is_active = 1 AND color_family IS NOT NULL ORDER BY color_family');
  res.json({
    categories: cats,
    collections: cols.map((r) => r.collection),
    color_families: fams.map((r) => r.color_family),
    provinces: PROVINCES.map(({ code, name, region }) => ({ code, name, region })),
    zones: ZONES,
    payment_methods: payment.enabledMethods().map((m) => ({ code: m, label: payment.METHODS[m] })),
    hold_minutes: payment.PAYMENT_HOLD_MINUTES,
  });
});

// Phiếu đặt trước "đã về" mà khách đang dùng để mua (để được dùng phần hàng giữ riêng)
async function findArrivedPreorder(conn, code, lock = false) {
  if (!code) return null;
  const [[pre]] = await conn.query(`SELECT * FROM preorders WHERE code = ? ${lock ? 'FOR UPDATE' : ''}`, [code]);
  if (!pre || pre.status !== 'arrived') throw httpError(400, 'Phiếu đặt trước không hợp lệ hoặc đã được sử dụng');
  return pre;
}

/**
 * POST /api/shop/quote { items: [{product_id, quantity}], province, preorder_code }
 * Báo giá: tiền hàng, VAT, khối lượng, phí ship theo tỉnh, tổng – và số lượng còn mua được của từng món
 */
router.post('/quote', async (req, res) => {
  const { items, province, preorder_code } = req.body || {};
  const conn = await pool.getConnection();
  try {
    const pre = await findArrivedPreorder(conn, preorder_code);
    const cart = await priceCart(conn, { items, province, exceptPreorderId: pre?.id });
    res.json(publicCart(cart));
  } finally {
    conn.release();
  }
});

const publicCart = (c) => ({
  lines: c.lines.map((l) => ({
    product_id: l.id, name: l.name, color_hex: l.color_hex, unit: l.unit, quantity: l.quantity,
    unit_price: l.unit_price, weight_grams: l.weight_grams, available: l.available, short: l.short, line_total: l.quantity * l.unit_price,
  })),
  ok: c.lines.every((l) => !l.short), // false -> có món vượt số lượng có thể mua
  subtotal: c.subtotal, vat_rate: c.vat_rate, vat_amount: c.vat_amount,
  product_weight: c.product_weight, shipping: c.shipping, grand_total: c.grand_total,
});

/**
 * POST /api/shop/checkout
 * { items, customer: {name, email, phone, province, address, note}, payment_method, preorder_code }
 *  1. Khóa sản phẩm, kiểm tra còn đủ hàng CÓ THỂ MUA, tính tiền -> tạo đơn "chờ thanh toán" (giữ hàng 15 phút)
 *  2. Tạo giao dịch ở cổng thanh toán -> trả payment_url để trình duyệt chuyển khách sang thanh toán
 */
router.post('/checkout', async (req, res) => {
  const { items, customer = {}, payment_method, preorder_code } = req.body || {};
  const c = {
    name: String(customer.name || '').trim(), email: String(customer.email || '').trim().toLowerCase(),
    phone: String(customer.phone || '').trim(), province: customer.province,
    address: String(customer.address || '').trim(), note: String(customer.note || '').trim().slice(0, 200),
  };
  if (!c.name || !c.phone || !c.address) throw httpError(400, 'Vui lòng nhập đủ họ tên, số điện thoại và địa chỉ');
  if (!isEmail(c.email)) throw httpError(400, 'Email không hợp lệ');
  if (!/^[0-9+\s.-]{8,15}$/.test(c.phone)) throw httpError(400, 'Số điện thoại không hợp lệ');
  if (!findProvince(c.province)) throw httpError(400, 'Vui lòng chọn tỉnh/thành phố nhận hàng');
  if (!payment.enabledMethods().includes(payment_method)) throw httpError(400, 'Vui lòng chọn phương thức thanh toán');

  await expireUnpaid(); // nhả hàng của các đơn đã quá hạn trước khi kiểm tra tồn

  const { orderId, order, lines } = await withTransaction(pool, async (conn) => {
    const pre = await findArrivedPreorder(conn, preorder_code, true);
    const cart = await priceCart(conn, { items, province: c.province, lock: true, exceptPreorderId: pre?.id });
    const id = await createOnlineOrder(conn, { cart, customer: c, paymentMethod: payment_method, holdMinutes: payment.PAYMENT_HOLD_MINUTES, preorder: pre });
    const [[o]] = await conn.query('SELECT * FROM orders WHERE id = ?', [id]);
    return { orderId: id, order: o, lines: cart.lines };
  });

  // Gọi cổng thanh toán SAU khi đã lưu đơn (không giữ khóa DB trong lúc chờ mạng)
  try {
    const pay = await payment.createPayment(payment_method, order, lines);
    await pool.query('UPDATE orders SET payment_ref = ?, payment_url = ? WHERE id = ?', [pay.payment_ref, pay.payment_url, orderId]);
    res.status(201).json({ code: order.code, grand_total: order.grand_total, payment_url: pay.payment_url });
  } catch (e) {
    await withTransaction(pool, (conn) => cancelUnpaidOrder(conn, orderId, 'Không tạo được giao dịch thanh toán'));
    throw httpError(502, 'Không kết nối được cổng thanh toán: ' + e.message);
  }
});

// Thông tin đơn trả cho khách (ẩn giá vốn, lợi nhuận, người duyệt)
async function publicOrder(o) {
  const [items] = await pool.query(
    `SELECT oi.quantity, oi.unit_price, p.name, p.color_hex, p.unit
       FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?`,
    [o.id]
  );
  const [mails] = await pool.query('SELECT subject, status, preview_url, created_at FROM email_logs WHERE order_id = ? ORDER BY id', [o.id]);
  return {
    code: o.code, status: o.status, payment_status: o.payment_status, payment_method: o.payment_method,
    customer_name: o.customer_name, email: o.email, phone: o.phone, address: o.address,
    province: findProvince(o.province)?.name || o.province, order_date: o.order_date, paid_at: o.paid_at,
    approved_at: o.approved_at, reject_reason: o.reject_reason, expires_at: o.expires_at,
    subtotal: o.total_amount, vat_rate: o.vat_rate, vat_amount: o.vat_amount, total_weight: o.total_weight,
    shipping_zone: ZONES[o.shipping_zone]?.label || o.shipping_zone, shipping_fee: o.shipping_fee, grand_total: o.grand_total,
    // còn trong hạn giữ hàng -> cho khách tiếp tục thanh toán
    payment_url: o.status === 'pending' && o.payment_status === 'unpaid' ? o.payment_url : null,
    items,
    emails: mails, // dùng để demo: xem nội dung email đã gửi (hộp thư test)
  };
}

// GET /api/shop/orders/lookup?code=&email= – khách tra cứu đơn (không cần tài khoản)
router.get('/orders/lookup', async (req, res) => {
  const code = String(req.query.code || '').trim().toUpperCase();
  const email = String(req.query.email || '').trim().toLowerCase();
  const [[o]] = await pool.query('SELECT * FROM orders WHERE code = ? AND LOWER(email) = ? AND source = ?', [code, email, 'online']);
  if (!o) throw httpError(404, 'Không tìm thấy đơn hàng với mã và email này');
  if (o.status === 'pending' && o.payment_status === 'unpaid' && o.payment_method === 'zalopay') {
    await syncZaloPay(o).catch(() => {}); // khách quay lại tra cứu -> cập nhật luôn trạng thái thanh toán
  }
  const [[fresh]] = await pool.query('SELECT * FROM orders WHERE id = ?', [o.id]);
  res.json(await publicOrder(fresh));
});

/**
 * POST /api/shop/payments/zalopay/return { apptransid }
 * Trang kết quả gọi sau khi ZaloPay chuyển khách về. KHÔNG tin tham số status trên URL:
 * server hỏi lại ZaloPay (/v2/query) để biết giao dịch có thật sự thành công không.
 */
router.post('/payments/zalopay/return', async (req, res) => {
  const ref = String(req.body?.apptransid || '');
  const [[o]] = await pool.query("SELECT * FROM orders WHERE payment_ref = ? AND payment_method = 'zalopay'", [ref]);
  if (!o) throw httpError(404, 'Không tìm thấy giao dịch');
  let gateway = 'paid';
  if (o.payment_status === 'unpaid') gateway = await syncZaloPay(o);
  const [[fresh]] = await pool.query('SELECT * FROM orders WHERE id = ?', [o.id]);
  res.json({ gateway, order: await publicOrder(fresh) });
});

/**
 * POST /api/shop/payments/zalopay/callback – ZaloPay gọi server-to-server khi thanh toán xong
 * (chỉ hoạt động khi backend có địa chỉ public, cấu hình ZALOPAY_CALLBACK_URL). Kiểm tra chữ ký bằng key2.
 */
router.post('/payments/zalopay/callback', async (req, res) => {
  const { data, mac } = req.body || {};
  if (!data || !payment.zalopayVerifyCallback(data, mac)) return res.json({ return_code: -1, return_message: 'mac not equal' });
  const d = JSON.parse(data);
  const [[o]] = await pool.query('SELECT id FROM orders WHERE payment_ref = ?', [d.app_trans_id]);
  if (o) await confirmPaid(o.id, { zpTransId: String(d.zp_trans_id) });
  res.json({ return_code: 1, return_message: 'success' });
});

// ---------- Cổng thanh toán GIẢ LẬP (demo offline) ----------
async function findMockOrder(ref) {
  if (!payment.enabledMethods().includes('mock')) throw httpError(404, 'Cổng giả lập đang tắt');
  const [[o]] = await pool.query("SELECT * FROM orders WHERE payment_ref = ? AND payment_method = 'mock'", [String(ref || '')]);
  if (!o) throw httpError(404, 'Không tìm thấy giao dịch');
  return o;
}

router.get('/payments/mock/:ref', async (req, res) => {
  const o = await findMockOrder(req.params.ref);
  res.json({ code: o.code, grand_total: o.grand_total, status: o.status, payment_status: o.payment_status, expires_at: o.expires_at });
});

// POST /api/shop/payments/mock/:ref { action: 'pay' | 'cancel' }
router.post('/payments/mock/:ref', async (req, res) => {
  const o = await findMockOrder(req.params.ref);
  if (req.body?.action === 'pay') {
    if (o.status !== 'pending') throw httpError(400, 'Đơn đã hết hạn thanh toán');
    await confirmPaid(o.id);
  } else {
    await withTransaction(pool, (conn) => cancelUnpaidOrder(conn, o.id, 'Khách hủy thanh toán'));
  }
  const [[fresh]] = await pool.query('SELECT * FROM orders WHERE id = ?', [o.id]);
  res.json(await publicOrder(fresh));
});

// ---------- Đặt trước ----------
// POST /api/shop/preorders { product_id, quantity, customer_name, email, phone, note }
router.post('/preorders', async (req, res) => {
  const b = req.body || {};
  if (!isEmail(b.email)) throw httpError(400, 'Vui lòng nhập email để nhận thông báo khi hàng về');
  const id = await withTransaction(pool, (conn) =>
    createPreorder(conn, { productId: b.product_id, quantity: b.quantity, customerName: b.customer_name, email: b.email.trim().toLowerCase(), phone: b.phone, note: b.note })
  );
  const [[p]] = await pool.query('SELECT code FROM preorders WHERE id = ?', [id]);
  mailer.sendPreorderCreated(id).catch(() => {});
  res.status(201).json({ code: p.code });
});

// GET /api/shop/preorders/:code – khách bấm link trong email "hàng đã về" -> điền sẵn giỏ hàng
router.get('/preorders/:code', async (req, res) => {
  const [[p]] = await pool.query(
    `SELECT pr.code, pr.quantity, pr.status, pr.customer_name, pr.email, pr.phone, pr.product_id, pd.name, pd.color_hex, pd.image_url, pd.sale_price
       FROM preorders pr JOIN products pd ON pd.id = pr.product_id WHERE pr.code = ?`,
    [req.params.code]
  );
  if (!p) throw httpError(404, 'Không tìm thấy phiếu đặt trước');
  res.json(p);
});

module.exports = router;
