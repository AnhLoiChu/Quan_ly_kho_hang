const router = require('express').Router();
const pool = require('../config/db');
const { requireAdmin } = require('../middleware/auth');
const { EXPIRY_CRITICAL_DAYS, EXPIRY_WARNING_DAYS } = require('../services/inventory');

// Lấy khoảng thời gian từ query; mặc định 30 ngày gần nhất
function range(q) {
  const today = new Date();
  const d30 = new Date(Date.now() - 29 * 86400000);
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
  return { from: isDate(q.from) ? q.from : fmt(d30), to: isDate(q.to) ? q.to : fmt(today) };
}

const FORMATS = { day: '%Y-%m-%d', week: '%x-W%v', month: '%Y-%m', year: '%Y' };

/**
 * GET /api/stats/summary?from=&to=
 * Doanh thu, giá vốn hàng bán (vốn), lợi nhuận gộp, số đơn, chi phí nhập hàng, giá trị tồn kho
 */
router.get('/summary', async (req, res) => {
  const { from, to } = range(req.query);
  const [[sales]] = await pool.query(
    `SELECT COUNT(*) AS order_count,
            COALESCE(SUM(total_amount), 0) AS revenue,
            COALESCE(SUM(total_cost), 0) AS cogs,
            COALESCE(SUM(total_amount - total_cost), 0) AS profit
       FROM orders WHERE status = 'approved' AND order_date >= ? AND order_date < DATE_ADD(?, INTERVAL 1 DAY)`,
    [from, to]
  );
  const [[qty]] = await pool.query(
    `SELECT COALESCE(SUM(oi.quantity), 0) AS items_sold
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.status = 'approved' AND o.order_date >= ? AND o.order_date < DATE_ADD(?, INTERVAL 1 DAY)`,
    [from, to]
  );
  const [[imp]] = await pool.query(
    `SELECT COALESCE(SUM(total_amount), 0) AS import_cost, COUNT(*) AS import_count
       FROM imports WHERE import_date >= ? AND import_date < DATE_ADD(?, INTERVAL 1 DAY)`,
    [from, to]
  );
  const [[inv]] = await pool.query(
    `SELECT COUNT(*) AS product_count,
            COALESCE(SUM(stock * cost_price), 0) AS inventory_value,
            SUM(stock <= 0) AS out_of_stock,
            SUM(stock > 0 AND stock <= min_stock) AS low_stock
       FROM products WHERE is_active = 1`
  );
  const margin = sales.revenue > 0 ? (sales.profit / sales.revenue) * 100 : 0;
  res.json({
    from, to,
    ...sales, ...qty, ...imp, ...inv,
    out_of_stock: Number(inv.out_of_stock) || 0,
    low_stock: Number(inv.low_stock) || 0,
    profit_margin: Math.round(margin * 100) / 100,
    avg_order_value: sales.order_count ? sales.revenue / sales.order_count : 0,
  });
});

/**
 * GET /api/stats/timeseries?from=&to=&groupBy=day|week|month|year
 * Chuỗi thời gian: doanh thu, giá vốn, lợi nhuận, chi phí nhập hàng
 */
router.get('/timeseries', async (req, res) => {
  const { from, to } = range(req.query);
  const groupBy = FORMATS[req.query.groupBy] ? req.query.groupBy : 'day';
  const fmt = FORMATS[groupBy];

  const [sales] = await pool.query(
    `SELECT DATE_FORMAT(order_date, ?) AS period,
            SUM(total_amount) AS revenue, SUM(total_cost) AS cogs,
            SUM(total_amount - total_cost) AS profit, COUNT(*) AS orders
       FROM orders WHERE status = 'approved' AND order_date >= ? AND order_date < DATE_ADD(?, INTERVAL 1 DAY)
      GROUP BY period ORDER BY period`,
    [fmt, from, to]
  );
  const [imps] = await pool.query(
    `SELECT DATE_FORMAT(import_date, ?) AS period, SUM(total_amount) AS import_cost
       FROM imports WHERE import_date >= ? AND import_date < DATE_ADD(?, INTERVAL 1 DAY)
      GROUP BY period ORDER BY period`,
    [fmt, from, to]
  );

  const map = new Map();
  const empty = (period) => ({ period, revenue: 0, cogs: 0, profit: 0, orders: 0, import_cost: 0 });
  // Với nhóm theo ngày: điền đủ các ngày không có giao dịch để biểu đồ liền mạch
  if (groupBy === 'day') {
    for (let d = new Date(from + 'T00:00:00'); d <= new Date(to + 'T00:00:00'); d.setDate(d.getDate() + 1)) {
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      map.set(k, empty(k));
    }
  }
  for (const r of sales) map.set(r.period, { ...(map.get(r.period) || empty(r.period)), ...r });
  for (const r of imps) map.set(r.period, { ...(map.get(r.period) || empty(r.period)), import_cost: r.import_cost });
  res.json([...map.values()].sort((a, b) => a.period.localeCompare(b.period)));
});

