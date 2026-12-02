import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import api, { errMsg } from '../api';
import StatCard from '../components/StatCard';
import { COLORS, daysAgo, duration, money, num, shortMoney, today } from '../utils/format';
import { currentUser } from '../utils/auth';

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const params = { from: daysAgo(29), to: today() };
    Promise.all([
      api.get('/stats/summary', { params }),
      api.get('/stats/timeseries', { params: { ...params, groupBy: 'day' } }),
      api.get('/stats/top-products', { params: { ...params, limit: 5 } }),
      api.get('/recommendations'),
      api.get('/stats/alerts'),
    ])
      .then(([s, t, top, rec, al]) => setData({ summary: s.data, series: t.data, top: top.data, rec: rec.data, alerts: al.data }))
      .catch((e) => setError(errMsg(e)));
  }, []);

  if (error) return <div className="alert alert-danger">{error}</div>;
  if (!data) return <p className="muted">Đang tải dữ liệu...</p>;
  const { summary: s, series, top, rec, alerts: a } = data;
  const isStaff = currentUser()?.role === 'staff';
  const waited = a.oldest_pending ? (Date.now() - new Date(a.oldest_pending.replace(' ', 'T'))) / 60000 : null;
  // Danh sách việc cần làm: [điều kiện hiện, link, nội dung, badge]
  const todos = [
    [a.pending_orders > 0, '/orders', `${a.pending_orders} đơn online đã thanh toán chờ duyệt${waited ? ` – đơn cũ nhất đã chờ ${duration(waited)}` : ''}`,
      isStaff ? 'Duyệt ngay' : 'Nhân viên duyệt'],
    [a.refund_pending > 0, '/orders', `${a.refund_pending} đơn đã hủy cần hoàn tiền thủ công (cổng thanh toán hoàn tiền lỗi)`, 'Xử lý'],
    [a.need_call > 0, '/preorders', `${a.need_call} khách đặt trước qua điện thoại cần gọi báo hàng đã về`, 'Gọi khách'],
    [a.arrived_preorders > 0, '/preorders', `${a.arrived_preorders} phiếu đặt trước đã có hàng, chờ khách xác nhận`, 'Xem'],
    [a.expired_batches > 0, '/batches', `${a.expired_batches} lô đã HẾT HẠN đang nằm trong kho – cần hủy`, 'Hủy hàng'],
    [a.critical_batches > 0, '/batches', `${a.critical_batches} lô còn ≤ ${a.thresholds.critical} ngày hạn dùng – nên giảm giá xả hàng`, 'Xem lô'],
    [a.waiting_preorders > 0, '/recommendations', `${a.waiting_preorders} phiếu đặt trước đang chờ hàng – đã cộng vào đề xuất nhập`, 'Đề xuất'],
  ].filter((t) => t[0]);
  const urgent = rec.items.filter((i) => i.status === 'out' || i.status === 'critical');

  return (
    <>
      <div className="page-header">
        <h2>Tổng quan 30 ngày gần nhất</h2>
        <span className="muted">{s.from} → {s.to}</span>
      </div>

      <div className="stats-grid">
        <StatCard label="Doanh thu" value={money(s.revenue)} sub={`${num(s.order_count)} đơn • TB ${money(s.avg_order_value)}/đơn`} color={COLORS.revenue} />
        <StatCard label="Giá vốn hàng bán" value={money(s.cogs)} sub={`${num(s.items_sold)} sản phẩm đã bán`} color={COLORS.cogs} />
        <StatCard label="Lợi nhuận gộp" value={money(s.profit)} sub={`Biên lợi nhuận ${s.profit_margin}%`} color={COLORS.profit} />
        <StatCard label="Chi phí nhập hàng" value={money(s.import_cost)} sub={`${s.import_count} phiếu nhập`} color={COLORS.import} />
        <StatCard label="Giá trị tồn kho" value={money(s.inventory_value)} sub={`${s.product_count} mặt hàng`} color="#0891b2" />
        <StatCard label="Cảnh báo tồn kho" value={`${rec.summary.out + rec.summary.critical} mặt hàng`} sub={`${rec.summary.out} hết • ${rec.summary.critical} sắp hết`} color="#ef4444" />
      </div>

      <div className="card">
        <h3>Việc cần xử lý</h3>
        {todos.length === 0 ? <p className="muted">Không có việc tồn đọng 🎉</p> : (
          <div className="alert-list">
            {todos.map(([, to, text, action]) => (
              <Link key={text} to={to}><span>{text}</span><span className="badge badge-info">{action} →</span></Link>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <h3>Doanh thu & lợi nhuận theo ngày</h3>
        <ResponsiveContainer width="100%" height={300}>
          <AreaChart data={series}>
            <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
            <XAxis dataKey="period" tickFormatter={(v) => v.slice(5)} fontSize={12} />
            <YAxis tickFormatter={shortMoney} fontSize={12} />
            <Tooltip formatter={(v) => money(v)} />
            <Legend />
            <Area type="monotone" dataKey="revenue" name="Doanh thu" stroke={COLORS.revenue} fill={COLORS.revenue} fillOpacity={0.15} />
            <Area type="monotone" dataKey="profit" name="Lợi nhuận" stroke={COLORS.profit} fill={COLORS.profit} fillOpacity={0.25} />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <div className="grid-2">
        <div className="card">
          <h3>Top 5 sản phẩm theo doanh thu</h3>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={top} layout="vertical" margin={{ left: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
              <XAxis type="number" tickFormatter={shortMoney} fontSize={12} />
              <YAxis type="category" dataKey="name" width={150} fontSize={12} />
              <Tooltip formatter={(v) => money(v)} />
              <Bar dataKey="revenue" name="Doanh thu" fill={COLORS.revenue} radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="card">
          <div className="row-between">
            <h3>Cần nhập hàng gấp</h3>
            <Link to="/recommendations">Xem tất cả →</Link>
          </div>
          {urgent.length === 0 ? (
            <p className="muted">Không có mặt hàng nào cần nhập gấp 🎉</p>
          ) : (
            <table className="table compact">
              <thead>
                <tr><th>Sản phẩm</th><th className="right">Tồn</th><th className="right">Đề xuất nhập</th><th>Trạng thái</th></tr>
              </thead>
              <tbody>
                {urgent.slice(0, 7).map((i) => (
                  <tr key={i.id}>
                    <td>{i.name}</td>
                    <td className="right">{num(i.stock)}</td>
                    <td className="right"><b>{num(i.suggested_qty)}</b> {i.unit}</td>
                    <td><span className={`badge badge-${i.status}`}>{i.status_label}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
}
