const router = require('express').Router();
const pool = require('../config/db');

// GET /api/emails?search=&kind= – nhật ký email đã gửi cho khách (có link xem trước khi dùng hộp thư test)
router.get('/', async (req, res) => {
  const { search, kind } = req.query;
  const where = [];
  const params = [];
  if (kind) { where.push('e.kind = ?'); params.push(kind); }
  if (search) {
    where.push('(e.to_email LIKE ? OR e.subject LIKE ? OR o.code LIKE ? OR pr.code LIKE ?)');
    params.push(...Array(4).fill(`%${search}%`));
  }
  const [rows] = await pool.query(
    `SELECT e.*, o.code AS order_code, pr.code AS preorder_code
       FROM email_logs e
       LEFT JOIN orders o ON o.id = e.order_id
       LEFT JOIN preorders pr ON pr.id = e.preorder_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY e.id DESC LIMIT 300`,
    params
  );
  res.json(rows);
});

module.exports = router;