/**
 * GET /api/stats/top-products?from=&to=&limit=10&sort=revenue|quantity|profit
 */
router.get('/top-products', async (req, res) => {
  const { from, to } = range(req.query);
  const limit = Math.min(Number(req.query.limit) || 10, 100);
  const sort = ['revenue', 'quantity', 'profit'].includes(req.query.sort) ? req.query.sort : 'revenue';
  const [rows] = await pool.query(
    `SELECT p.id, p.sku, p.name, p.unit, p.stock,
            SUM(oi.quantity) AS quantity,
            SUM(oi.quantity * oi.unit_price) AS revenue,
            SUM(oi.quantity * oi.unit_cost) AS cogs,
            SUM(oi.quantity * (oi.unit_price - oi.unit_cost)) AS profit
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       JOIN products p ON p.id = oi.product_id
      WHERE o.status = 'approved' AND o.order_date >= ? AND o.order_date < DATE_ADD(?, INTERVAL 1 DAY)
      GROUP BY p.id, p.sku, p.name, p.unit, p.stock
      ORDER BY ${sort} DESC
      LIMIT ?`,
    [from, to, limit]
  );
  res.json(rows);
});

/**
 * GET /api/stats/by-category?from=&to=
 */
router.get('/by-category', async (req, res) => {
  const { from, to } = range(req.query);
  const [rows] = await pool.query(
    `SELECT COALESCE(c.name, 'Chưa phân loại') AS category,
            SUM(oi.quantity) AS quantity,
            SUM(oi.quantity * oi.unit_price) AS revenue,
            SUM(oi.quantity * (oi.unit_price - oi.unit_cost)) AS profit
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       JOIN products p ON p.id = oi.product_id
       LEFT JOIN categories c ON c.id = p.category_id
      WHERE o.status = 'approved' AND o.order_date >= ? AND o.order_date < DATE_ADD(?, INTERVAL 1 DAY)
      GROUP BY category ORDER BY revenue DESC`,
    [from, to]
  );
  res.json(rows);
});

/**
 * GET /api/stats/by-attribute?dim=color_family|collection&from=&to=
 * Phân tích theo TÔNG MÀU hoặc BỘ SƯU TẬP:
 *   - bán được bao nhiêu, doanh thu, lợi nhuận, % doanh thu
 *   - tồn kho còn hạn + giá trị tồn
 *   - số ngày tồn = tồn kho / bán TB mỗi ngày  -> cao = "tồn nhiều", bán chậm
 *   - lượng khách đang đặt trước
 */
