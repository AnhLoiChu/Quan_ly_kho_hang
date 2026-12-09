const router = require('express').Router();
const pool = require('../config/db');
const {
  httpError, withTransaction, EXPIRY_CRITICAL_DAYS: CRITICAL_DAYS, EXPIRY_WARNING_DAYS: WARNING_DAYS,
} = require('../services/inventory');

const STATUS_SQL = `CASE
    WHEN b.expiry_date < CURDATE() THEN 'expired'
    WHEN DATEDIFF(b.expiry_date, CURDATE()) <= ${CRITICAL_DAYS} THEN 'critical'
    WHEN DATEDIFF(b.expiry_date, CURDATE()) <= ${WARNING_DAYS} THEN 'warning'
    ELSE 'ok' END`;

/**
 * GET /api/batches?status=expired|critical|warning|ok&search=&all=1
 *  Mặc định chỉ lấy lô còn hàng (remaining > 0), sắp xếp hạn gần nhất lên đầu (đúng thứ tự FEFO)
 */
router.get('/', async (req, res) => {
  const { status, search, all } = req.query;
  const where = all ? [] : ['b.remaining > 0'];
  const params = [];
  if (status) { where.push(`${STATUS_SQL} = ?`); params.push(status); }
  if (search) {
    where.push('(p.name LIKE ? OR p.sku LIKE ? OR b.batch_code LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  const [rows] = await pool.query(
    `SELECT b.*, p.sku, p.name AS product_name, p.unit, p.color_hex, p.collection,
            DATEDIFF(b.expiry_date, CURDATE()) AS days_left,
            ${STATUS_SQL} AS status,
            b.remaining * b.unit_cost AS remaining_value,
            u.full_name AS disposed_by_name
       FROM batches b
       JOIN products p ON p.id = b.product_id
       LEFT JOIN users u ON u.id = b.disposed_by
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY b.expiry_date, b.id
      LIMIT 1000`,
    params
  );
  res.json(rows);
});

// GET /api/batches/summary – số lô & giá trị hàng theo từng mức cảnh báo (cho Tổng quan)
router.get('/summary', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT ${STATUS_SQL} AS status, COUNT(*) AS batches, SUM(b.remaining) AS qty, SUM(b.remaining * b.unit_cost) AS value
       FROM batches b WHERE b.remaining > 0 GROUP BY status`
  );
  const [[loss]] = await pool.query(
    'SELECT COALESCE(SUM(disposed_qty * unit_cost), 0) AS disposed_value, COALESCE(SUM(disposed_qty), 0) AS disposed_qty FROM batches'
  );
  const empty = { batches: 0, qty: 0, value: 0 };
  const by = Object.fromEntries(['expired', 'critical', 'warning', 'ok'].map((k) => [k, { ...empty }]));
  for (const r of rows) by[r.status] = { batches: r.batches, qty: Number(r.qty), value: Number(r.value) };
  res.json({ thresholds: { critical: CRITICAL_DAYS, warning: WARNING_DAYS }, ...by, ...loss });
});

/**
 * POST /api/batches/:id/dispose { quantity, reason }
 * Hủy hàng (hết hạn / hỏng / thử màu): trừ khỏi lô và khỏi tồn kho, ghi lại ai hủy, lý do.
 * Giá trị hủy = SL × giá nhập của lô -> tính là tổn thất.
 */
router.post('/:id/dispose', async (req, res) => {
  const reason = String(req.body?.reason || '').trim() || 'Hết hạn sử dụng';
  await withTransaction(pool, async (conn) => {
    const [[b0]] = await conn.query('SELECT product_id FROM batches WHERE id = ?', [req.params.id]);
    if (!b0) throw httpError(404, 'Không tìm thấy lô hàng');
    await conn.query('SELECT id FROM products WHERE id = ? FOR UPDATE', [b0.product_id]); // khóa sản phẩm trước, giống thứ tự lúc bán
    const [[b]] = await conn.query('SELECT * FROM batches WHERE id = ? FOR UPDATE', [req.params.id]);
    const qty = req.body?.quantity ? Number(req.body.quantity) : b.remaining;
    if (!Number.isInteger(qty) || qty <= 0 || qty > b.remaining) throw httpError(400, `Số lượng hủy phải từ 1 đến ${b.remaining}`);
    await conn.query(
      `UPDATE batches SET remaining = remaining - ?, disposed_qty = disposed_qty + ?, disposed_at = NOW(),
              disposed_by = ?, dispose_reason = ? WHERE id = ?`,
      [qty, qty, req.user.id, reason, b.id]
    );
    await conn.query('UPDATE products SET stock = stock - ? WHERE id = ?', [qty, b.product_id]);
  });
  res.json({ ok: true });
});

module.exports = router;
