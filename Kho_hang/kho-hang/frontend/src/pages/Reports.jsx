import { useEffect, useState } from 'react';
import {
  Bar, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import api, { errMsg } from '../api';
import StatCard from '../components/StatCard';
import AttributeAnalysis from '../components/AttributeAnalysis';
import { COLORS, PIE_COLORS, daysAgo, exportCsv, money, num, shortMoney, toInputDate, today } from '../utils/format';

const PRESETS = [
  ['7 ngày', () => ({ from: daysAgo(6), to: today(), groupBy: 'day' })],
  ['30 ngày', () => ({ from: daysAgo(29), to: today(), groupBy: 'day' })],
  ['90 ngày', () => ({ from: daysAgo(89), to: today(), groupBy: 'week' })],
  ['Tháng này', () => { const d = new Date(); return { from: toInputDate(new Date(d.getFullYear(), d.getMonth(), 1)), to: today(), groupBy: 'day' }; }],
  ['Năm nay', () => ({ from: `${new Date().getFullYear()}-01-01`, to: today(), groupBy: 'month' })],
];

export default function Reports() {
  const [params, setParams] = useState(PRESETS[1][1]());
  const [data, setData] = useState(null);
  const [topSort, setTopSort] = useState('revenue');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!params.from || !params.to || params.from > params.to) return;
    setError('');
    Promise.all([
      api.get('/stats/summary', { params }),
      api.get('/stats/timeseries', { params }),
      api.get('/stats/by-category', { params }),
      api.get('/stats/top-products', { params: { ...params, limit: 10, sort: topSort } }),
    ])
      .then(([s, t, c, top]) => setData({ summary: s.data, series: t.data, categories: c.data, top: top.data }))
      .catch((e) => setError(errMsg(e)));
  }, [params, topSort]);

  const exportSeries = () =>
    exportCsv(`doanh-thu_${params.from}_${params.to}.csv`, data.series, [
      { key: 'period', label: 'Kỳ' },
      { key: 'orders', label: 'Số đơn' },
      { key: 'revenue', label: 'Doanh thu' },
      { key: 'cogs', label: 'Giá vốn' },
      { key: 'profit', label: 'Lợi nhuận' },
      { key: 'import_cost', label: 'Chi phí nhập hàng' },
    ]);

  const s = data?.summary;

  return (
    <>
      <div className="page-header">
        <h2>Báo cáo doanh thu – lợi nhuận – vốn</h2>
        {data && <button className="btn btn-light" onClick={exportSeries}>⬇ Xuất CSV</button>}
      </div>

      <div className="card toolbar">
        {PRESETS.map(([label, fn]) => (
          <button key={label} className="btn btn-light btn-sm" onClick={() => setParams(fn())}>{label}</button>
        ))}
        <label className="inline">Từ <input type="date" value={params.from} onChange={(e) => setParams({ ...params, from: e.target.value })} /></label>
        <label className="inline">Đến <input type="date" value={params.to} onChange={(e) => setParams({ ...params, to: e.target.value })} /></label>
        <label className="inline">Nhóm theo
          <select value={params.groupBy} onChange={(e) => setParams({ ...params, groupBy: e.target.value })}>
            <option value="day">Ngày</option>
            <option value="week">Tuần</option>
            <option value="month">Tháng</option>
            <option value="year">Năm</option>
          </select>
        </label>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}
      {!data ? <p className="muted">Đang tải...</p> : (
        <>
          <div className="stats-grid">
            <StatCard label="Doanh thu" value={money(s.revenue)} sub={`${num(s.order_count)} đơn hàng`} color={COLORS.revenue} />
            <StatCard label="Vốn (giá vốn hàng bán)" value={money(s.cogs)} color={COLORS.cogs} />
            <StatCard label="Lợi nhuận gộp" value={money(s.profit)} sub={`Biên LN ${s.profit_margin}%`} color={COLORS.profit} />
            <StatCard label="Tiền nhập hàng" value={money(s.import_cost)} sub={`${s.import_count} phiếu nhập`} color={COLORS.import} />
          </div>

          <div className="card">
            <h3>Doanh thu, vốn và lợi nhuận</h3>
            <ResponsiveContainer width="100%" height={340}>
              <ComposedChart data={data.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
                <XAxis dataKey="period" fontSize={12} />
                <YAxis tickFormatter={shortMoney} fontSize={12} />
                <Tooltip formatter={(v) => money(v)} />
                <Legend />
                <Bar dataKey="revenue" name="Doanh thu" fill={COLORS.revenue} radius={[3, 3, 0, 0]} />
                <Bar dataKey="cogs" name="Vốn (giá vốn)" fill={COLORS.cogs} radius={[3, 3, 0, 0]} />
                <Line type="monotone" dataKey="profit" name="Lợi nhuận" stroke={COLORS.profit} strokeWidth={3} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="grid-2">
            <div className="card">
              <h3>Dòng tiền: tiền nhập hàng vs doanh thu</h3>
              <ResponsiveContainer width="100%" height={280}>
                <ComposedChart data={data.series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
                  <XAxis dataKey="period" fontSize={11} />
                  <YAxis tickFormatter={shortMoney} fontSize={12} />
                  <Tooltip formatter={(v) => money(v)} />
                  <Legend />
                  <Bar dataKey="import_cost" name="Tiền nhập hàng" fill={COLORS.import} />
                  <Line type="monotone" dataKey="revenue" name="Doanh thu" stroke={COLORS.revenue} dot={false} strokeWidth={2} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <div className="card">
              <h3>Cơ cấu doanh thu theo danh mục</h3>
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie data={data.categories} dataKey="revenue" nameKey="category" outerRadius={95} innerRadius={50}
                    label={({ percent }) => `${(percent * 100).toFixed(0)}%`}>
                    {data.categories.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => money(v)} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          <AttributeAnalysis from={params.from} to={params.to} />

          <div className="card">
            <div className="row-between">
              <h3>Top 10 sản phẩm</h3>
              <select value={topSort} onChange={(e) => setTopSort(e.target.value)}>
                <option value="revenue">Theo doanh thu</option>
                <option value="profit">Theo lợi nhuận</option>
                <option value="quantity">Theo số lượng bán</option>
              </select>
            </div>
            <table className="table compact">
              <thead>
                <tr><th>#</th><th>Sản phẩm</th><th className="right">SL bán</th><th className="right">Doanh thu</th><th className="right">Giá vốn</th><th className="right">Lợi nhuận</th><th className="right">Biên LN</th></tr>
              </thead>
              <tbody>
                {data.top.map((p, i) => (
                  <tr key={p.id}>
                    <td>{i + 1}</td>
                    <td>{p.name}</td>
                    <td className="right">{num(p.quantity)}</td>
                    <td className="right">{money(p.revenue)}</td>
                    <td className="right">{money(p.cogs)}</td>
                    <td className="right text-success">{money(p.profit)}</td>
                    <td className="right">{p.revenue ? ((p.profit / p.revenue) * 100).toFixed(1) : 0}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
