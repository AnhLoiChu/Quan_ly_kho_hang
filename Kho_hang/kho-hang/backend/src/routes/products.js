const router = require('express').Router();
const pool = require('../config/db');
const { AVAILABLE_SQL, RESERVED_SQL } = require('../services/inventory');

const FIELDS = ['weight_grams', 'sku', 'name', 'category_id', 'supplier_id', 'unit', 'cost_price', 'sale_price', 'min_stock', 'lead_time_days',
  'collection', 'shade_code', 'shade_name', 'color_family', 'color_hex', 'image_url'];
const values = (b) => FIELDS.map((f) => (b[f] === '' || b[f] === undefined ? null : b[f]));

function validate(b) {
  if (!b.sku || !b.name) return 'Vui lòng nhập mã SKU và tên sản phẩm';
  if (Number(b.sale_price) < 0 || Number(b.cost_price) < 0) return 'Giá không được âm';
  if (!(Number(b.weight_grams) > 0)) return 'Khối lượng sản phẩm phải lớn hơn 0 (dùng để tính phí ship)';
  if (b.color_hex && !/^#[0-9a-fA-F]{6}$/.test(b.color_hex)) return 'Mã màu phải có dạng #RRGGBB';
  if (b.image_url && !/^(\/|https?:\/\/)\S+$/.test(b.image_url)) return 'Ảnh phải là đường dẫn /images/... hoặc link http(s)';
  return null;
}

// GET /api/products/options -> danh sách bộ sưu tập & tông màu đang có (để đổ vào ô lọc)
//   (khai báo TRƯỚC '/:id' để Express không hiểu "options" là một id)
router.get('/options', async (req, res) => {
  const [collections] = await pool.query(
    'SELECT DISTINCT collection FROM products WHERE is_active = 1 AND collection IS NOT NULL ORDER BY collection'
  );
  const [families] = await pool.query(
    'SELECT DISTINCT color_family FROM products WHERE is_active = 1 AND color_family IS NOT NULL ORDER BY color_family'
  );
  res.json({
    collections: collections.map((r) => r.collection),
    color_families: families.map((r) => r.color_family),
  });
});

// GET /api/products?search=&category_id=&collection=&color_family=&stock_status=out|low
router.get('/', async (req, res) => {
  const { search, category_id, collection, color_family, stock_status } = req.query;
  const where = ['p.is_active = 1'];
  const params = [];
  if (search) {
    where.push('(p.name LIKE ? OR p.sku LIKE ? OR p.shade_name LIKE ? OR p.shade_code LIKE ?)');
    params.push(...Array(4).fill(`%${search}%`));
  }
  if (collection) {
    where.push('p.collection = ?');
    params.push(collection);
  }
  if (color_family) {
    where.push('p.color_family = ?');
    params.push(color_family);
  }
  if (category_id) {
    where.push('p.category_id = ?');
    params.push(category_id);
  }
  if (stock_status === 'out') where.push('p.stock <= 0');
  if (stock_status === 'low') where.push('p.stock > 0 AND p.stock <= p.min_stock');

  const [rows] = await pool.query(
    `SELECT p.*, c.name AS category_name, s.name AS supplier_name,
            p.stock * p.cost_price AS stock_value,
            -- còn bán được = tồn của các lô CÒN HẠN (lô hết hạn chờ hủy, không bán)
            (SELECT COALESCE(SUM(b.remaining), 0) FROM batches b
              WHERE b.product_id = p.id AND b.remaining > 0 AND b.expiry_date >= CURDATE()) AS sellable,
            -- có thể bán = còn bán được − hàng đang giữ cho đơn online chưa duyệt / khách đặt trước đã báo
            ${RESERVED_SQL} AS reserved, ${AVAILABLE_SQL()} AS available
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN suppliers s ON s.id = p.supplier_id
      WHERE ${where.join(' AND ')}
      ORDER BY p.collection, p.category_id, p.sku`,
    params
  );
  for (const r of rows) { r.reserved = Number(r.reserved); r.available = Number(r.available); }
  res.json(rows);
});

router.get('/:id', async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM products WHERE id = ?', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ message: 'Không tìm thấy sản phẩm' });
  res.json(rows[0]);
});

// Tạo sản phẩm mới: tồn kho ban đầu = 0, tăng lên qua phiếu nhập
router.post('/', async (req, res) => {
  const err = validate(req.body || {});
  if (err) return res.status(400).json({ message: err });
  const [r] = await pool.query(
    `INSERT INTO products (${FIELDS.join(',')}) VALUES (${FIELDS.map(() => '?').join(',')})`,
    values(req.body)
  );
  res.status(201).json({ id: r.insertId });
});

// Cập nhật thông tin (không sửa trực tiếp tồn kho)
router.put('/:id', async (req, res) => {
  const err = validate(req.body || {});
  if (err) return res.status(400).json({ message: err });
  await pool.query(
    `UPDATE products SET ${FIELDS.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`,
    [...values(req.body), req.params.id]
  );
  res.json({ ok: true });
});

// Xóa mềm để giữ lịch sử nhập/bán
router.delete('/:id', async (req, res) => {
  await pool.query('UPDATE products SET is_active = 0 WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
});

module.exports = router;
