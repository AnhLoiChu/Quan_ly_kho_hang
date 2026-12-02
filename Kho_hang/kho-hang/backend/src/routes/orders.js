const router = require('express').Router();
const pool = require('../config/db');
const { requireRole } = require('../middleware/auth');
const { httpError, createPosOrder, fulfillOrder, restoreOrder, withTransaction } = require('../services/inventory');
const { refundPayment } = require('../services/payment');
const { notifyPreordersArrived } = require('../services/orderPayments');
const { findProvince, ZONES } = require('../services/shipping');
const mailer = require('../services/mailer');

// GET /api/orders?from=&to=&search=&status=&payment_status=&source=pos|online
//  - Đơn CHỜ DUYỆT luôn hiện đủ (không lọc theo ngày) để nhân viên không bỏ sót
router.get('/', async (req, res) => {
  const { from, to, search, status, source, payment_status } = req.query;
  const where = [];
  const params = [];
  if (status) { where.push('o.status = ?'); params.push(status); }
  if (payment_status) { where.push('o.payment_status = ?'); params.push(payment_status); }
  if (status !== 'pending') {
    if (from) { where.push('o.order_date >= ?'); params.push(from); }
    if (to) { where.push('o.order_date < DATE_ADD(?, INTERVAL 1 DAY)'); params.push(to); }
  }
  if (source) { where.push('o.source = ?'); params.push(source); }
  if (search) {
    where.push('(o.code LIKE ? OR o.customer_name LIKE ? OR o.phone LIKE ? OR o.email LIKE ?)');
    params.push(...Array(4).fill(`%${search}%`));
  }
  const [rows] = await pool.query(
    `SELECT o.*, o.total_amount - o.total_cost AS profit,
            u.full_name AS user_name, a.full_name AS approver_name,
            (SELECT SUM(quantity) FROM order_items oi WHERE oi.order_id = o.id) AS total_qty
       FROM orders o
       LEFT JOIN users u ON u.id = o.user_id
       LEFT JOIN users a ON a.id = o.approved_by
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY o.order_date DESC LIMIT 500`,
    params
  );
  for (const r of rows) r.province_name = findProvince(r.province)?.name || null;
  res.json(rows);
});

// Chi tiết đơn: kèm lô đã xuất (đơn đã duyệt) hoặc lượng còn bán được (đơn chờ duyệt) + email đã gửi
router.get('/:id', async (req, res) => {
  const [[header]] = await pool.query(
    `SELECT o.*, o.total_amount - o.total_cost AS profit,
            u.full_name AS user_name, a.full_name AS approver_name, c.full_name AS canceller_name
       FROM orders o
       LEFT JOIN users u ON u.id = o.user_id
       LEFT JOIN users a ON a.id = o.approved_by
       LEFT JOIN users c ON c.id = o.cancelled_by
      WHERE o.id = ?`,
    [req.params.id]
  );
  if (!header) return res.status(404).json({ message: 'Không tìm thấy đơn hàng' });
  const [items] = await pool.query(
    `SELECT oi.*, p.sku, p.name AS product_name, p.unit, p.color_hex, p.weight_grams,
            (SELECT COALESCE(SUM(b.remaining), 0) FROM batches b
              WHERE b.product_id = oi.product_id AND b.remaining > 0 AND b.expiry_date >= CURDATE()) AS sellable
       FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?`,
    [req.params.id]
  );
  const [lots] = await pool.query(
    `SELECT oib.order_item_id, oib.quantity, b.batch_code, b.expiry_date
       FROM order_item_batches oib
       JOIN order_items oi ON oi.id = oib.order_item_id
       JOIN batches b ON b.id = oib.batch_id
      WHERE oi.order_id = ?`,
    [req.params.id]
  );
  for (const it of items) it.batches = lots.filter((l) => l.order_item_id === it.id);
  const [emails] = await pool.query('SELECT id, subject, kind, status, preview_url, created_at FROM email_logs WHERE order_id = ? ORDER BY id', [header.id]);
  res.json({
    ...header,
    province_name: findProvince(header.province)?.name || null,
    shipping_zone_label: ZONES[header.shipping_zone]?.label || null,
    items, emails,
  });
});

/**
 * POST /api/orders  { customer_name, note, items: [{product_id, quantity, unit_price}] }
 * Bán tại quầy: hóa đơn đã duyệt, thu tiền mặt, trừ kho ngay theo FEFO
 */
router.post('/', async (req, res) => {
  const { customer_name, note, items } = req.body || {};
  const id = await withTransaction(pool, (conn) =>
    createPosOrder(conn, { items, customerName: customer_name, note, userId: req.user.id })
  );
  res.status(201).json({ id });
});

