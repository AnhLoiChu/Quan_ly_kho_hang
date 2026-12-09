const router = require('express').Router();
const pool = require('../config/db');
const { genCode, addBatch, markPreordersArrived, withTransaction } = require('../services/inventory');
const { notifyPreordersArrived } = require('../services/orderPayments');

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(new Date(s));

// GET /api/imports?from=YYYY-MM-DD&to=YYYY-MM-DD
router.get('/', async (req, res) => {
  const { from, to } = req.query;
  const where = [];
  const params = [];
  if (from) { where.push('i.import_date >= ?'); params.push(from); }
  if (to) { where.push('i.import_date < DATE_ADD(?, INTERVAL 1 DAY)'); params.push(to); }
  const [rows] = await pool.query(
    `SELECT i.*, s.name AS supplier_name, u.full_name AS user_name,
            (SELECT COUNT(*) FROM import_items ii WHERE ii.import_id = i.id) AS item_count
       FROM imports i
       LEFT JOIN suppliers s ON s.id = i.supplier_id
       LEFT JOIN users u ON u.id = i.user_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY i.import_date DESC LIMIT 500`,
    params
  );
  res.json(rows);
});

router.get('/:id', async (req, res) => {
  const [[header]] = await pool.query(
    `SELECT i.*, s.name AS supplier_name FROM imports i LEFT JOIN suppliers s ON s.id = i.supplier_id WHERE i.id = ?`,
    [req.params.id]
  );
  if (!header) return res.status(404).json({ message: 'Không tìm thấy phiếu nhập' });
  const [items] = await pool.query(
    `SELECT ii.*, p.sku, p.name AS product_name, p.unit, b.batch_code, b.expiry_date, b.remaining
       FROM import_items ii
       JOIN products p ON p.id = ii.product_id
       LEFT JOIN batches b ON b.import_item_id = ii.id
      WHERE ii.import_id = ?`,
    [req.params.id]
  );
  res.json({ ...header, items });
});

/**
 * POST /api/imports  { supplier_id, note, items: [{product_id, quantity, unit_cost, batch_code, expiry_date}] }
 * - Mỗi dòng tạo 1 LÔ hàng (số lô + hạn sử dụng); để trống số lô thì tự sinh
 * - Tăng tồn kho
 * - Hàng về -> tự báo cho khách đã đặt trước sản phẩm đó
 * - Cập nhật giá vốn bình quân gia quyền:
 *     giá_vốn_mới = (tồn_cũ * giá_vốn_cũ + SL_nhập * giá_nhập) / (tồn_cũ + SL_nhập)
 */
router.post('/', async (req, res) => {
  const { supplier_id, note, items } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ message: 'Phiếu nhập chưa có sản phẩm' });
  for (const it of items) {
    if (!it.product_id || !(Number(it.quantity) > 0) || !(Number(it.unit_cost) >= 0)) {
      return res.status(400).json({ message: 'Số lượng và giá nhập không hợp lệ' });
    }
    if (!isDate(it.expiry_date)) return res.status(400).json({ message: 'Vui lòng nhập hạn sử dụng cho từng dòng hàng' });
    if (new Date(it.expiry_date) <= new Date()) return res.status(400).json({ message: 'Không nhập hàng đã hết hạn sử dụng' });
  }

  const result = await withTransaction(pool, async (conn) => {
    const code = genCode('PN');
    const total = items.reduce((s, it) => s + Number(it.quantity) * Number(it.unit_cost), 0);
    const [r] = await conn.query(
      `INSERT INTO imports (code, supplier_id, user_id, import_date, total_amount, note) VALUES (?, ?, ?, NOW(), ?, ?)`,
      [code, supplier_id || null, req.user.id, total, note || null]
    );
    for (const [idx, it] of items.entries()) {
      const qty = Number(it.quantity);
      const cost = Number(it.unit_cost);
      const [[p]] = await conn.query('SELECT stock, cost_price FROM products WHERE id = ? FOR UPDATE', [it.product_id]);
      if (!p) throw Object.assign(new Error('Sản phẩm không tồn tại'), { status: 400 });
      const oldStock = Math.max(p.stock, 0);
      const newCost = (oldStock * p.cost_price + qty * cost) / (oldStock + qty);
      const [ii] = await conn.query('INSERT INTO import_items (import_id, product_id, quantity, unit_cost) VALUES (?, ?, ?, ?)', [r.insertId, it.product_id, qty, cost]);
      await addBatch(conn, {
        productId: it.product_id,
        importItemId: ii.insertId,
        batchCode: String(it.batch_code || '').trim() || `${code}-${idx + 1}`,
        expiryDate: it.expiry_date,
        quantity: qty,
        unitCost: cost,
      });
      await conn.query('UPDATE products SET stock = stock + ?, cost_price = ? WHERE id = ?', [qty, newCost.toFixed(2), it.product_id]);
    }
    // Báo hàng về cho khách đặt trước
    const arrived = [];
    const pids = [...new Set(items.map((it) => Number(it.product_id)))].sort((a, b) => a - b);
    for (const pid of pids) arrived.push(...(await markPreordersArrived(conn, pid)));
    return { id: r.insertId, arrived };
  });
  await notifyPreordersArrived(result.arrived); // gửi email "hàng đã về" SAU khi commit
  res.status(201).json({ id: result.id, preorders_notified: result.arrived.length });
});

module.exports = router;
