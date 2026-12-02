import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errMsg } from '../api';
import { saveLastOrder, useCart } from '../utils/cart';
import { REGION_LABEL, money, num, percent } from '../utils/format';

const EMPTY = { name: '', email: '', phone: '', province: '', address: '', note: '' };

/**
 * Thanh toán (khách vãng lai):
 *  1. Kiểm tra giỏ hàng, sửa số lượng (không vượt số có thể mua trong kho)
 *  2. Điền thông tin nhận hàng + chọn tỉnh/thành -> server báo giá: tiền hàng, VAT, phí ship, tổng
 *  3. Chọn phương thức thanh toán -> server tạo đơn (giữ hàng 15 phút) -> chuyển sang cổng thanh toán
 */
export default function Checkout() {
  const { cart, setQty, remove, syncAvailable } = useCart();
  const [options, setOptions] = useState({ provinces: [], payment_methods: [], hold_minutes: 15 });
  const [form, setForm] = useState(EMPTY);
  const [method, setMethod] = useState('');
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const preorder = JSON.parse(sessionStorage.getItem('preorder') || 'null'); // mua từ phiếu đặt trước

  useEffect(() => {
    api.get('/shop/options').then((r) => {
      setOptions(r.data);
      setMethod(r.data.payment_methods[0]?.code || '');
    });
    if (preorder) setForm((f) => ({ ...f, name: preorder.name || '', email: preorder.email || '', phone: preorder.phone || '' }));
  }, []);

  // Báo giá lại mỗi khi giỏ hàng hoặc tỉnh thay đổi (tiền do SERVER tính)
  const cartKey = cart.map((x) => `${x.product_id}:${x.quantity}`).join(',');
  useEffect(() => {
    if (!cart.length) return setQuote(null);
    const t = setTimeout(() => {
      api.post('/shop/quote', {
        items: cart.map(({ product_id, quantity }) => ({ product_id, quantity })),
        province: form.province || undefined,
        preorder_code: preorder?.code,
      }).then((r) => {
        setQuote(r.data);
        syncAvailable(r.data.lines);
        setError('');
      }).catch((e) => setError(errMsg(e)));
    }, 250);
    return () => clearTimeout(t);
  }, [cartKey, form.province]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const { data } = await api.post('/shop/checkout', {
        items: cart.map(({ product_id, quantity }) => ({ product_id, quantity })),
        customer: form,
        payment_method: method,
        preorder_code: preorder?.code,
      });
      saveLastOrder(data.code, form.email);
      sessionStorage.removeItem('preorder');
      window.location.href = data.payment_url; // sang cổng thanh toán (ZaloPay hoặc trang giả lập)
    } catch (err) {
      setError(errMsg(err));
      setSubmitting(false);
    }
  };

  if (!cart.length) {
    return (
      <div className="card center-card">
        <h3>Giỏ hàng trống</h3>
        <Link to="/shop" className="btn btn-primary">← Chọn sản phẩm</Link>
      </div>
    );
  }

  const byRegion = ['bac', 'trung', 'nam'].map((r) => [r, options.provinces.filter((p) => p.region === r)]);
  const lineOf = (id) => quote?.lines.find((l) => l.product_id === id);
  const ship = quote?.shipping;

  return (
    <form className="checkout" onSubmit={submit}>
      <div>
        <div className="card">
          <h3>1. Sản phẩm</h3>
          {preorder && <div className="alert alert-info">Bạn đang mua hàng đặt trước <b>{preorder.code}</b> – phần hàng này được giữ riêng cho bạn.</div>}
          <table className="table compact">
            <thead><tr><th>Sản phẩm</th><th className="right">Đơn giá</th><th>Số lượng</th><th className="right">Thành tiền</th><th></th></tr></thead>
            <tbody>
              {cart.map((x) => {
                const l = lineOf(x.product_id);
                return (
                  <tr key={x.product_id}>
                    <td>
                      {x.img ? <img className="thumb" src={x.img} alt="" /> : <span className="swatch" style={{ background: x.hex || 'transparent' }} />} {x.name}
                      {l && <><br /><small className={l.short ? 'text-danger' : 'muted'}>
                        {l.short ? (l.available > 0 ? `Chỉ còn ${l.available} có thể mua – vui lòng giảm số lượng` : 'Vừa hết hàng – vui lòng bỏ khỏi giỏ')
                          : `Có thể mua: ${l.available} • ${l.weight_grams}g/sp`}
                      </small></>}
                    </td>
                    <td className="right">{money(x.price)}</td>
                    <td>
                      <input type="number" className="qty-input" min="1" max={x.available} disabled={!!preorder}
                        value={x.quantity} onChange={(e) => setQty(x.product_id, e.target.value)} />
                    </td>
                    <td className="right">{money(x.quantity * x.price)}</td>
                    <td><button type="button" className="icon-btn" onClick={() => remove(x.product_id)}>✕</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="card">
          <h3>2. Thông tin nhận hàng</h3>
          <div className="form-grid">
            <label>Họ tên *<input required value={form.name} onChange={set('name')} /></label>
            <label>Số điện thoại *<input required type="tel" value={form.phone} onChange={set('phone')} /></label>
            <label>Email *<input type="email" required placeholder="Nhận email xác nhận đơn hàng" value={form.email} onChange={set('email')} /></label>
            <label>Tỉnh / thành phố *
              <select required value={form.province} onChange={set('province')}>
                <option value="">-- Chọn tỉnh/thành nhận hàng --</option>
                {byRegion.map(([r, list]) => (
                  <optgroup key={r} label={REGION_LABEL[r]}>
                    {list.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
            <label style={{ gridColumn: '1 / -1' }}>Địa chỉ (số nhà, đường, phường/xã) *<input required value={form.address} onChange={set('address')} /></label>
            <label style={{ gridColumn: '1 / -1' }}>Ghi chú<input maxLength={200} value={form.note} onChange={set('note')} /></label>
          </div>
        </div>

        <div className="card">
          <h3>3. Phương thức thanh toán</h3>
          {options.payment_methods.map((m) => (
            <label key={m.code} className={`pay-option ${method === m.code ? 'active' : ''}`}>
              <input type="radio" name="pay" value={m.code} checked={method === m.code} onChange={() => setMethod(m.code)} />
              <span><b>{m.code === 'zalopay' ? 'ZaloPay' : 'Giả lập'}</b><br /><small className="muted">{m.label}</small></span>
            </label>
          ))}
          {method === 'zalopay' && (
            <p className="muted small">
              Môi trường thử nghiệm (sandbox, tiền ảo). Thẻ test: Visa <code>4111 1111 1111 1111</code> – NGUYEN VAN A – 01/25 – CVV 123,
              hoặc ATM <code>9704 5400 0000 0062</code> – NGUYEN VAN A – 10/18, OTP <code>111111</code>.
            </p>
          )}
        </div>
      </div>

      <div className="card cart summary">
        <h3>Tóm tắt đơn hàng</h3>
        {!quote ? <p className="muted">Đang tính...</p> : (
          <>
            <div className="row-between"><span>Tạm tính (chưa VAT)</span><span>{money(quote.subtotal)}</span></div>
            <div className="row-between"><span>VAT {percent(quote.vat_rate)}</span><span>{money(quote.vat_amount)}</span></div>
            <div className="row-between">
              <span>Phí vận chuyển<br /><small className="muted">
                {ship ? <>{ship.zone_label} • {num(ship.weight / 1000, 2)} kg • {ship.eta}</> : 'Chọn tỉnh/thành để tính'}
              </small></span>
              <span>{ship ? money(ship.fee) : '–'}</span>
            </div>
            <div className="row-between grand"><b>Tổng thanh toán</b><b>{ship ? money(quote.grand_total) : '–'}</b></div>
            <p className="muted small">
              Kho gửi từ Hà Nội. Khối lượng = Σ sản phẩm ({num(quote.product_weight)} g) + bao bì 100 g;
              phí ship theo bảng giá tham khảo J&T Express (đã gồm VAT).
            </p>
          </>
        )}
        {error && <div className="alert alert-danger">{error}</div>}
        <button className="btn btn-primary btn-block" disabled={submitting || !quote?.ok || !ship || !method}>
          {submitting ? 'Đang tạo đơn...' : 'Đặt hàng & thanh toán'}
        </button>
        <p className="muted small">Sau khi đặt, hàng được giữ cho bạn trong {options.hold_minutes} phút để hoàn tất thanh toán.</p>
      </div>
    </form>
  );
}
