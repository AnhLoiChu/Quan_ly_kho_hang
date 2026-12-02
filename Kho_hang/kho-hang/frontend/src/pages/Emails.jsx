import { useEffect, useState } from 'react';
import api from '../api';
import { dateTime } from '../utils/format';

const KINDS = {
  order_paid: 'Xác nhận thanh toán',
  order_approved: 'Đơn đã xác nhận',
  order_rejected: 'Đơn bị hủy / từ chối',
  preorder_created: 'Nhận đặt trước',
  preorder_arrived: 'Hàng đặt trước đã về',
};

/**
 * Nhật ký email hệ thống đã gửi cho khách.
 * Khi chưa cấu hình SMTP thật, email đi vào hộp thư TEST (Ethereal) -> bấm "Xem" để mở đúng nội dung khách nhận.
 */
export default function Emails() {
  const [rows, setRows] = useState([]);
  const [filter, setFilter] = useState({ search: '', kind: '' });

  useEffect(() => {
    const t = setTimeout(() => api.get('/emails', { params: filter }).then((r) => setRows(r.data)), 250);
    return () => clearTimeout(t);
  }, [filter]);

  return (
    <>
      <div className="page-header"><h2>Email đã gửi cho khách</h2></div>
      <div className="card">
        <div className="toolbar">
          <input placeholder="Tìm email / tiêu đề / mã đơn..." value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
          <select value={filter.kind} onChange={(e) => setFilter({ ...filter, kind: e.target.value })}>
            <option value="">Mọi loại</option>
            {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <span className="muted">{rows.length} email</span>
        </div>
        <table className="table">
          <thead><tr><th>Thời gian</th><th>Người nhận</th><th>Loại</th><th>Tiêu đề</th><th>Mã</th><th>Trạng thái</th><th></th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="muted">Chưa có email nào.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="nowrap">{dateTime(r.created_at)}</td>
                <td>{r.to_email}</td>
                <td>{KINDS[r.kind] || r.kind}</td>
                <td>{r.subject}</td>
                <td><code>{r.order_code || r.preorder_code || ''}</code></td>
                <td>{r.status === 'sent' ? <span className="badge badge-ok">Đã gửi</span> : <span className="badge badge-out" title={r.error}>Lỗi</span>}</td>
                <td className="nowrap">{r.preview_url && <a href={r.preview_url} target="_blank" rel="noreferrer">Xem ↗</a>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">
          Chưa cấu hình SMTP (biến SMTP_HOST trong backend/.env) thì email được gửi vào hộp thư thử nghiệm Ethereal – khách không nhận thật,
          nhưng có link “Xem” để mở đúng nội dung email. Cấu hình Gmail/SMTP thật để gửi tới hộp thư của khách.
        </p>
      </div>
    </>
  );
}