// Khóa đơn để đổi trạng thái (tránh 2 nhân viên cùng xử lý 1 đơn)
async function lockOrder(conn, id) {
  const [[o]] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [id]);
  if (!o) throw httpError(404, 'Không tìm thấy đơn hàng');
  return o;
}

/**
 * POST /api/orders/:id/approve – CHỈ NHÂN VIÊN (staff) duyệt đơn online ĐÃ THANH TOÁN.
 * Lúc duyệt mới trừ kho (FEFO) và chốt giá vốn; ghi lại ai duyệt, lúc nào; email báo khách.
 */
router.post('/:id/approve', requireRole('staff'), async (req, res) => {
  const id = await withTransaction(pool, async (conn) => {
    const o = await lockOrder(conn, req.params.id);
    if (o.status !== 'pending') throw httpError(400, 'Đơn này không còn ở trạng thái chờ duyệt');
    if (o.payment_status !== 'paid') throw httpError(400, 'Khách chưa thanh toán – chưa thể duyệt đơn');
    await fulfillOrder(conn, o.id); // thiếu hàng -> lỗi 400, rollback toàn bộ
    await conn.query("UPDATE orders SET status = 'approved', approved_by = ?, approved_at = NOW() WHERE id = ?", [req.user.id, o.id]);
    return o.id;
  });
  await mailer.sendOrderApproved(id); // gửi SAU khi commit
  res.json({ ok: true });
});

/**
 * POST /api/orders/:id/reject { reason } – CHỈ NHÂN VIÊN.
 * Đơn chờ duyệt chưa trừ kho nên không đụng tới kho; khách đã trả tiền -> hoàn tiền qua cổng thanh toán.
 */
router.post('/:id/reject', requireRole('staff'), async (req, res) => {
  const reason = String(req.body?.reason || '').trim();
  if (!reason) throw httpError(400, 'Vui lòng nhập lý do từ chối');
  const o = await withTransaction(pool, async (conn) => {
    const o = await lockOrder(conn, req.params.id);
    if (o.status !== 'pending') throw httpError(400, 'Đơn này không còn ở trạng thái chờ duyệt');
    if (o.payment_status !== 'paid') throw httpError(400, 'Đơn chưa thanh toán sẽ tự hủy khi hết hạn giữ hàng');
    await conn.query(
      "UPDATE orders SET status = 'rejected', approved_by = ?, approved_at = NOW(), reject_reason = ? WHERE id = ?",
      [req.user.id, reason, o.id]
    );
    return o;
  });
  await afterCancel(o, reason, []);
  res.json({ ok: true });
});

// POST /api/orders/:id/cancel { reason } – hủy đơn đã duyệt (hoàn kho về đúng lô) hoặc đơn đang chờ
router.post('/:id/cancel', async (req, res) => {
  const reason = String(req.body?.reason || '').trim() || 'Cửa hàng hủy đơn';
  const { o, arrived } = await withTransaction(pool, async (conn) => {
    const o = await lockOrder(conn, req.params.id);
    if (!['pending', 'approved'].includes(o.status)) throw httpError(400, 'Đơn đã bị hủy/từ chối trước đó');
    const arrived = o.status === 'approved' ? await restoreOrder(conn, o.id) : [];
    await conn.query(
      "UPDATE orders SET status = 'cancelled', cancelled_by = ?, cancelled_at = NOW(), reject_reason = ? WHERE id = ?",
      [req.user.id, reason, o.id]
    );
    // đơn từ phiếu đặt trước chưa thanh toán -> trả phiếu về "hàng đã về"
    if (o.payment_status === 'unpaid') {
      await conn.query("UPDATE preorders SET status = 'arrived', order_id = NULL WHERE order_id = ? AND status = 'converted'", [o.id]);
    }
    return { o, arrived };
  });
  await afterCancel(o, reason, arrived);
  res.json({ ok: true });
});

// Sau khi từ chối/hủy: hoàn tiền (gọi cổng thanh toán – ngoài transaction), email khách, báo khách đặt trước
async function afterCancel(o, reason, arrivedPreorders) {
  if (o.payment_status === 'paid') {
    const st = await refundPayment(o);
    await pool.query('UPDATE orders SET payment_status = ? WHERE id = ?', [st, o.id]);
  }
  if (o.source === 'online') await mailer.sendOrderRejected(o.id, reason);
  await notifyPreordersArrived(arrivedPreorders);
}

// POST /api/orders/:id/refunded – đánh dấu đã hoàn tiền thủ công (khi cổng thanh toán hoàn tiền lỗi)
router.post('/:id/refunded', async (req, res) => {
  const [r] = await pool.query("UPDATE orders SET payment_status = 'refunded' WHERE id = ? AND payment_status = 'refund_pending'", [req.params.id]);
  if (!r.affectedRows) throw httpError(400, 'Đơn không ở trạng thái chờ hoàn tiền');
  res.json({ ok: true });
});

module.exports = router;
