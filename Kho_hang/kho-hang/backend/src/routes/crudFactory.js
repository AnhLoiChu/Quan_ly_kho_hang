const express = require('express');
const pool = require('../config/db');

// Tạo router CRUD đơn giản cho các bảng danh mục (categories, suppliers)
function crudRouter(table, fields, requiredField = 'name') {
  const router = express.Router();
  const pick = (body) => fields.map((f) => (body[f] === '' ? null : body[f] ?? null));

  router.get('/', async (req, res) => {
    const [rows] = await pool.query(`SELECT * FROM ${table} ORDER BY id DESC`);
    res.json(rows);
  });

  router.post('/', async (req, res) => {
    if (!req.body?.[requiredField]) return res.status(400).json({ message: 'Vui lòng nhập tên' });
    const [r] = await pool.query(
      `INSERT INTO ${table} (${fields.join(',')}) VALUES (${fields.map(() => '?').join(',')})`,
      pick(req.body)
    );
    res.status(201).json({ id: r.insertId });
  });

  router.put('/:id', async (req, res) => {
    if (!req.body?.[requiredField]) return res.status(400).json({ message: 'Vui lòng nhập tên' });
    await pool.query(
      `UPDATE ${table} SET ${fields.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`,
      [...pick(req.body), req.params.id]
    );
    res.json({ ok: true });
  });

  router.delete('/:id', async (req, res) => {
    await pool.query(`DELETE FROM ${table} WHERE id = ?`, [req.params.id]);
    res.json({ ok: true });
  });

  return router;
}

module.exports = crudRouter;
