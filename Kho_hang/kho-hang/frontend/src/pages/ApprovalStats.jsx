import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api, { errMsg } from '../api';
import StatCard from '../components/StatCard';
import { COLORS, ORDER_STATUS, dateTime, daysAgo, duration, money, num, today } from '../utils/format';

/**
 * (ADMIN) Theo dõi nhân viên duyệt đơn online:
 * ai duyệt / từ chối bao nhiêu đơn, giá trị đơn đã duyệt, thời gian xử lý trung bình,
 * và lịch sử từng đơn: ai duyệt, lúc nào, sau bao lâu.
 */
export default function ApprovalStats() {
  const [range, setRange] = useState({ from: daysAgo(29), to: today() });
  const [data, setData] = useState(null);
  const [staffFilter, setStaffFilter] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!range.from || !range.to || range.from > range.to) return;
    api.get('/stats/approvals', { params: range }).then((r) => setData(r.data)).catch((e) => setError(errMsg(e)));
  }, [range]);

  if (error) return <div className="alert alert-danger">{error}</div>;
  if (!data) return <p className="muted">Đang tải...</p>;

  const totalHandled = data.staff.reduce((s, x) => s + Number(x.approved) + Number(x.rejected), 0);
  const fastest = [...data.staff].filter((s) => s.avg_minutes !== null).sort((a, b) => a.avg_minutes - b.avg_minutes)[0];
  const history = staffFilter ? data.history.filter((h) => h.approver_name === staffFilter) : data.history;
  const waitMins = data.pending.oldest ? (Date.now() - new Date(data.pending.oldest.replace(' ', 'T'))) / 60000 : null;

  return (
    <>
      <div className="page-header">
        <h2>Nhân viên duyệt đơn</h2>
        <div className="toolbar" style={{ margin: 0 }}>
          <label className="inline">Từ <input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></label>
          <label className="inline">Đến <input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></label>
        </div>
      </div>

      <div className="stats-grid">
        <StatCard label="Đơn online đã xử lý" value={num(totalHandled)} sub={`${data.staff.length} nhân viên`} color={COLORS.revenue} />
        <StatCard label="Xử lý nhanh nhất" value={fastest?.full_name || '–'} sub={fastest ? `TB ${duration(fastest.avg_minutes)}/đơn` : ''} color={COLORS.profit} />
        <StatCard label="Đơn đang chờ duyệt" value={num(data.pending.count)} sub={waitMins ? `đơn cũ nhất đã chờ ${duration(waitMins)}` : 'không có đơn tồn'} color="#f59e0b" />
      </div>

      <div className="grid-2">
        <div className="card">
          <h3>Hiệu suất từng nhân viên</h3>
          <table className="table compact">
            <thead>
              <tr>
                <th>Nhân viên</th><th className="right">Duyệt</th><th className="right">Từ chối</th>
                <th className="right">Giá trị đã duyệt</th><th className="right">TG xử lý TB</th><th className="right">Bán tại quầy</th>
              </tr>
            </thead>
            <tbody>
              {data.staff.map((s) => (
                <tr key={s.id} className="clickable" onClick={() => setStaffFilter(staffFilter === s.full_name ? '' : s.full_name)}>
                  <td><b>{s.full_name}</b><br /><small className="muted">@{s.username}</small></td>
                  <td className="right">{num(s.approved)}</td>
                  <td className="right">{num(s.rejected)}</td>
                  <td className="right">{money(s.approved_value)}</td>
                  <td className="right">{duration(s.avg_minutes)}</td>
                  <td className="right">{num(s.pos_orders)} đơn<br /><small className="muted">{money(s.pos_revenue)}</small></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">“Duyệt” gồm cả đơn đã duyệt nhưng sau đó bị hủy. Bấm vào một nhân viên để lọc lịch sử bên dưới.</p>
        </div>
        <div className="card">
          <h3>Số đơn online đã duyệt theo nhân viên</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={data.staff} layout="vertical" margin={{ left: 10, right: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#eee" horizontal={false} />
              <XAxis type="number" allowDecimals={false} fontSize={12} />
              <YAxis type="category" dataKey="full_name" width={120} fontSize={12} />
              <Tooltip formatter={(v) => [num(v), 'Đơn đã duyệt']} cursor={{ fill: '#f1f5f9' }} />
              <Bar dataKey="approved" fill={COLORS.revenue} radius={[0, 4, 4, 0]} barSize={22} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card">
        <div className="row-between">
          <h3>Lịch sử duyệt / từ chối {staffFilter && `– ${staffFilter}`}</h3>
          <select value={staffFilter} onChange={(e) => setStaffFilter(e.target.value)}>
            <option value="">Tất cả nhân viên</option>
            {data.staff.map((s) => <option key={s.id} value={s.full_name}>{s.full_name}</option>)}
          </select>
        </div>
        <table className="table compact">
          <thead>
            <tr><th>Mã đơn</th><th>Khách</th><th className="right">Giá trị</th><th>Đặt lúc</th><th>Xử lý lúc</th><th className="right">Sau</th><th>Nhân viên</th><th>Kết quả</th></tr>
          </thead>
          <tbody>
            {history.map((h) => (
              <tr key={h.id}>
                <td><code>{h.code}</code></td>
                <td>{h.customer_name}</td>
                <td className="right">{money(h.total_amount)}</td>
                <td className="nowrap">{dateTime(h.order_date)}</td>
                <td className="nowrap">{dateTime(h.approved_at)}</td>
                <td className="right nowrap">{duration(h.minutes)}</td>
                <td><b>{h.approver_name}</b></td>
                <td>
                  <span className={`badge ${ORDER_STATUS[h.status][1]}`}>{h.status === 'cancelled' ? 'Đã duyệt → hủy' : ORDER_STATUS[h.status][0]}</span>
                  {h.reject_reason && <><br /><small className="muted">{h.reject_reason}</small></>}
                  {h.canceller_name && <><br /><small className="muted">hủy bởi {h.canceller_name}</small></>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
