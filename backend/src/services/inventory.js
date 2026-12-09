/**
 * =====================================================================
 *  NGHIỆP VỤ KHO DÙNG CHUNG (lô hàng, FEFO, đơn hàng, đặt trước)
 * =====================================================================
 *  Mọi hàm nhận `conn` là kết nối ĐANG TRONG TRANSACTION -> nơi gọi tự
 *  beginTransaction/commit/rollback. Như vậy nhiều bước (tạo đơn + trừ kho +
 *  gửi thông báo) hoặc thành công hết, hoặc không có gì thay đổi.
 *
 *  Quy ước tồn kho:
 *   - Mỗi lần nhập, mỗi dòng phiếu nhập tạo 1 LÔ (batch) có hạn sử dụng.
 *   - products.stock = tổng remaining của các lô (giữ để các trang cũ dùng nhanh).
 *   - Bán theo FEFO (First Expired, First Out): lấy từ lô có hạn dùng GẦN NHẤT
 *     trước; lô ĐÃ HẾT HẠN không được bán, phải hủy ở trang "Lô hàng & hạn dùng".
 * =====================================================================
 */

// Ngưỡng cảnh báo hạn sử dụng (ngày)
const EXPIRY_CRITICAL_DAYS = 30; // còn ≤ 30 ngày: cần xả hàng gấp (giảm giá, ưu tiên bán)
const EXPIRY_WARNING_DAYS = 90; //  còn ≤ 90 ngày: sắp hết hạn, theo dõi

const { quoteShipping, vatRate } = require('./shipping');

const httpError = (status, message) => Object.assign(new Error(message), { status });
const genCode = (prefix) => prefix + Date.now().toString().slice(-9) + Math.floor(Math.random() * 10);

