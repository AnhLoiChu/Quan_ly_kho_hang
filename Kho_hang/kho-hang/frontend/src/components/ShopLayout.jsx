import { Link, NavLink, Outlet } from 'react-router-dom';
import { useCart } from '../utils/cart';
import { currentUser } from '../utils/auth';
import Logo from './Logo';

/**
 * Khung trang CÔNG KHAI cho khách mua hàng (không cần đăng nhập):
 * Cửa hàng – Giỏ hàng/Thanh toán – Tra cứu đơn. Nhân viên đăng nhập ở góc phải.
 */
export default function ShopLayout() {
  const { count } = useCart();
  const staff = currentUser();
  return (
    <div className="shop-page">
      <header className="shop-header">
        <Link to="/shop" className="shop-brand"><Logo size={44} /></Link>
        <nav>
          <NavLink to="/shop">Cửa hàng</NavLink>
          <NavLink to="/track">Tra cứu đơn</NavLink>
          <NavLink to="/checkout" className="cart-link">🛒 Giỏ hàng {count > 0 && <span className="nav-badge">{count}</span>}</NavLink>
        </nav>
        <Link to={staff ? '/' : '/login'} className="staff-link">{staff ? `Quản lý (${staff.full_name}) →` : 'Nhân viên đăng nhập'}</Link>
      </header>
      <main className="shop-main">
        <Outlet />
      </main>
      <footer className="shop-footer">
        © Mushie Mushie Cosmetic – phân phối mỹ phẩm Flower Knows • Kho hàng đặt tại Hà Nội • Giao toàn quốc 34 tỉnh/thành • Giá chưa gồm VAT • Thanh toán ZaloPay (sandbox)
      </footer>
    </div>
  );
}
