import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import api, { errMsg } from '../api';
import LineItemsForm from '../components/LineItemsForm';
import Modal from '../components/Modal';
import { dateOnly, dateTime, daysAgo, money, num, today } from '../utils/format';

export default function Imports() {
  const location = useLocation();
  const navigate = useNavigate();
  const prefill = location.state?.prefill; // dữ liệu chuyển từ trang Đề xuất nhập hàng

  const [rows, setRows] = useState([]);
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [range, setRange] = useState({ from: daysAgo(89), to: today() });
  const [creating, setCreating] = useState(!!prefill);
  const [detail, setDetail] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const load = () => api.get('/imports', { params: range }).then((r) => setRows(r.data));
  const loadProducts = () => api.get('/products').then((r) => setProducts(r.data));

  useEffect(() => { loadProducts(); api.get('/suppliers').then((r) => setSuppliers(r.data)); }, []);
  useEffect(() => { load(); }, [range]);

  const create = async (payload) => {
    setSaving(true);
    try {
      const { data } = await api.post('/imports', payload);
      setCreating(false);
      setMessage(data.preorders_notified
        ? `Đã nhập hàng. Có ${data.preorders_notified} phiếu đặt trước chuyển sang "Hàng đã về" – hệ thống đã gửi thông báo cho khách có tài khoản; khách đặt qua điện thoại hãy gọi báo ở mục Đặt trước.`
        : 'Đã nhập hàng.');
      navigate('.', { replace: true, state: null });
      load();
      loadProducts();
    } catch (e) {
      alert(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const total = rows.reduce((s, r) => s + Number(r.total_amount), 0);

  return (
    <>
      <div className="page-header">
        <h2>Nhập hàng</h2>
        <button className="btn btn-primary" onClick={() => setCreating(true)}>+ Tạo phiếu nhập</button>
      </div>

      {message && <div className="alert alert-success" onClick={() => setMessage('')}>{message}</div>}
      <div className="card">
        <div className="toolbar">
          <label className="inline">Từ <input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></label>
          <label className="inline">Đến <input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></label>
          <span className="muted">{rows.length} phiếu • Tổng tiền nhập: <b>{money(total)}</b></span>
        </div>
        <table className="table">
          <thead>
            <tr><th>Mã phiếu</th><th>Ngày nhập</th><th>Nhà cung cấp</th><th className="right">Số mặt hàng</th><th className="right">Tổng tiền</th><th>Người tạo</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="clickable" onClick={() => api.get(`/imports/${r.id}`).then((x) => setDetail(x.data))}>
                <td><code>{r.code}</code></td>
                <td>{dateTime(r.import_date)}</td>
                <td>{r.supplier_name}</td>
                <td className="right">{r.item_count}</td>
                <td className="right">{money(r.total_amount)}</td>
                <td>{r.user_name}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {creating && products.length > 0 && (
        <Modal title="Tạo phiếu nhập hàng" onClose={() => setCreating(false)} width={1100}>
          {prefill && <div className="alert alert-info">Đã điền sẵn {prefill.items.length} mặt hàng từ trang Đề xuất nhập hàng.</div>}
          <LineItemsForm mode="import" products={products} suppliers={suppliers} initial={prefill} saving={saving} onSubmit={create} onCancel={() => setCreating(false)} />
        </Modal>
      )}

      {detail && (
        <Modal title={`Phiếu nhập ${detail.code}`} onClose={() => setDetail(null)} width={980}>
          <p>Ngày: {dateTime(detail.import_date)} • NCC: {detail.supplier_name} {detail.note && `• ${detail.note}`}</p>
          <table className="table compact">
            <thead><tr><th>SKU</th><th>Sản phẩm</th><th>Số lô</th><th>Hạn dùng</th><th className="right">SL</th><th className="right">Còn</th><th className="right">Giá nhập</th><th className="right">Thành tiền</th></tr></thead>
            <tbody>
              {detail.items.map((i) => (
                <tr key={i.id}>
                  <td>{i.sku}</td><td>{i.product_name}</td>
                  <td><code>{i.batch_code || '–'}</code></td>
                  <td className="nowrap">{dateOnly(i.expiry_date)}</td>
                  <td className="right">{num(i.quantity)} {i.unit}</td>
                  <td className="right muted">{i.remaining ?? '–'}</td>
                  <td className="right">{money(i.unit_cost)}</td>
                  <td className="right">{money(i.quantity * i.unit_cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="total right">Tổng: <b>{money(detail.total_amount)}</b></div>
        </Modal>
      )}
    </>
  );
}