const DIMS = { color_family: "COALESCE(p.color_family, 'Chưa phân loại')", collection: "COALESCE(p.collection, 'Khác')" };
router.get('/by-attribute', async (req, res) => {
  const { from, to } = range(req.query);
  const dim = DIMS[req.query.dim] ? req.query.dim : 'color_family';
  const expr = DIMS[dim];
  const days = Math.round((new Date(to) - new Date(from)) / 86400000) + 1;

  const [sales] = await pool.query(
    `SELECT ${expr} AS grp, SUM(oi.quantity) AS quantity,
            SUM(oi.quantity * oi.unit_price) AS revenue,
            SUM(oi.quantity * (oi.unit_price - oi.unit_cost)) AS profit
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       JOIN products p ON p.id = oi.product_id
      WHERE o.status = 'approved' AND o.order_date >= ? AND o.order_date < DATE_ADD(?, INTERVAL 1 DAY)
      GROUP BY grp`,
    [from, to]
  );
  const [stock] = await pool.query(
    `SELECT ${expr} AS grp, COUNT(DISTINCT p.id) AS sku_count, MIN(p.color_hex) AS sample_hex,
            COALESCE(SUM(b.remaining), 0) AS stock,
            COALESCE(SUM(b.remaining * b.unit_cost), 0) AS stock_value
       FROM products p
       LEFT JOIN batches b ON b.product_id = p.id AND b.remaining > 0 AND b.expiry_date >= CURDATE()
      WHERE p.is_active = 1
      GROUP BY grp`
  );
  const [pre] = await pool.query(
    `SELECT ${expr} AS grp, SUM(pr.quantity) AS preorder_qty
       FROM preorders pr JOIN products p ON p.id = pr.product_id
      WHERE pr.status = 'waiting' GROUP BY grp`
  );

  const totalRevenue = sales.reduce((s, r) => s + Number(r.revenue), 0);
  const rows = stock.map((st) => {
    const sl = sales.find((r) => r.grp === st.grp) || {};
    const quantity = Number(sl.quantity) || 0;
    const avgDaily = quantity / days;
    return {
      name: st.grp,
      sample_hex: st.sample_hex,
      sku_count: st.sku_count,
      quantity,
      revenue: Number(sl.revenue) || 0,
      profit: Number(sl.profit) || 0,
      revenue_share: totalRevenue ? Math.round((Number(sl.revenue || 0) / totalRevenue) * 1000) / 10 : 0,
      stock: Number(st.stock),
      stock_value: Number(st.stock_value),
      avg_daily: Math.round(avgDaily * 100) / 100,
      days_of_cover: avgDaily > 0 ? Math.round(Number(st.stock) / avgDaily) : null, // null = không bán được
      preorder_qty: Number(pre.find((r) => r.grp === st.grp)?.preorder_qty) || 0,
    };
  });
  rows.sort((a, b) => b.quantity - a.quantity);

  // Câu nhận xét tự động: nhóm bán chạy nhất & nhóm tồn nhiều nhất
  const best = rows[0];
  const slow = [...rows].filter((r) => r.stock > 0).sort((a, b) => (b.days_of_cover ?? 1e9) - (a.days_of_cover ?? 1e9))[0];
  res.json({ from, to, days, dim, rows, best: best?.quantity ? best.name : null, slowest: slow?.name || null });
});

/**
 * GET /api/stats/approvals?from=&to=   (CHỈ ADMIN)
 * Admin theo dõi nhân viên nào duyệt / từ chối đơn online nào, xử lý nhanh hay chậm.
 */
