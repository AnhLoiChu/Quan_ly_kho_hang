import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import api from '../api';
import { currentUser, ROLE_LABEL } from '../utils/auth';
import Logo from './Logo';

// [đường dẫn, icon, tên, vai trò được thấy, khóa số đếm (badge)]
const MENU = [
  ['/', '📊', 'Tổng quan', ['admin', 'staff']],
  ['/orders', '🧾', 'Đơn hàng & bán', ['admin', 'staff'], 'pending_orders'],
  ['/preorders', '⏳', 'Đặt trước', ['admin', 'staff'], 'arrived_preorders'],
  ['/products', '💄', 'Sản phẩm', ['admin', 'staff']],
  ['/imports', '📥', 'Nhập hàng', ['admin', 'staff']],
  ['/batches', '📅', 'Lô hàng & hạn dùng', ['admin', 'staff'], 'expiry'],
  ['/categories', '🗂️', 'Danh mục & NCC', ['admin', 'staff']],
  ['/reports', '📈', 'Báo cáo', ['admin', 'staff']],
  ['/recommendations', '💡', 'Đề xuất nhập hàng', ['admin', 'staff']],
  ['/approvals', '🕵️', 'Nhân viên duyệt đơn', ['admin']],
  ['/emails', '✉️', 'Email đã gửi khách', ['admin', 'staff']],
];

export default function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const user = currentUser() || {};
  const [counts, setCounts] = useState({});

  // Lấy số đếm cho badge mỗi lần chuyển trang và mỗi 60 giây
  useEffect(() => {
    const load = () => {
      api.get('/stats/alerts').then((r) => setCounts({ ...r.data, expiry: r.data.expired_batches + r.data.critical_batches })).catch(() => {});
    };
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [location.pathname]);

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/login');
  };

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand"><Logo size={38} dark sub="QUẢN LÝ KHO" />
          <a className="shop-open" href="/shop" target="_blank" rel="noreferrer">Mở trang bán hàng của khách ↗</a>
        </div>
        <nav>
          {MENU.filter((m) => m[3].includes(user.role)).map(([to, icon, label, , badge]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
              <span>{icon}</span> {label}
              {badge && counts[badge] > 0 && <span className="nav-badge">{counts[badge]}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div>
            <b>{user.full_name}</b>
            <small>{ROLE_LABEL[user.role]}</small>
          </div>
          <button className="btn btn-light btn-sm" onClick={logout}>Đăng xuất</button>
        </div>
      </aside>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
