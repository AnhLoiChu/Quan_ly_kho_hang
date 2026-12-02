import { useEffect, useState } from 'react';
import api, { errMsg } from '../api';
import LineItemsForm from '../components/LineItemsForm';
import Modal from '../components/Modal';
import { currentUser } from '../utils/auth';
import { ORDER_STATUS, PAYMENT_METHOD, PAYMENT_STATUS, dateOnly, dateTime, daysAgo, duration, money, num, percent, today } from '../utils/format';

// [khóa, nhãn, trạng thái đơn, trạng thái thanh toán]
const TABS = [
  ['pending', 'Chờ duyệt (đã thanh toán)', 'pending', 'paid'],
  ['unpaid', 'Chờ khách thanh toán', 'pending', 'unpaid'],
  ['', 'Tất cả', '', ''],
  ['approved', 'Đã duyệt / đã bán', 'approved', ''],
  ['rejected', 'Từ chối', 'rejected', ''],
  ['cancelled', 'Đã hủy', 'cancelled', ''],
];

const StatusBadge = ({ s }) => <span className={`badge ${ORDER_STATUS[s][1]}`}>{ORDER_STATUS[s][0]}</span>;
const PayBadge = ({ s }) => <span className={`badge ${PAYMENT_STATUS[s][1]}`}>{PAYMENT_STATUS[s][0]}</span>;

