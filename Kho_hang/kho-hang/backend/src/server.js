require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { auth, requireRole } = require('./middleware/auth');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ ok: true }));

// Không cần đăng nhập
app.use('/api/auth', require('./routes/auth'));
// Cửa hàng online CÔNG KHAI: khách vãng lai xem hàng, đặt hàng, thanh toán, tra cứu đơn
app.use('/api/shop', require('./routes/shop'));

// Khu vực nội bộ: chỉ admin và nhân viên
const staff = [auth, requireRole('admin', 'staff')];
app.use('/api/categories', staff, require('./routes/categories'));
app.use('/api/suppliers', staff, require('./routes/suppliers'));
app.use('/api/products', staff, require('./routes/products'));
app.use('/api/imports', staff, require('./routes/imports'));
app.use('/api/orders', staff, require('./routes/orders'));
app.use('/api/batches', staff, require('./routes/batches'));
app.use('/api/preorders', staff, require('./routes/preorders'));
app.use('/api/stats', staff, require('./routes/stats'));
app.use('/api/recommendations', staff, require('./routes/recommendations'));
app.use('/api/emails', staff, require('./routes/emails'));

app.use((req, res) => res.status(404).json({ message: 'Không tìm thấy API' }));

// Xử lý lỗi tập trung (Express 5 tự bắt lỗi từ hàm async)
app.use((err, req, res, next) => {
  if (err.code === 'ER_DUP_ENTRY') return res.status(400).json({ message: 'Dữ liệu bị trùng (mã/tên đã tồn tại)' });
  if (err.code === 'ER_ROW_IS_REFERENCED_2') return res.status(400).json({ message: 'Không thể xóa vì dữ liệu đang được sử dụng' });
  if (err.status) return res.status(err.status).json({ message: err.message });
  console.error(err);
  res.status(500).json({ message: 'Lỗi máy chủ: ' + err.message });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`API đang chạy tại http://localhost:${PORT}`));

// Mỗi phút: hủy đơn online quá hạn thanh toán để nhả hàng đang giữ
const { expireUnpaid } = require('./services/orderPayments');
setInterval(() => expireUnpaid().catch((e) => console.error('expireUnpaid:', e.message)), 60 * 1000);
