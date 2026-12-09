import { useEffect, useState } from 'react';
import api, { errMsg } from '../api';
import Modal from '../components/Modal';
import StatCard from '../components/StatCard';
import { EXPIRY_STATUS, dateOnly, dateTime, money, num } from '../utils/format';

/**
 * Lô hàng & hạn sử dụng
 *  - Mỗi lần nhập, mỗi dòng hàng là 1 lô có hạn dùng riêng
 *  - Bán theo FEFO: lô hết hạn sớm nhất được xuất trước
 *  - Lô đã hết hạn KHÔNG bán được -> hủy để tồn kho đúng thực tế
 */
export default function Batches() {
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [filter, setFilter] = useState({ status: '', search: '' });
  const [disposing, setDisposing] = useState(null); // { batch, quantity, reason }
  const [error, setError] = useState('');

  const load = () => {
    api.get('/batches', { params: filter }).then((r) => setRows(r.data)).catch((e) => setError(errMsg(e)));
    api.get('/batches/summary').then((r) => setSummary(r.data));
  };
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [filter]);

  const dispose = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/batches/${disposing.batch.id}/dispose`, { quantity: Number(disposing.quantity), reason: disposing.reason });
      setDisposing(null);
      load();
    } catch (err) {
      alert(errMsg(err));
    }
  };

  const daysText = (d) => (d < 0 ? `quá hạn ${-d} ngày` : d === 0 ? 'hết hạn hôm nay' : `còn ${d} ngày`);
  const s = summary;

  return (
    <>
      <div className="page-header">
        <h2>Lô hàng & hạn sử dụng</h2>
      </div>

      {s && (
        <div className="stats-grid">
          <StatCard label="Đã hết hạn (chờ hủy)" value={`${s.expired.batches} lô`} sub={`${num(s.expired.qty)} sp • ${money(s.expired.value)}`} color="#ef4444" />
          <StatCard label={`Sắp hết hạn (≤ ${s.thresholds.critical} ngày)`} value={`${s.critical.batches} lô`} sub={`${num(s.critical.qty)} sp – nên giảm giá xả hàng`} color="#f97316" />
          <StatCard label={`Cần theo dõi (≤ ${s.thresholds.warning} ngày)`} value={`${s.warning.batches} lô`} sub={`${num(s.warning.qty)} sp • ${money(s.warning.value)}`} color="#eab308" />
          <StatCard label="Còn hạn" value={`${s.ok.batches} lô`} sub={`${num(s.ok.qty)} sp`} color="#16a34a" />
          <StatCard label="Tổn thất do hủy hàng" value={money(s.disposed_value)} sub={`${num(s.disposed_qty)} sp đã hủy`} color="#64748b" />
        </div>
      )}
      {error && <div className="alert alert-danger">{error}</div>}

      <div className="card">
        <div className="toolbar">
          <input placeholder="Tìm sản phẩm / SKU / số lô..." value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
          <select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}>
            <option value="">Mọi tình trạng hạn dùng</option>
            {Object.entries(EXPIRY_STATUS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
          </select>
          <span className="muted">{rows.length} lô còn hàng • sắp xếp theo hạn dùng gần nhất (thứ tự xuất FEFO)</span>
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>Số lô</th><th>Sản phẩm</th><th>Ngày nhập</th><th>Hạn sử dụng</th><th>Tình trạng</th>
              <th className="right">Nhập</th><th className="right">Còn lại</th><th className="right">Giá trị còn</th><th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.id}>
                <td><code>{b.batch_code}</code></td>
                <td><span className="swatch" style={{ background: b.color_hex || 'transparent' }} /> {b.product_name}<br /><small className="muted">{b.sku}</small></td>
                <td className="nowrap">{dateOnly(b.received_at)}</td>
                <td className="nowrap"><b>{dateOnly(b.expiry_date)}</b><br /><small className="muted">{daysText(b.days_left)}</small></td>
                <td><span className={`badge ${EXPIRY_STATUS[b.status][1]}`}>{EXPIRY_STATUS[b.status][0]}</span></td>
                <td className="right">{num(b.quantity)}</td>
                <td className="right"><b>{num(b.remaining)}</b> {b.unit}{b.disposed_qty > 0 && <><br /><small className="muted">đã hủy {b.disposed_qty}</small></>}</td>
                <td className="right">{money(b.remaining_value)}</td>
                <td>
                  <button className={`btn btn-sm ${b.status === 'expired' ? 'btn-danger' : 'btn-light'}`}
                    onClick={() => setDisposing({ batch: b, quantity: b.remaining, reason: b.status === 'expired' ? 'Hết hạn sử dụng' : '' })}>
                    Hủy hàng
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card explain">
        <h3>Quy tắc quản lý hạn sử dụng</h3>
        <ul>
          <li>Mỗi dòng của phiếu nhập tạo <b>1 lô</b> với số lô và hạn sử dụng riêng.</li>
          <li>Khi bán / duyệt đơn, hệ thống xuất hàng theo <b>FEFO</b> (First Expired, First Out): lô có hạn dùng gần nhất được lấy trước, nên hàng cũ không bị tồn lại.</li>
          <li>Lô <b>đã hết hạn không được bán</b>: số lượng “còn bán được” chỉ tính các lô còn hạn. Hãy hủy lô hết hạn để tồn kho khớp thực tế; giá trị hủy được ghi nhận là tổn thất.</li>
          <li>Lô còn ≤ {s?.thresholds.critical ?? 30} ngày: nên giảm giá / ưu tiên giới thiệu để xả hàng. Lô còn ≤ {s?.thresholds.warning ?? 90} ngày: theo dõi.</li>
          <li>Hủy đơn đã duyệt sẽ hoàn hàng về <b>đúng lô</b> đã xuất.</li>
        </ul>
      </div>

      {disposing && (
        <Modal title={`Hủy hàng lô ${disposing.batch.batch_code}`} onClose={() => setDisposing(null)}>
          <form onSubmit={dispose}>
            <p>{disposing.batch.product_name}<br /><small className="muted">HSD {dateOnly(disposing.batch.expiry_date)} • còn {disposing.batch.remaining} {disposing.batch.unit}</small></p>
            <div className="form-grid">
              <label>Số lượng hủy<input type="number" min="1" max={disposing.batch.remaining} required value={disposing.quantity} onChange={(e) => setDisposing({ ...disposing, quantity: e.target.value })} /></label>
              <label>Lý do<input required placeholder="Hết hạn / hỏng / dùng làm tester..." value={disposing.reason} onChange={(e) => setDisposing({ ...disposing, reason: e.target.value })} /></label>
            </div>
            <p className="muted small">Tổn thất ước tính: <b>{money(Number(disposing.quantity || 0) * disposing.batch.unit_cost)}</b>. Thao tác này trừ tồn kho và không hoàn tác được.</p>
            {disposing.batch.disposed_at && <p className="muted small">Lần hủy trước: {dateTime(disposing.batch.disposed_at)} bởi {disposing.batch.disposed_by_name}</p>}
            <div className="actions">
              <button type="button" className="btn btn-light" onClick={() => setDisposing(null)}>Thôi</button>
              <button className="btn btn-danger">Xác nhận hủy</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
