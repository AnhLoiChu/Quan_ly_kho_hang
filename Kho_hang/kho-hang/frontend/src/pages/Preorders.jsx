import { useEffect, useState } from 'react';
import api, { errMsg } from '../api';
import Modal from '../components/Modal';
import { PREORDER_STATUS, dateTime, num } from '../utils/format';

const TABS = [['', 'Tất cả'], ['arrived', 'Hàng đã về'], ['waiting', 'Đang chờ hàng'], ['converted', 'Đã thành đơn'], ['cancelled', 'Đã hủy']];
const EMPTY = { product_id: '', quantity: 1, customer_name: '', email: '', phone: '', note: '' };

/**
 * Đặt trước (pre-order): khách muốn mua màu đang hết / bộ sưu tập sắp về.
 * Luồng: Đang chờ hàng -> (nhập hàng) -> Hàng đã về (tự EMAIL khách + giữ hàng riêng)
 *        -> khách bấm link trong email để đặt mua & thanh toán -> Đã thành đơn / Hủy
 * Khách không có email (gọi điện) -> nhân viên gọi báo rồi bấm "Đánh dấu đã gọi".
 */
export default function Preorders() {
  const [rows, setRows] = useState([]);
  const [demand, setDemand] = useState([]);
  const [products, setProducts] = useState([]);
  const [filter, setFilter] = useState({ status: '', search: '' });
  const [creating, setCreating] = useState(null);

  const load = () => {
    api.get('/preorders', { params: filter }).then((r) => setRows(r.data));
    api.get('/preorders/demand').then((r) => setDemand(r.data));
  };
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [filter]);
  useEffect(() => { api.get('/products').then((r) => setProducts(r.data)); }, []);

  const act = async (pre, action, msg) => {
    if (msg && !confirm(msg)) return;
    try {
      const { data } = await api.post(`/preorders/${pre.id}/${action}`);
      load();
      return data;
    } catch (e) {
      alert(errMsg(e));
    }
  };

  const create = async (e) => {
    e.preventDefault();
    try {
      await api.post('/preorders', creating);
      setCreating(null);
      load();
    } catch (err) {
      alert(errMsg(err));
    }
  };

  const set = (k) => (e) => setCreating({ ...creating, [k]: e.target.value });
  const chosen = products.find((p) => p.id === Number(creating?.product_id));

  return (
    <>
      <div className="page-header">
        <h2>Đặt trước (pre-order)</h2>
        <button className="btn btn-primary" onClick={() => setCreating({ ...EMPTY })}>+ Nhận đặt trước qua điện thoại</button>
      </div>

      {demand.length > 0 && (
        <div className="card">
          <div className="row-between">
            <h3>Nhu cầu đặt trước đang chờ hàng</h3>
            <span className="muted small">Đã được cộng vào số lượng ở trang Đề xuất nhập hàng</span>
          </div>
          <table className="table compact">
            <thead><tr><th>Sản phẩm</th><th className="right">Số phiếu</th><th className="right">Tổng SL khách chờ</th><th className="right">Tồn kho</th></tr></thead>
            <tbody>
              {demand.map((d) => (
                <tr key={d.id}>
                  <td><span className="swatch" style={{ background: d.color_hex || 'transparent' }} /> {d.name}</td>
                  <td className="right">{d.preorder_count}</td>
                  <td className="right"><b>{num(d.quantity)}</b> {d.unit}</td>
                  <td className="right">{num(d.stock)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card">
        <div className="tabs">
          {TABS.map(([k, label]) => (
            <button key={k} className={filter.status === k ? 'active' : ''} onClick={() => setFilter({ ...filter, status: k })}>{label}</button>
          ))}
        </div>
        <div className="toolbar">
          <input placeholder="Tìm mã / khách / SĐT / sản phẩm..." value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
          <span className="muted">{rows.length} phiếu</span>
        </div>
        <table className="table">
          <thead>
            <tr><th>Mã</th><th>Sản phẩm</th><th className="right">SL</th><th>Khách hàng</th><th>Ngày đặt</th><th>Trạng thái</th><th>Báo khách</th><th></th></tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="muted">Không có phiếu đặt trước.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id}>
                <td><code>{r.code}</code></td>
                <td><span className="swatch" style={{ background: r.color_hex || 'transparent' }} /> {r.product_name}</td>
                <td className="right">{r.quantity}</td>
                <td>
                  {r.customer_name}<br />
                  <small className="muted">{[r.email, r.phone].filter(Boolean).join(' • ') || '–'} • {r.created_by ? `nhận qua ${r.created_by_name || 'nhân viên'}` : 'khách tự đặt trên web'}</small>
                  {r.note && <><br /><small className="muted">“{r.note}”</small></>}
                </td>
                <td className="nowrap">{dateTime(r.created_at)}</td>
                <td>
                  <span className={`badge ${PREORDER_STATUS[r.status][1]}`}>{PREORDER_STATUS[r.status][0]}</span>
                  {r.order_code && <><br /><small className="muted">đơn {r.order_code}</small></>}
                </td>
                <td className="small">
                  {r.status !== 'arrived' ? '–'
                    : r.email ? '✉ Đã email báo khách (link đặt mua)'
                    : r.contacted_at ? `✔ ${r.contacted_by_name} đã gọi lúc ${dateTime(r.contacted_at)}`
                    : <button className="btn btn-light btn-sm" onClick={() => act(r, 'contacted')}>📞 Đánh dấu đã gọi</button>}
                </td>
                <td className="nowrap">
                  {['waiting', 'arrived'].includes(r.status) && (
                    <button className="btn btn-danger btn-sm" onClick={() => act(r, 'cancel', `Hủy phiếu đặt trước ${r.code}?`)}>Hủy</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {creating && (
        <Modal title="Nhận đặt trước cho khách (điện thoại / tại quầy)" onClose={() => setCreating(null)} width={640}>
          <form onSubmit={create}>
            <div className="form-grid">
              <label style={{ gridColumn: '1 / -1' }}>Sản phẩm *
                <select required value={creating.product_id} onChange={set('product_id')}>
                  <option value="">-- Chọn màu đang hết / sắp về --</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>{p.sku} - {p.name} (có thể bán {p.available})</option>
                  ))}
                </select>
              </label>
              <label>Tên khách *<input required value={creating.customer_name} onChange={set('customer_name')} /></label>
              <label>Số điện thoại *<input required value={creating.phone} onChange={set('phone')} /></label>
              <label>Email <small className="muted">(có thì tự email khi hàng về)</small><input type="email" value={creating.email} onChange={set('email')} /></label>
              <label>Số lượng<input type="number" min="1" max="50" required value={creating.quantity} onChange={set('quantity')} /></label>
              <label>Ghi chú<input value={creating.note} onChange={set('note')} /></label>
            </div>
            {chosen && chosen.available >= Number(creating.quantity) && (
              <div className="alert alert-warning">Sản phẩm này còn {chosen.available} – có thể bán ngay, không cần đặt trước.</div>
            )}
            <p className="muted small">Khi nhập hàng về, phiếu sẽ tự chuyển sang “Hàng đã về” theo thứ tự ai đặt trước được ưu tiên trước; khách có email sẽ tự nhận email kèm link đặt mua; khách chỉ có SĐT thì nhân viên gọi báo rồi bấm “Đánh dấu đã gọi”.</p>
            <div className="actions">
              <button type="button" className="btn btn-light" onClick={() => setCreating(null)}>Hủy</button>
              <button className="btn btn-primary">Lưu phiếu đặt trước</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
