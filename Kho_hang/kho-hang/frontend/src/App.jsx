import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import ShopLayout from './components/ShopLayout.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Products from './pages/Products.jsx';
import Categories from './pages/Categories.jsx';
import Imports from './pages/Imports.jsx';
import Orders from './pages/Orders.jsx';
import Batches from './pages/Batches.jsx';
import Preorders from './pages/Preorders.jsx';
import Reports from './pages/Reports.jsx';
import Recommendations from './pages/Recommendations.jsx';
import ApprovalStats from './pages/ApprovalStats.jsx';
import Emails from './pages/Emails.jsx';
import Shop from './pages/Shop.jsx';
import Checkout from './pages/Checkout.jsx';
import PaymentResult from './pages/PaymentResult.jsx';
import MockPay from './pages/MockPay.jsx';
import Track from './pages/Track.jsx';
import { currentUser } from './utils/auth';

/**
 * Hai khu vực:
 *  - CÔNG KHAI (khách vãng lai, không cần đăng nhập): /shop, /checkout, /payment/..., /track
 *  - NỘI BỘ (chỉ admin + nhân viên đăng nhập): các trang quản lý kho
 */
function RequireRole({ roles, children }) {
  const user = currentUser();
  // chưa đăng nhập vào trang quản lý -> đưa về cửa hàng (trang chủ của khách)
  if (!localStorage.getItem('token') || !user) return <Navigate to="/shop" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

const INTERNAL = ['admin', 'staff'];

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/payment/mock" element={<MockPay />} />
      <Route element={<ShopLayout />}>
        <Route path="/shop" element={<Shop />} />
        <Route path="/checkout" element={<Checkout />} />
        <Route path="/payment/result" element={<PaymentResult />} />
        <Route path="/track" element={<Track />} />
      </Route>
      <Route element={<RequireRole roles={INTERNAL}><Layout /></RequireRole>}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/products" element={<Products />} />
        <Route path="/categories" element={<Categories />} />
        <Route path="/imports" element={<Imports />} />
        <Route path="/orders" element={<Orders />} />
        <Route path="/batches" element={<Batches />} />
        <Route path="/preorders" element={<Preorders />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/recommendations" element={<Recommendations />} />
        <Route path="/emails" element={<Emails />} />
        {/* Chỉ admin */}
        <Route path="/approvals" element={<RequireRole roles={['admin']}><ApprovalStats /></RequireRole>} />
      </Route>
      <Route path="*" element={<Navigate to="/shop" replace />} />
    </Routes>
  );
}