router.get('/approvals', requireAdmin, async (req, res) => {
  const { from, to } = range(req.query);
  const [staff] = await pool.query(
    `SELECT u.id, u.full_name, u.username,
            COALESCE(SUM(o.source = 'online' AND o.status IN ('approved','cancelled')), 0) AS approved,
            COALESCE(SUM(o.source = 'online' AND o.status = 'rejected'), 0) AS rejected,
            COALESCE(SUM(CASE WHEN o.source = 'online' AND o.status = 'approved' THEN o.total_amount END), 0) AS approved_value,
            AVG(CASE WHEN o.source = 'online' THEN TIMESTAMPDIFF(MINUTE, COALESCE(o.paid_at, o.order_date), o.approved_at) END) AS avg_minutes
       FROM users u
       LEFT JOIN orders o ON o.approved_by = u.id AND o.approved_at >= ? AND o.approved_at < DATE_ADD(?, INTERVAL 1 DAY)
      WHERE u.role = 'staff'
      GROUP BY u.id, u.full_name, u.username
      ORDER BY approved DESC`,
    [from, to]
  );
  // Doanh số bán tại quầy của từng nhân viên (để admin so sánh khối lượng công việc)
  const [pos] = await pool.query(
    `SELECT user_id, COUNT(*) AS pos_orders, SUM(total_amount) AS pos_revenue
       FROM orders
      WHERE source = 'pos' AND status = 'approved' AND order_date >= ? AND order_date < DATE_ADD(?, INTERVAL 1 DAY)
      GROUP BY user_id`,
    [from, to]
  );
  for (const s of staff) {
    const p = pos.find((x) => x.user_id === s.id);
    s.pos_orders = p?.pos_orders || 0;
    s.pos_revenue = Number(p?.pos_revenue) || 0;
    s.avg_minutes = s.avg_minutes === null ? null : Math.round(Number(s.avg_minutes));
  }
  const [history] = await pool.query(
    `SELECT o.id, o.code, o.customer_name, o.status, o.total_amount, o.order_date, o.approved_at, o.reject_reason,
            TIMESTAMPDIFF(MINUTE, COALESCE(o.paid_at, o.order_date), o.approved_at) AS minutes,
            u.full_name AS approver_name, c.full_name AS canceller_name
       FROM orders o
       JOIN users u ON u.id = o.approved_by
       LEFT JOIN users c ON c.id = o.cancelled_by
      WHERE o.source = 'online' AND o.approved_at >= ? AND o.approved_at < DATE_ADD(?, INTERVAL 1 DAY)
      ORDER BY o.approved_at DESC LIMIT 300`,
    [from, to]
  );
  const [[pending]] = await pool.query(
    `SELECT COUNT(*) AS count, MIN(paid_at) AS oldest FROM orders WHERE status = 'pending' AND payment_status = 'paid'`
  );
  res.json({ from, to, staff, history, pending });
});

/**
 * GET /api/stats/alerts – số liệu cảnh báo cho menu & trang Tổng quan
 */
router.get('/alerts', async (req, res) => {
  const [[o]] = await pool.query(
    `SELECT COALESCE(SUM(payment_status = 'paid'), 0) AS pending_orders,
            MIN(IF(payment_status = 'paid', paid_at, NULL)) AS oldest_pending,
            COALESCE(SUM(payment_status = 'unpaid'), 0) AS unpaid_orders
       FROM orders WHERE status = 'pending'`
  );
  const [[r]] = await pool.query("SELECT COUNT(*) AS refund_pending FROM orders WHERE payment_status = 'refund_pending'");
  const [[p]] = await pool.query(
    `SELECT COALESCE(SUM(status = 'waiting'), 0) AS waiting_preorders,
            COALESCE(SUM(status = 'arrived'), 0) AS arrived_preorders,
            COALESCE(SUM(status = 'arrived' AND email IS NULL AND contacted_at IS NULL), 0) AS need_call
       FROM preorders`
  );
  const [[b]] = await pool.query(
    `SELECT COALESCE(SUM(expiry_date < CURDATE()), 0) AS expired_batches,
            COALESCE(SUM(expiry_date >= CURDATE() AND DATEDIFF(expiry_date, CURDATE()) <= ?), 0) AS critical_batches,
            COALESCE(SUM(DATEDIFF(expiry_date, CURDATE()) BETWEEN ? + 1 AND ?), 0) AS warning_batches
       FROM batches WHERE remaining > 0`,
    [EXPIRY_CRITICAL_DAYS, EXPIRY_CRITICAL_DAYS, EXPIRY_WARNING_DAYS]
  );
  const num = (x) => Number(x) || 0;
  res.json({
    pending_orders: num(o.pending_orders), oldest_pending: o.oldest_pending,
    unpaid_orders: num(o.unpaid_orders), refund_pending: num(r.refund_pending),
    waiting_preorders: num(p.waiting_preorders), arrived_preorders: num(p.arrived_preorders), need_call: num(p.need_call),
    expired_batches: num(b.expired_batches), critical_batches: num(b.critical_batches), warning_batches: num(b.warning_batches),
    thresholds: { critical: EXPIRY_CRITICAL_DAYS, warning: EXPIRY_WARNING_DAYS },
  });
});

module.exports = router;