// Tạo lô mới khi nhập hàng
async function addBatch(conn, { productId, importItemId, batchCode, expiryDate, quantity, unitCost }) {
  await conn.query(
    `INSERT INTO batches (product_id, import_item_id, batch_code, expiry_date, quantity, remaining, unit_cost, received_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
    [productId, importItemId, batchCode, expiryDate, quantity, quantity, unitCost]
  );
}

// Số lượng còn bán được (chỉ tính lô còn hạn)
async function sellableQty(conn, productId) {
  const [[r]] = await conn.query(
    'SELECT COALESCE(SUM(remaining), 0) AS qty FROM batches WHERE product_id = ? AND remaining > 0 AND expiry_date >= CURDATE()',
    [productId]
  );
  return Number(r.qty);
}

/**
 * Trừ kho theo FEFO cho 1 dòng hóa đơn.
 * Khóa các lô bằng FOR UPDATE để 2 người bán cùng lúc không lấy trùng hàng.
 */
async function deductFEFO(conn, orderItemId, product, qty) {
  const [batches] = await conn.query(
    `SELECT id, remaining FROM batches
      WHERE product_id = ? AND remaining > 0 AND expiry_date >= CURDATE()
      ORDER BY expiry_date, id
      FOR UPDATE`,
    [product.id]
  );
  const available = batches.reduce((s, b) => s + b.remaining, 0);
  if (available < qty) throw httpError(400, `"${product.name}" chỉ còn ${available} sản phẩm còn hạn sử dụng`);

  let left = qty;
  for (const b of batches) {
    if (left === 0) break;
    const take = Math.min(left, b.remaining);
    await conn.query('UPDATE batches SET remaining = remaining - ? WHERE id = ?', [take, b.id]);
    await conn.query('INSERT INTO order_item_batches (order_item_id, batch_id, quantity) VALUES (?, ?, ?)', [orderItemId, b.id, take]);
    left -= take;
  }
  await conn.query('UPDATE products SET stock = stock - ? WHERE id = ?', [qty, product.id]);
}

/**
 * Xuất kho cho cả đơn (dùng khi bán tại quầy hoặc khi staff DUYỆT đơn online):
 *  - khóa sản phẩm theo thứ tự id tăng dần (tránh deadlock khi 2 đơn chạy song song)
 *  - trừ kho FEFO, chốt giá vốn bình quân tại thời điểm xuất vào order_items.unit_cost
 */
async function fulfillOrder(conn, orderId) {
  const [items] = await conn.query(
    'SELECT id, product_id, quantity FROM order_items WHERE order_id = ? ORDER BY product_id',
    [orderId]
  );
  let totalCost = 0;
  for (const it of items) {
    const [[p]] = await conn.query('SELECT id, name, cost_price FROM products WHERE id = ? FOR UPDATE', [it.product_id]);
    await deductFEFO(conn, it.id, p, it.quantity);
    await conn.query('UPDATE order_items SET unit_cost = ? WHERE id = ?', [p.cost_price, it.id]);
    totalCost += it.quantity * p.cost_price;
  }
  await conn.query('UPDATE orders SET total_cost = ? WHERE id = ?', [totalCost, orderId]);
}

// Hoàn kho của đơn đã xuất về ĐÚNG các lô đã lấy (dùng khi hủy đơn đã duyệt)
// Trả về danh sách id phiếu đặt trước vừa chuyển sang "hàng đã về" (để gửi email sau khi commit)
async function restoreOrder(conn, orderId) {
  const [rows] = await conn.query(
    `SELECT oib.id, oib.batch_id, oib.quantity, b.product_id
       FROM order_item_batches oib
       JOIN order_items oi ON oi.id = oib.order_item_id
       JOIN batches b ON b.id = oib.batch_id
      WHERE oi.order_id = ?
      ORDER BY b.product_id`,
    [orderId]
  );
  for (const pid of [...new Set(rows.map((r) => r.product_id))]) {
    await conn.query('SELECT id FROM products WHERE id = ? FOR UPDATE', [pid]);
  }
  for (const r of rows) {
    await conn.query('UPDATE batches SET remaining = remaining + ? WHERE id = ?', [r.quantity, r.batch_id]);
    await conn.query('UPDATE products SET stock = stock + ? WHERE id = ?', [r.quantity, r.product_id]);
  }
  if (rows.length) await conn.query('DELETE FROM order_item_batches WHERE id IN (?)', [rows.map((r) => r.id)]);
  // hàng trả về kho -> có thể đủ để báo cho khách đang chờ đặt trước
  const arrived = [];
  for (const pid of [...new Set(rows.map((r) => r.product_id))]) arrived.push(...(await markPreordersArrived(conn, pid)));
  return arrived;
}

/**
 * Số lượng KHÁCH CÓ THỂ MUA của 1 sản phẩm:
 *   = tồn kho còn hạn
 *   − hàng đang GIỮ cho đơn online chưa xử lý (chờ thanh toán / chờ duyệt – chưa trừ kho)
 *   − hàng đang GIỮ cho khách đặt trước đã được báo "hàng về"
 *  exceptPreorderId: khi khách mua bằng chính phiếu đặt trước của mình thì được dùng phần giữ đó.
 */
const RESERVED_SQL = `(SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi JOIN orders o ON o.id = oi.order_id
                        WHERE oi.product_id = p.id AND o.source = 'online' AND o.status = 'pending')`;
const HELD_SQL = (except = 0) => `(SELECT COALESCE(SUM(pr.quantity), 0) FROM preorders pr
                        WHERE pr.product_id = p.id AND pr.status = 'arrived' AND pr.id <> ${Number(except) || 0})`;
const SELLABLE_SQL = `(SELECT COALESCE(SUM(b.remaining), 0) FROM batches b
                        WHERE b.product_id = p.id AND b.remaining > 0 AND b.expiry_date >= CURDATE())`;
const AVAILABLE_SQL = (except = 0) => `GREATEST(${SELLABLE_SQL} - ${RESERVED_SQL} - ${HELD_SQL(except)}, 0)`;

async function availableQty(conn, productId, exceptPreorderId = 0) {
  const [[r]] = await conn.query(`SELECT ${AVAILABLE_SQL(exceptPreorderId)} AS qty FROM products p WHERE p.id = ?`, [productId]);
  return Number(r?.qty) || 0;
}

// Gộp các dòng trùng sản phẩm, kiểm tra số lượng
function mergeItems(items) {
  if (!Array.isArray(items) || items.length === 0) throw httpError(400, 'Đơn hàng chưa có sản phẩm');
  const merged = new Map();
  for (const it of items) {
    const qty = Number(it.quantity);
    if (!Number.isInteger(qty) || qty <= 0 || qty > 100) throw httpError(400, 'Số lượng không hợp lệ');
    const key = Number(it.product_id);
    const prev = merged.get(key);
    merged.set(key, { product_id: key, quantity: (prev?.quantity || 0) + qty, unit_price: it.unit_price ?? prev?.unit_price });
  }
  // sắp theo id để luôn khóa sản phẩm cùng thứ tự (tránh deadlock)
  return [...merged.values()].sort((a, b) => a.product_id - b.product_id);
}

/**
 * Tính tiền 1 giỏ hàng (dùng cho cả báo giá và tạo đơn online):
 * tiền hàng (giá niêm yết, chưa VAT) + VAT + phí ship theo tỉnh & tổng khối lượng.
 *   lock = true  -> khóa sản phẩm (FOR UPDATE) và BÁO LỖI nếu không đủ hàng (lúc đặt hàng thật)
 *   lock = false -> chỉ báo giá: dòng thiếu hàng được đánh dấu short = true
 */
async function priceCart(conn, { items, province, lock = false, exceptPreorderId = 0 }) {
  const lines = [];
  let subtotal = 0, weight = 0;
  for (const it of mergeItems(items)) {
    const [[p]] = await conn.query(
      `SELECT p.id, p.sku, p.name, p.unit, p.sale_price, p.cost_price, p.weight_grams, p.color_hex, p.is_active,
              ${AVAILABLE_SQL(exceptPreorderId)} AS available
         FROM products p WHERE p.id = ? ${lock ? 'FOR UPDATE' : ''}`,
      [it.product_id]
    );
    if (!p || !p.is_active) throw httpError(400, 'Sản phẩm không tồn tại hoặc đã ngừng kinh doanh');
    const available = Number(p.available);
    const short = it.quantity > available;
    // đặt hàng thật (lock) -> báo lỗi; chỉ báo giá -> đánh dấu dòng thiếu hàng để giao diện hiển thị
    if (short && lock) {
      throw httpError(409, available > 0 ? `"${p.name}" chỉ còn ${available} sản phẩm có thể mua` : `"${p.name}" vừa hết hàng`);
    }
    subtotal += it.quantity * p.sale_price;
    weight += it.quantity * p.weight_grams;
    lines.push({ ...p, available, short, quantity: it.quantity, unit_price: p.sale_price });
  }
  const ship = province ? quoteShipping(province, weight) : null;
  if (province && !ship) throw httpError(400, 'Tỉnh/thành phố không hợp lệ');
  const rate = vatRate();
  const vat = Math.round(subtotal * rate);
  return {
    lines,
    subtotal,
    vat_rate: rate,
    vat_amount: vat,
    product_weight: weight,
    shipping: ship,
    grand_total: subtotal + vat + (ship?.fee || 0),
  };
}

/**
 * Bán tại quầy: tạo hóa đơn đã duyệt, đã thanh toán tiền mặt, trừ kho ngay (FEFO).
 * Nhân viên được sửa đơn giá; VAT tính như đơn online, không có phí ship.
 */
async function createPosOrder(conn, { items, customerName, note, userId }) {
  const lines = [];
  let total = 0;
  for (const it of mergeItems(items)) {
    const [[p]] = await conn.query('SELECT id, name, sale_price, cost_price, is_active FROM products WHERE id = ? FOR UPDATE', [it.product_id]);
    if (!p || !p.is_active) throw httpError(400, 'Sản phẩm không tồn tại hoặc đã ngừng kinh doanh');
    // bán tại quầy cũng không được lấy phần hàng đang giữ cho đơn online / khách đặt trước
    const available = await availableQty(conn, p.id);
    if (it.quantity > available) throw httpError(409, `"${p.name}" chỉ còn ${available} sản phẩm có thể bán`);
    const custom = it.unit_price !== undefined && it.unit_price !== '' && it.unit_price !== null;
    const price = custom ? Number(it.unit_price) : p.sale_price;
    if (!(price >= 0)) throw httpError(400, 'Đơn giá không hợp lệ');
    total += it.quantity * price;
    lines.push([p.id, it.quantity, price, p.cost_price]);
  }
  const rate = vatRate();
  const vat = Math.round(total * rate);
  const [r] = await conn.query(
    `INSERT INTO orders (code, source, status, customer_name, user_id, order_date, approved_at, total_amount,
                         vat_rate, vat_amount, grand_total, payment_method, payment_status, paid_at, note)
     VALUES (?, 'pos', 'approved', ?, ?, NOW(), NOW(), ?, ?, ?, ?, 'cash', 'paid', NOW(), ?)`,
    [genCode('HD'), customerName || 'Khách lẻ', userId, total, rate, vat, total + vat, note || null]
  );
  for (const l of lines) {
    await conn.query('INSERT INTO order_items (order_id, product_id, quantity, unit_price, unit_cost) VALUES (?, ?, ?, ?, ?)', [r.insertId, ...l]);
  }
  await fulfillOrder(conn, r.insertId);
  return r.insertId;
}

/**
 * Khách vãng lai đặt hàng online: tạo đơn "chờ thanh toán", GIỮ HÀNG trong PAYMENT_HOLD_MINUTES phút.
 * Kho chưa bị trừ – chỉ trừ khi nhân viên duyệt đơn đã thanh toán.
 */
async function createOnlineOrder(conn, { cart, customer, paymentMethod, holdMinutes, preorder }) {
  const [r] = await conn.query(
    `INSERT INTO orders (code, source, status, customer_name, email, phone, address, province, order_date,
                         total_amount, vat_rate, vat_amount, total_weight, shipping_zone, shipping_fee, grand_total,
                         payment_method, payment_status, expires_at, note)
     VALUES (?, 'online', 'pending', ?, ?, ?, ?, ?, NOW(), ?, ?, ?, ?, ?, ?, ?, ?, 'unpaid', DATE_ADD(NOW(), INTERVAL ? MINUTE), ?)`,
    [genCode('DH'), customer.name, customer.email, customer.phone, customer.address, customer.province,
      cart.subtotal, cart.vat_rate, cart.vat_amount, cart.shipping.weight, cart.shipping.zone, cart.shipping.fee, cart.grand_total,
      paymentMethod, holdMinutes, (preorder ? `[Đặt trước ${preorder.code}] ` : '') + (customer.note || '') || null]
  );
  for (const l of cart.lines) {
    await conn.query('INSERT INTO order_items (order_id, product_id, quantity, unit_price, unit_cost) VALUES (?, ?, ?, ?, ?)',
      [r.insertId, l.id, l.quantity, l.unit_price, l.cost_price]);
  }
  if (preorder) await conn.query("UPDATE preorders SET status = 'converted', order_id = ? WHERE id = ?", [r.insertId, preorder.id]);
  return r.insertId;
}

/**
 * Hủy đơn online CHƯA THANH TOÁN (quá hạn / khách bỏ / cổng thanh toán báo thất bại):
 * trả lại phần hàng đang giữ; nếu đơn được tạo từ phiếu đặt trước thì phiếu quay lại "hàng đã về".
 */
async function cancelUnpaidOrder(conn, orderId, reason) {
  const [[o]] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [orderId]);
  if (!o || o.status !== 'pending' || o.payment_status !== 'unpaid') return false;
  await conn.query("UPDATE orders SET status = 'cancelled', cancelled_at = NOW(), reject_reason = ? WHERE id = ?", [reason, o.id]);
  await conn.query("UPDATE preorders SET status = 'arrived', order_id = NULL WHERE order_id = ? AND status = 'converted'", [o.id]);
  return true;
}

/**
 * Hàng về / hàng được trả lại -> báo cho khách đặt trước.
 * Duyệt các phiếu đang chờ theo thứ tự đặt (ai đặt trước được báo trước), chỉ báo cho số phiếu
 * mà lượng hàng CÓ THỂ MUA đáp ứng đủ (hàng đã giữ cho đơn khác / phiếu khác không tính).
 * Trả về danh sách id phiếu vừa chuyển "hàng đã về" -> nơi gọi gửi email SAU KHI commit.
 */
async function markPreordersArrived(conn, productId) {
  let available = await availableQty(conn, productId);
  const [waiting] = await conn.query(
    "SELECT id, quantity FROM preorders WHERE product_id = ? AND status = 'waiting' ORDER BY created_at, id FOR UPDATE",
    [productId]
  );
  const arrived = [];
  for (const w of waiting) {
    if (w.quantity > available) break; // giữ đúng thứ tự: người đặt trước chưa đủ hàng thì người sau cũng chờ
    available -= w.quantity;
    await conn.query("UPDATE preorders SET status = 'arrived', arrived_at = NOW() WHERE id = ?", [w.id]);
    arrived.push(w.id);
  }
  return arrived;
}

/**
 * Tạo phiếu đặt trước. Chỉ cho đặt trước khi lượng hàng có thể mua KHÔNG đủ
 * (còn đủ hàng thì khách đặt hàng bình thường).
 */
async function createPreorder(conn, { productId, quantity, customerName, email, phone, note, createdBy }) {
  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty <= 0 || qty > 50) throw httpError(400, 'Số lượng đặt trước phải từ 1 đến 50');
  if (!String(customerName || '').trim()) throw httpError(400, 'Vui lòng nhập tên khách hàng');
  if (email && !isEmail(email)) throw httpError(400, 'Email không hợp lệ');
  if (!email && !phone) throw httpError(400, 'Cần email hoặc số điện thoại để báo khi hàng về');
  const [[p]] = await conn.query('SELECT id, is_active FROM products WHERE id = ? FOR UPDATE', [productId]);
  if (!p || !p.is_active) throw httpError(400, 'Sản phẩm không tồn tại');
  const available = await availableQty(conn, productId);
  if (available >= qty) throw httpError(400, `Sản phẩm đang còn ${available} – có thể đặt hàng ngay, không cần đặt trước`);
  const [r] = await conn.query(
    `INSERT INTO preorders (code, product_id, quantity, customer_name, email, phone, note, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [genCode('DT'), productId, qty, customerName.trim(), email || null, phone || null, note || null, createdBy || null]
  );
  return r.insertId;
}

const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || ''));

// Chạy 1 hàm trong transaction, tự commit/rollback/release
async function withTransaction(pool, fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

module.exports = {
  EXPIRY_CRITICAL_DAYS, EXPIRY_WARNING_DAYS, AVAILABLE_SQL, SELLABLE_SQL, RESERVED_SQL,
  httpError, genCode, isEmail, addBatch, sellableQty, availableQty, fulfillOrder, restoreOrder,
  priceCart, createPosOrder, createOnlineOrder, cancelUnpaidOrder,
  markPreordersArrived, createPreorder, withTransaction,
};