export default function Orders() {
  const isStaff = currentUser()?.role === 'staff';
  const [rows, setRows] = useState([]);
  const [products, setProducts] = useState([]);
  const [tab, setTab] = useState('pending');
  const [filter, setFilter] = useState({ status: 'pending', payment_status: 'paid', source: '', from: daysAgo(6), to: today(), search: '' });
  const [creating, setCreating] = useState(false);
  const [detail, setDetail] = useState(null);
  const [rejecting, setRejecting] = useState(null); // lý do từ chối đang nhập
  const [saving, setSaving] = useState(false);

  const load = () => api.get('/orders', { params: filter }).then((r) => setRows(r.data));
  const loadProducts = () => api.get('/products').then((r) => setProducts(r.data));
  const openDetail = (id) => api.get(`/orders/${id}`).then((x) => { setDetail(x.data); setRejecting(null); });

  useEffect(() => { loadProducts(); }, []);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [filter]);

  const create = async (payload) => {
    setSaving(true);
    try {
      await api.post('/orders', payload);
      setCreating(false);
      load();
      loadProducts();
    } catch (e) {
      alert(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  // Duyệt / từ chối / hủy -> gọi API rồi tải lại danh sách & chi tiết
  const act = async (action, body, confirmMsg) => {
    if (confirmMsg && !confirm(confirmMsg)) return;
    setSaving(true);
    try {
      await api.post(`/orders/${detail.id}/${action}`, body);
      await openDetail(detail.id);
      load();
      loadProducts();
    } catch (e) {
      alert(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const approved = rows.filter((r) => r.status === 'approved');
  const sum = (k) => approved.reduce((s, r) => s + Number(r[k]), 0);
  const lacking = detail?.status === 'pending' && detail.items.some((i) => i.quantity > i.sellable);
  const canApprove = detail?.status === 'pending' && detail.payment_status === 'paid';

  return (
    <>
      <div className="page-header">
        <h2>Đơn hàng & bán hàng</h2>
        <button className="btn btn-primary" onClick={() => setCreating(true)}>+ Bán tại quầy</button>
      </div>

      <div className="card">
        <div className="tabs">
          {TABS.map(([k, label, status, payment_status]) => (
            <button key={k} className={tab === k ? 'active' : ''} onClick={() => { setTab(k); setFilter({ ...filter, status, payment_status }); }}>{label}</button>
          ))}
        </div>
        <div className="toolbar">
          <input placeholder="Tìm mã đơn / khách / SĐT / email..." value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
          <select value={filter.source} onChange={(e) => setFilter({ ...filter, source: e.target.value })}>
            <option value="">Mọi nguồn</option>
            <option value="online">Khách đặt online</option>
            <option value="pos">Bán tại quầy</option>
          </select>
          {filter.status !== 'pending' && (
            <>
              <label className="inline">Từ <input type="date" value={filter.from} onChange={(e) => setFilter({ ...filter, from: e.target.value })} /></label>
              <label className="inline">Đến <input type="date" value={filter.to} onChange={(e) => setFilter({ ...filter, to: e.target.value })} /></label>
            </>
          )}
          <span className="muted">
            {rows.length} đơn{approved.length > 0 && <> • Doanh thu <b>{money(sum('total_amount'))}</b> • Lãi <b>{money(sum('profit'))}</b></>}
          </span>
        </div>
        {tab === 'unpaid' && (
          <div className="alert alert-info">Đơn khách đã đặt nhưng chưa thanh toán xong: hàng đang được GIỮ tới hạn thanh toán, quá hạn hệ thống tự hủy và nhả hàng.</div>
        )}
        {tab === 'pending' && !isStaff && rows.length > 0 && (
          <div className="alert alert-info">Đơn online do <b>nhân viên</b> duyệt. Admin theo dõi ai duyệt đơn nào ở mục “Nhân viên duyệt đơn”.</div>
        )}
        <table className="table">
          <thead>
            <tr>
              <th>Mã</th><th>Thời gian</th><th>Nguồn</th><th>Khách hàng</th><th className="right">SL</th>
              <th className="right">Tiền hàng</th><th className="right">Khách trả</th><th className="right">Lợi nhuận</th><th>Trạng thái</th><th>Người bán / duyệt</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={10} className="muted">Không có đơn nào.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className="clickable" onClick={() => openDetail(r.id)}>
                <td><code>{r.code}</code></td>
                <td>{dateTime(r.order_date)}</td>
                <td>{r.source === 'online' ? '🌐 Online' : '🏪 Tại quầy'}</td>
                <td>{r.customer_name}{r.phone && <><br /><small className="muted">{r.phone}{r.province_name && ` • ${r.province_name}`}</small></>}</td>
                <td className="right">{num(r.total_qty)}</td>
                <td className="right">{money(r.total_amount)}</td>
                <td className="right">{money(r.grand_total)}<br /><small className="muted">{PAYMENT_METHOD[r.payment_method]}</small></td>
                <td className="right text-success">{r.status === 'approved' ? money(r.profit) : '–'}</td>
                <td><StatusBadge s={r.status} />{r.payment_status !== 'paid' && <><br /><PayBadge s={r.payment_status} /></>}</td>
                <td>{r.source === 'pos' ? r.user_name : r.approver_name || <span className="muted">–</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {creating && (
        <Modal title="Bán tại quầy" onClose={() => setCreating(false)} width={900}>
          <LineItemsForm mode="order" products={products} saving={saving} onSubmit={create} onCancel={() => setCreating(false)} />
        </Modal>
      )}

      {detail && (
        <Modal title={`Đơn ${detail.code}`} onClose={() => setDetail(null)} width={820}>
          <div className="info-grid">
            <div><small>Trạng thái</small><StatusBadge s={detail.status} /></div>
            <div><small>Thời gian đặt</small>{dateTime(detail.order_date)}</div>
            <div><small>Nguồn</small>{detail.source === 'online' ? 'Khách đặt online' : `Bán tại quầy – ${detail.user_name || ''}`}</div>
            <div><small>Khách hàng</small>{detail.customer_name} {detail.phone && `• ${detail.phone}`}{detail.email && <><br />{detail.email}</>}</div>
            {detail.address && <div><small>Giao đến</small>{detail.address}{detail.province_name && `, ${detail.province_name}`}</div>}
            <div><small>Thanh toán</small>{PAYMENT_METHOD[detail.payment_method]} – <PayBadge s={detail.payment_status} />
              {detail.paid_at && <><br /><small>lúc {dateTime(detail.paid_at)}</small></>}
              {detail.zp_trans_id && <><br /><small>Mã GD ZaloPay: {detail.zp_trans_id}</small></>}
              {detail.payment_status === 'unpaid' && detail.expires_at && <><br /><small>giữ hàng tới {dateTime(detail.expires_at)}</small></>}
            </div>
            {detail.note && <div><small>Ghi chú</small>{detail.note}</div>}
            {detail.source === 'online' && detail.approver_name && (
              <div>
                <small>{detail.status === 'rejected' ? 'Người từ chối' : 'Người duyệt'}</small>
                <b>{detail.approver_name}</b> lúc {dateTime(detail.approved_at)}
                <br /><small>sau {duration((new Date(detail.approved_at.replace(' ', 'T')) - new Date((detail.paid_at || detail.order_date).replace(' ', 'T'))) / 60000)} kể từ khi khách thanh toán</small>
              </div>
            )}
            {detail.reject_reason && <div><small>Lý do từ chối / hủy</small>{detail.reject_reason}</div>}
            {detail.cancelled_at && <div><small>Đã hủy</small>{detail.canceller_name || 'Hệ thống'} lúc {dateTime(detail.cancelled_at)}</div>}
          </div>

          <table className="table compact">
            <thead>
              <tr>
                <th>Sản phẩm</th><th className="right">SL</th><th className="right">Đơn giá</th>
                {detail.status === 'approved' && <th className="right">Giá vốn</th>}
                <th className="right">Thành tiền</th>
                <th>{detail.status === 'pending' ? 'Còn bán được' : 'Xuất từ lô (FEFO)'}</th>
              </tr>
            </thead>
            <tbody>
              {detail.items.map((i) => (
                <tr key={i.id}>
                  <td><span className="swatch" style={{ background: i.color_hex || 'transparent' }} /> {i.product_name}</td>
                  <td className="right">{num(i.quantity)} {i.unit}</td>
                  <td className="right">{money(i.unit_price)}</td>
                  {detail.status === 'approved' && <td className="right muted">{money(i.unit_cost)}</td>}
                  <td className="right">{money(i.quantity * i.unit_price)}</td>
                  <td className="small">
                    {detail.status === 'pending'
                      ? <span className={i.quantity > i.sellable ? 'text-danger' : 'text-success'}>{num(i.sellable)} {i.quantity > i.sellable && '– không đủ hàng'}</span>
                      : i.batches.map((b) => <div key={b.batch_code}>{b.batch_code} × {b.quantity} <span className="muted">(HSD {dateOnly(b.expiry_date)})</span></div>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="totals">
            <div><span>Tiền hàng (chưa VAT)</span><span>{money(detail.total_amount)}</span></div>
            <div><span>VAT {percent(detail.vat_rate)}</span><span>{money(detail.vat_amount)}</span></div>
            {detail.source === 'online' && <div><span>Phí ship – {detail.shipping_zone_label} ({num(detail.total_weight / 1000, 2)} kg)</span><span>{money(detail.shipping_fee)}</span></div>}
            <div className="grand"><b>Khách thanh toán</b><b>{money(detail.grand_total)}</b></div>
          </div>

          {detail.emails?.length > 0 && (
            <div className="email-list">
              <small className="muted">Email đã gửi khách:</small>
              {detail.emails.map((e) => (
                <div key={e.id}>✉ {e.subject} <small className="muted">– {dateTime(e.created_at)}</small>{' '}
                  {e.preview_url && <a href={e.preview_url} target="_blank" rel="noreferrer">xem</a>}
                  {e.status === 'failed' && <span className="text-danger"> (lỗi)</span>}</div>
              ))}
            </div>
          )}

          {lacking && <div className="alert alert-warning">Một số sản phẩm không đủ hàng còn hạn – nên từ chối hoặc liên hệ khách đổi màu / chuyển sang đặt trước.</div>}

          {rejecting !== null && (
            <div className="card" style={{ background: '#fef2f2' }}>
              <label>Lý do từ chối (gửi email cho khách; tiền sẽ được hoàn qua cổng thanh toán)
                <textarea rows={2} autoFocus value={rejecting} onChange={(e) => setRejecting(e.target.value)} />
              </label>
              <div className="actions">
                <button className="btn btn-light" onClick={() => setRejecting(null)}>Thôi</button>
                <button className="btn btn-danger" disabled={saving || !rejecting.trim()} onClick={() => act('reject', { reason: rejecting })}>Xác nhận từ chối</button>
              </div>
            </div>
          )}

          <div className="row-between">
            <div className="nowrap">
              {canApprove && isStaff && rejecting === null && (
                <>
                  <button className="btn btn-success" disabled={saving || lacking} onClick={() => act('approve', null, `Duyệt đơn ${detail.code}? Kho sẽ được trừ ngay.`)}>✔ Duyệt đơn</button>{' '}
                  <button className="btn btn-danger" disabled={saving} onClick={() => setRejecting('')}>✘ Từ chối</button>{' '}
                </>
              )}
              {canApprove && !isStaff && <span className="muted small">Chỉ nhân viên được duyệt / từ chối đơn.</span>}
              {detail.status === 'pending' && detail.payment_status === 'unpaid' && <span className="muted small">Khách chưa thanh toán – chưa thể duyệt. Quá hạn giữ hàng hệ thống tự hủy.</span>}
              {detail.payment_status === 'refund_pending' && (
                <button className="btn btn-light" disabled={saving} onClick={() => act('refunded', null, 'Xác nhận đã hoàn tiền thủ công cho khách?')}>Đánh dấu đã hoàn tiền</button>
              )}
              {detail.status === 'approved' && (
                <button className="btn btn-light" disabled={saving} onClick={() => { const reason = prompt(`Hủy đơn ${detail.code}? Hàng sẽ được hoàn về đúng lô đã xuất${detail.source === 'online' ? ', tiền hoàn cho khách' : ''}.\nLý do:`, 'Khách yêu cầu hủy'); if (reason !== null) act('cancel', { reason }); }}>Hủy đơn & hoàn kho</button>
              )}
            </div>
            <div className="total">
              Doanh thu: <b>{money(detail.total_amount)}</b>
              {detail.status === 'approved' && <> • Lãi: <b className="text-success">{money(detail.profit)}</b></>}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
