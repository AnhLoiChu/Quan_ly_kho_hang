const router = require('express').Router();
const pool = require('../config/db');
const { httpError, createPreorder, markPreordersArrived, withTransaction } = require('../services/inventory');
const { notifyPreordersArrived } = require('../services/orderPayments');
const mailer = require('../services/mailer');

// GET /api/preorders?status=waiting|arrived|converted|cancelled&search=
router.get('/', async (req, res) => {
  const { status, search } = req.query;
  const where = [];
  const params = [];
  if (status) { where.push('pr.status = ?'); params.push(status); }
  if (search) {
    where.push('(pr.code LIKE ? OR pr.customer_name LIKE ? OR pr.phone LIKE ? OR pr.email LIKE ? OR p.name LIKE ?)');
    params.push(...Array(5).fill(`%${search}%`));
  }
  const [rows] = await pool.query(
    `SELECT pr.*, p.sku, p.name AS product_name, p.unit, p.color_hex, p.stock,
            cb.full_name AS created_by_name,
            ct.full_name AS contacted_by_name, o.code AS order_code, o.status AS order_status
       FROM preorders pr
       JOIN products p ON p.id = pr.product_id
       LEFT JOIN users cb ON cb.id = pr.created_by
       LEFT JOIN users ct ON ct.id = pr.contacted_by
       LEFT JOIN orders o ON o.id = pr.order_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY FIELD(pr.status, 'arrived', 'waiting', 'converted', 'cancelled'), pr.created_at
      LIMIT 500`,
    params
  );
  res.json(rows);
});

// GET /api/preorders/demand – tổng nhu cầu đặt trước đang chờ theo sản phẩm (gợi ý nhập hàng)
router.get('/demand', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT p.id, p.sku, p.name, p.unit, p.color_hex, p.stock, p.cost_price,
            COUNT(*) AS preorder_count, SUM(pr.quantity) AS quantity
       FROM preorders pr JOIN products p ON p.id = pr.product_id
      WHERE pr.status = 'waiting'
      GROUP BY p.id ORDER BY quantity DESC`
  );
  res.json(rows);
});

// POST /api/preorders – nhân viên nhập hộ phiếu đặt trước cho khách gọi điện / đến quầy
router.post('/', async (req, res) => {
  const b = req.body || {};
  const id = await withTransaction(pool, (conn) =>
    createPreorder(conn, {
      productId: b.product_id, quantity: b.quantity, customerName: b.customer_name,
      email: b.email ? String(b.email).trim().toLowerCase() : null,
      phone: b.phone, note: b.note, createdBy: req.user.id,
    })
  );
  mailer.sendPreorderCreated(id).catch(() => {}); // có email thì gửi xác nhận
  res.status(201).json({ id });
});

// POST /api/preorders/:id/contacted – đánh dấu đã gọi điện báo khách hàng đã về
router.post('/:id/contacted', async (req, res) => {
  const [r] = await pool.query(
    "UPDATE preorders SET contacted_by = ?, contacted_at = NOW() WHERE id = ? AND status = 'arrived'",
    [req.user.id, req.params.id]
  );
  if (!r.affectedRows) throw httpError(400, 'Chỉ đánh dấu đã báo khách khi hàng đã về');
  res.json({ ok: true });
});

// POST /api/preorders/:id/cancel
router.post('/:id/cancel', async (req, res) => {
  const arrived = await withTransaction(pool, async (conn) => {
    const [[pre]] = await conn.query('SELECT * FROM preorders WHERE id = ? FOR UPDATE', [req.params.id]);
    if (!pre) throw httpError(404, 'Không tìm thấy phiếu đặt trước');
    if (!['waiting', 'arrived'].includes(pre.status)) throw httpError(400, 'Phiếu này không thể hủy');
    await conn.query("UPDATE preorders SET status = 'cancelled' WHERE id = ?", [pre.id]);
    // phiếu "đã về" bị hủy -> phần hàng giữ cho phiếu này được trả lại, báo tiếp cho người xếp hàng sau
    return pre.status === 'arrived' ? markPreordersArrived(conn, pre.product_id) : [];
  });
  await notifyPreordersArrived(arrived);
  res.json({ ok: true });
});

module.exports = router;
