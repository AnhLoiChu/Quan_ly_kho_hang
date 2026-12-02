const jwt = require('jsonwebtoken');

// Kiểm tra token JWT trong header Authorization: Bearer <token>
function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'Chưa đăng nhập' });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET || 'secret');
    next();
  } catch {
    return res.status(401).json({ message: 'Phiên đăng nhập hết hạn' });
  }
}

// Chỉ cho phép các vai trò được liệt kê, VD: requireRole('admin', 'staff')
const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user?.role)) return res.status(403).json({ message: 'Bạn không có quyền thực hiện thao tác này' });
  next();
};

const requireAdmin = requireRole('admin');

module.exports = { auth, requireRole, requireAdmin };
