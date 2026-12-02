/**
 * =====================================================================
 *  THUẬT TOÁN ĐỀ XUẤT NHẬP HÀNG
 * =====================================================================
 *  Đầu vào: lịch sử bán hàng N ngày gần nhất (chỉ đơn ĐÃ DUYỆT, không tính hôm nay),
 *  tồn kho CÒN HẠN SỬ DỤNG (hàng hết hạn không bán được nên không tính),
 *  số lượng khách đang đặt trước (P), thời gian chờ hàng về (lead time L).
 *
 *  1. Nhu cầu trung bình/ngày        : μ = tổng bán N ngày / N
 *  2. Độ lệch chuẩn nhu cầu/ngày      : σ
 *  3. Nhu cầu 7 ngày gần nhất         : μ7
 *  4. Dự báo nhu cầu (trung bình có trọng số, ưu tiên dữ liệu gần):
 *         D = 0.6 * μ7 + 0.4 * μ
 *     (nếu đang hết hàng: D = max(μ, công thức trên) vì doanh số gần đây bị
 *      kéo xuống do không có hàng để bán)
 *  5. Xu hướng                        : (μ7 - μ) / μ  (%)
 *  6. Tồn kho an toàn (Safety Stock)  : SS = z * σ * √L
 *         z = 1.28 / 1.65 / 2.33 ứng với mức phục vụ 90% / 95% / 99%
 *  7. Điểm đặt hàng lại (ROP)         : ROP = D * L + SS
 *  8. Số ngày còn bán được            : DoC = tồn kho / D
 *  9. Số lượng đề xuất nhập           : Q = D * (L + R) + SS - tồn kho
 *         R = chu kỳ xem xét (số ngày muốn đủ hàng sau khi hàng về)
 *     Cộng thêm hàng khách đã đặt trước: Q = Q + P  (phần này luôn cần nhập,
 *     kể cả khi trạng thái "đủ hàng", vì đã có khách chờ mua)
 * 10. Phân loại ABC theo doanh thu: A (80% doanh thu đầu), B (15%), C (5%)
 *
 *  Trạng thái:
 *   - out       : Hết hàng
 *   - critical  : Tồn ≤ ROP hoặc ≤ tồn tối thiểu → cần nhập ngay
 *   - warning   : Số ngày còn bán ≤ L + R → nên nhập trong kỳ tới
 *   - overstock : Không bán được hoặc tồn > 90 ngày bán → không nên nhập
 *   - ok        : Đủ hàng
 * =====================================================================
 */
const pool = require('../config/db');

const Z_TABLE = { 0.9: 1.28, 0.95: 1.65, 0.99: 2.33 };
const RECENT_DAYS = 7;
const OVERSTOCK_DAYS = 90;

const STATUS = {
  out: { label: 'Hết hàng', score: 100 },
  critical: { label: 'Sắp hết – nhập ngay', score: 80 },
  warning: { label: 'Nên nhập sớm', score: 50 },
  ok: { label: 'Đủ hàng', score: 10 },
  overstock: { label: 'Bán chậm – hạn chế nhập', score: 0 },
};

const round = (n, d = 2) => (n === null || !isFinite(n) ? null : Math.round(n * 10 ** d) / 10 ** d);
const mean = (arr) => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : 0);
const stdDev = (arr) => {
  const m = mean(arr);
  return Math.sqrt(mean(arr.map((x) => (x - m) ** 2)));
};

