import { useState } from 'react';
import api, { errMsg } from '../api';
import OrderView from '../components/OrderView';
import { lastOrder } from '../utils/cart';

/**
 * Tra cứu đơn hàng cho khách KHÔNG có tài khoản: nhập mã đơn + email đã dùng khi đặt.
 * (Cần cả 2 thông tin để người khác không xem được đơn của mình chỉ bằng mã đơn.)
 */
export default function Track() {
  const [form, setForm] = useState(() => lastOrder() || { code: '', email: '' });
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setOrder(null);
    try {
      const { data } = await api.get('/shop/orders/lookup', { params: form });
      setOrder(data);
    } catch (err) {
      setError(errMsg(err));
    }
  };

  return (
    <div className="narrow">
      <form className="card toolbar" onSubmit={submit}>
        <input required placeholder="Mã đơn (VD: DH...)" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
        <input required type="email" placeholder="Email đặt hàng" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <button className="btn btn-primary">Tra cứu</button>
      </form>
      {error && <div className="alert alert-danger">{error}</div>}
      {order && <OrderView order={order} />}
    </div>
  );
}
