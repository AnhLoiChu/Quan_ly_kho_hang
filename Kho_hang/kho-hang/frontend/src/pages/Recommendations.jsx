import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts';
import api, { errMsg } from '../api';
import StatCard from '../components/StatCard';
import { money, num } from '../utils/format';

const STATUS_TABS = [
  ['all', 'Tất cả'],
  ['need', 'Cần nhập'],
  ['out', 'Hết hàng'],
  ['critical', 'Sắp hết'],
  ['warning', 'Nên nhập sớm'],
  ['overstock', 'Bán chậm'],
  ['ok', 'Đủ hàng'],
];

export default function Recommendations() {
  const navigate = useNavigate();
  const [params, setParams] = useState({ days: 30, review: 14, service: 0.95 });
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('need');
  const [selected, setSelected] = useState(new Set());
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/recommendations', { params })
      .then((r) => {
        setData(r.data);
        setSelected(new Set(r.data.items.filter((i) => i.suggested_qty > 0).map((i) => i.id)));
      })
      .catch((e) => setError(errMsg(e)));
  }, [params]);

  const items = useMemo(() => {
    if (!data) return [];
    if (tab === 'all') return data.items;
    if (tab === 'need') return data.items.filter((i) => i.suggested_qty > 0);
    return data.items.filter((i) => i.status === tab);
  }, [data, tab]);

  const toggle = (id) => {
    const s = new Set(selected);
    s.has(id) ? s.delete(id) : s.add(id);
    setSelected(s);
  };

  // Chuyển các mặt hàng đã chọn sang trang Nhập hàng (điền sẵn form)
  const createImport = () => {
    const chosen = data.items.filter((i) => selected.has(i.id) && i.suggested_qty > 0);
    if (!chosen.length) return alert('Chưa chọn mặt hàng nào');
    // gợi ý nhà cung cấp phổ biến nhất trong danh sách
    const count = {};
    chosen.forEach((i) => i.supplier_id && (count[i.supplier_id] = (count[i.supplier_id] || 0) + 1));
    const supplier_id = Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    navigate('/imports', {
      state: {
        prefill: {
          supplier_id,
          items: chosen.map((i) => ({ product_id: i.id, quantity: i.suggested_qty, unit_cost: Math.round(i.cost_price) })),
        },
      },
    });
  };

  const chartData = (data?.items || [])
    .filter((i) => i.suggested_qty > 0)
    .slice(0, 12)
    .map((i) => ({ name: i.sku, 'Tồn kho': i.stock, 'Điểm đặt hàng (ROP)': i.reorder_point, 'Đề xuất nhập': i.suggested_qty }));

  const selectedCost = data ? data.items.filter((i) => selected.has(i.id)).reduce((s, i) => s + i.suggested_cost, 0) : 0;

  return (
    <>
      <div className="page-header">
        <h2>Đề xuất nhập hàng</h2>
        <button className="btn btn-primary" onClick={createImport} disabled={!selected.size}>
          📥 Tạo phiếu nhập từ {selected.size} mặt hàng đã chọn
        </button>
      </div>

      <div className="card toolbar">
        <label className="inline">Dữ liệu bán
          <select value={params.days} onChange={(e) => setParams({ ...params, days: Number(e.target.value) })}>
            {[14, 30, 60, 90].map((d) => <option key={d} value={d}>{d} ngày gần nhất</option>)}
          </select>
        </label>
        <label className="inline">Nhập đủ dùng cho
          <select value={params.review} onChange={(e) => setParams({ ...params, review: Number(e.target.value) })}>
            {[7, 14, 30].map((d) => <option key={d} value={d}>{d} ngày</option>)}
          </select>
        </label>
        <label className="inline">Mức phục vụ
          <select value={params.service} onChange={(e) => setParams({ ...params, service: Number(e.target.value) })}>
            <option value={0.9}>90% (z=1.28)</option>
            <option value={0.95}>95% (z=1.65)</option>
            <option value={0.99}>99% (z=2.33)</option>
          </select>
        </label>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}
      {data && (
        <>
          <div className="stats-grid">
            <StatCard label="Hết hàng" value={data.summary.out} color="#ef4444" />
            <StatCard label="Sắp hết – nhập ngay" value={data.summary.critical} color="#f97316" />
            <StatCard label="Nên nhập sớm" value={data.summary.warning} color="#eab308" />
            <StatCard label="Bán chậm – hạn chế nhập" value={data.summary.overstock} color="#64748b" />
            <StatCard label="Vốn cần cho đơn đã chọn" value={money(selectedCost)} sub={`Tổng đề xuất: ${money(data.total_suggested_cost)}`} color="#9333ea" />
          </div>

          {chartData.length > 0 && (
            <div className="card">
              <h3>Tồn kho so với điểm đặt hàng lại</h3>
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
                  <XAxis dataKey="name" fontSize={12} />
                  <YAxis fontSize={12} />
                  <Tooltip />
                  <Legend />
                  <ReferenceLine y={0} stroke="#999" />
                  <Bar dataKey="Tồn kho" fill="#0891b2" />
                  <Bar dataKey="Điểm đặt hàng (ROP)" fill="#f97316" />
                  <Bar dataKey="Đề xuất nhập" fill="#16a34a" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="card">
            <div className="tabs">
              {STATUS_TABS.map(([k, label]) => (
                <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{label}</button>
              ))}
            </div>
            <div className="table-scroll">
              <table className="table compact">
                <thead>
                  <tr>
                    <th></th><th>Sản phẩm</th><th>ABC</th>
                    <th className="right" title="Tồn kho CÒN HẠN sử dụng (không tính lô hết hạn)">Tồn</th>
                    <th className="right" title="Bán trung bình/ngày trong kỳ">TB/ngày</th>
                    <th className="right" title="So sánh 7 ngày gần nhất với trung bình kỳ">Xu hướng</th>
                    <th className="right" title="Dự báo = 0.6×TB 7 ngày + 0.4×TB kỳ">Dự báo/ngày</th>
                    <th className="right" title="Số ngày còn bán được">Còn bán</th>
                    <th className="right" title="Tồn kho an toàn">SS</th>
                    <th className="right" title="Điểm đặt hàng lại">ROP</th>
                    <th className="right">Đề xuất nhập</th>
                    <th className="right">Vốn cần</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((i) => (
                    <tr key={i.id}>
                      <td><input type="checkbox" disabled={!i.suggested_qty} checked={selected.has(i.id)} onChange={() => toggle(i.id)} /></td>
                      <td>
                        {i.name}<br />
                        <small className="muted">{i.sku} • chờ hàng {i.lead_time_days} ngày{i.note ? ` • ${i.note}` : ''}</small>
                      </td>
                      <td><span className={`abc abc-${i.abc_class}`}>{i.abc_class}</span></td>
                      <td className="right">{num(i.stock)}</td>
                      <td className="right">{num(i.avg_daily, 1)}</td>
                      <td className={`right ${i.trend_pct > 0 ? 'text-success' : i.trend_pct < 0 ? 'text-danger' : ''}`}>
                        {i.trend_pct === null ? '–' : `${i.trend_pct > 0 ? '▲' : i.trend_pct < 0 ? '▼' : ''} ${Math.abs(i.trend_pct)}%`}
                      </td>
                      <td className="right">{num(i.forecast_daily, 1)}</td>
                      <td className="right">{i.days_of_cover === null ? '∞' : `${num(i.days_of_cover, 1)} ngày`}</td>
                      <td className="right">{num(i.safety_stock)}</td>
                      <td className="right">{num(i.reorder_point)}</td>
                      <td className="right"><b>{i.suggested_qty ? `${num(i.suggested_qty)} ${i.unit}` : '–'}</b></td>
                      <td className="right">{i.suggested_cost ? money(i.suggested_cost) : '–'}</td>
                      <td><span className={`badge badge-${i.status}`}>{i.status_label}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card explain">
            <h3>Cách hệ thống tính đề xuất</h3>
            <ul>
              <li><b>Dự báo nhu cầu/ngày</b> D = 0.6 × (TB 7 ngày gần nhất) + 0.4 × (TB {data.params.windowDays} ngày) — ưu tiên xu hướng gần đây.</li>
              <li><b>Tồn kho an toàn</b> SS = z × σ × √L, với σ là độ lệch chuẩn lượng bán/ngày, L là thời gian chờ hàng, z = {data.params.z}.</li>
              <li><b>Điểm đặt hàng lại</b> ROP = D × L + SS. Khi tồn kho ≤ ROP → cần nhập ngay.</li>
              <li><b>Tồn kho</b> chỉ tính hàng <b>còn hạn sử dụng</b> (lô hết hạn không bán được) và chỉ tính doanh số của đơn <b>đã duyệt</b>.</li>
              <li><b>Số lượng đề xuất</b> Q = D × (L + {data.params.reviewDays}) + SS − tồn kho hiện tại <b>+ P</b>, với P là số lượng khách đang <b>đặt trước</b> (luôn cần nhập vì đã có người chờ mua).</li>
              <li><b>Phân loại ABC</b>: A = nhóm tạo 80% doanh thu (ưu tiên cao), B = 15% tiếp theo, C = 5% còn lại.</li>
              <li>Mặt hàng còn đủ bán hơn 90 ngày hoặc không bán được trong kỳ → <b>bán chậm</b>, không đề xuất nhập.</li>
            </ul>
          </div>
        </>
      )}
    </>
  );
}