async function getRecommendations({ windowDays = 30, reviewDays = 14, serviceLevel = 0.95 } = {}) {
  const z = Z_TABLE[serviceLevel] ?? 1.65;

  const [products] = await pool.query(
    `SELECT p.id, p.sku, p.name, p.unit, p.min_stock, p.lead_time_days, p.cost_price, p.sale_price,
            p.supplier_id, c.name AS category_name, s.name AS supplier_name,
            -- tồn kho còn hạn sử dụng (lô hết hạn không bán được)
            (SELECT COALESCE(SUM(b.remaining), 0) FROM batches b
              WHERE b.product_id = p.id AND b.remaining > 0 AND b.expiry_date >= CURDATE()) AS stock,
            -- số lượng khách đang đặt trước chờ hàng về
            (SELECT COALESCE(SUM(pr.quantity), 0) FROM preorders pr
              WHERE pr.product_id = p.id AND pr.status = 'waiting') AS preorder_qty
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN suppliers s ON s.id = p.supplier_id
      WHERE p.is_active = 1`
  );
  for (const p of products) p.stock = Number(p.stock);

  // Doanh số theo từng ngày của từng sản phẩm trong cửa sổ N ngày (bỏ hôm nay vì chưa hết ngày)
  const [sales] = await pool.query(
    `SELECT oi.product_id,
            DATEDIFF(CURDATE(), DATE(o.order_date)) AS days_ago,
            SUM(oi.quantity) AS qty,
            SUM(oi.quantity * oi.unit_price) AS revenue
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.status = 'approved' AND o.order_date >= DATE_SUB(CURDATE(), INTERVAL ? DAY) AND o.order_date < CURDATE()
      GROUP BY oi.product_id, days_ago`,
    [windowDays]
  );

  const hist = new Map(); // product_id -> { daily: [ngày hôm qua, hôm kia, ...], revenue }
  for (const p of products) hist.set(p.id, { daily: Array(windowDays).fill(0), revenue: 0 });
  for (const r of sales) {
    const h = hist.get(r.product_id);
    const idx = Number(r.days_ago) - 1;
    if (!h || idx < 0 || idx >= windowDays) continue;
    h.daily[idx] += Number(r.qty);
    h.revenue += Number(r.revenue);
  }

  // Phân loại ABC theo doanh thu
  const totalRevenue = [...hist.values()].reduce((s, h) => s + h.revenue, 0);
  const abc = new Map();
  let cum = 0;
  [...products]
    .sort((a, b) => hist.get(b.id).revenue - hist.get(a.id).revenue)
    .forEach((p) => {
      const rev = hist.get(p.id).revenue;
      const before = totalRevenue ? cum / totalRevenue : 1;
      cum += rev;
      abc.set(p.id, rev <= 0 ? 'C' : before < 0.8 ? 'A' : before < 0.95 ? 'B' : 'C');
    });

  const today = new Date();
  const items = products.map((p) => {
    const { daily, revenue } = hist.get(p.id);
    const L = Math.max(Number(p.lead_time_days) || 7, 1);
    const R = reviewDays;
    const mu = mean(daily);
    const sigma = stdDev(daily);
    const muRecent = mean(daily.slice(0, RECENT_DAYS));
    // Hết hàng => doanh số gần đây thấp do KHÔNG CÓ HÀNG để bán, không phải do nhu cầu giảm
    //   -> dùng trung bình cả kỳ thay cho trung bình có trọng số, bỏ qua xu hướng
    const stockedOut = p.stock <= 0;
    const forecast = stockedOut ? Math.max(mu, 0.6 * muRecent + 0.4 * mu) : 0.6 * muRecent + 0.4 * mu;
    const trendPct = !stockedOut && mu > 0 ? ((muRecent - mu) / mu) * 100 : null;

    const safetyStock = Math.ceil(z * sigma * Math.sqrt(L));
    const reorderPoint = Math.ceil(forecast * L + safetyStock);
    const daysOfCover = forecast > 0 ? p.stock / forecast : null; // null = không xác định (không bán được)
    let suggested = Math.max(0, Math.ceil(forecast * (L + R) + safetyStock - p.stock));

    let status;
    if (p.stock <= 0) status = 'out';
    else if (p.stock <= reorderPoint || p.stock <= p.min_stock) status = 'critical';
    else if (daysOfCover !== null && daysOfCover <= L + R) status = 'warning';
    else if (forecast === 0 || (daysOfCover !== null && daysOfCover > OVERSTOCK_DAYS)) status = 'overstock';
    else status = 'ok';

    // Chính sách (s, S): chỉ đặt hàng khi đã chạm ngưỡng
    if (status === 'ok' || status === 'overstock') suggested = 0;
    // Đảm bảo tối thiểu đạt mức tồn tối thiểu
    if (status === 'out' || status === 'critical') suggested = Math.max(suggested, p.min_stock * 2 - p.stock);
    // Cộng phần khách đã đặt trước (chắc chắn bán được)
    const preorderQty = Number(p.preorder_qty) || 0;
    suggested += preorderQty;

    let note = null;
    if (stockedOut && forecast > 0) note = 'Hết hàng – dự báo theo trung bình cả kỳ';
    else if (forecast === 0 && p.stock <= p.min_stock) note = `Không có dữ liệu bán trong ${windowDays} ngày – đề xuất theo tồn tối thiểu`;
    else if (trendPct !== null && trendPct > 20) note = 'Nhu cầu đang tăng';
    else if (trendPct !== null && trendPct < -20) note = 'Nhu cầu đang giảm';
    if (preorderQty > 0) note = `${note ? note + ' • ' : ''}Có ${preorderQty} ${p.unit} khách đặt trước`;

    const stockoutDate =
      daysOfCover !== null ? new Date(today.getTime() + daysOfCover * 86400000).toISOString().slice(0, 10) : null;

    const cls = abc.get(p.id);
    const priority = STATUS[status].score + { A: 20, B: 10, C: 0 }[cls] + (trendPct !== null && trendPct > 20 ? 10 : 0);

    return {
      id: p.id,
      sku: p.sku,
      name: p.name,
      unit: p.unit,
      category_name: p.category_name,
      supplier_id: p.supplier_id,
      supplier_name: p.supplier_name,
      stock: Number(p.stock),
      preorder_qty: preorderQty,
      min_stock: p.min_stock,
      lead_time_days: L,
      cost_price: p.cost_price,
      sold_in_window: daily.reduce((s, x) => s + x, 0),
      revenue_in_window: round(revenue),
      avg_daily: round(mu),
      recent_daily: round(muRecent),
      forecast_daily: round(forecast),
      std_daily: round(sigma),
      trend_pct: round(trendPct, 1),
      safety_stock: safetyStock,
      reorder_point: reorderPoint,
      days_of_cover: round(daysOfCover, 1),
      stockout_date: stockoutDate,
      suggested_qty: suggested,
      suggested_cost: round(suggested * p.cost_price),
      abc_class: cls,
      status,
      status_label: STATUS[status].label,
      priority,
      note,
    };
  });

  items.sort((a, b) => b.priority - a.priority || (a.days_of_cover ?? 1e9) - (b.days_of_cover ?? 1e9));

  const summary = Object.fromEntries(Object.keys(STATUS).map((k) => [k, items.filter((i) => i.status === k).length]));
  return {
    params: { windowDays, reviewDays, serviceLevel, z },
    summary,
    total_suggested_cost: round(items.reduce((s, i) => s + i.suggested_cost, 0)),
    items,
  };
}

module.exports = { getRecommendations };
