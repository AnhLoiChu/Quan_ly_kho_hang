import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api, { errMsg } from '../api';
import { COLORS, money, num } from '../utils/format';

const DIMS = [['color_family', 'Theo tông màu'], ['collection', 'Theo bộ sưu tập']];

/**
 * Phân tích bán hàng & tồn kho theo TÔNG MÀU hoặc BỘ SƯU TẬP.
 *  - Biểu đồ 1: số lượng bán (độ lớn -> 1 màu duy nhất)
 *  - Biểu đồ 2: số ngày tồn = tồn kho / bán TB mỗi ngày (cao = tồn nhiều, bán chậm)
 *  Hai thước đo khác đơn vị nên vẽ 2 biểu đồ riêng, không gộp chung 2 trục.
 */
export default function AttributeAnalysis({ from, to }) {
  const [dim, setDim] = useState('color_family');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!from || !to || from > to) return;
    api.get('/stats/by-attribute', { params: { dim, from, to } }).then((r) => setData(r.data)).catch((e) => setError(errMsg(e)));
  }, [dim, from, to]);

  if (error) return <div className="alert alert-danger">{error}</div>;
  if (!data) return null;

  const isColor = dim === 'color_family';
  const label = isColor ? 'tông' : 'bộ sưu tập';
  const best = data.rows.find((r) => r.name === data.best);
  const slow = data.rows.find((r) => r.name === data.slowest);
  const coverRows = data.rows.filter((r) => r.days_of_cover !== null && r.stock > 0).sort((a, b) => b.days_of_cover - a.days_of_cover);
  const Swatch = ({ hex }) => (isColor && hex ? <span className="swatch" style={{ background: hex }} /> : null);
  const height = Math.max(200, data.rows.length * 30);

  return (
    <div className="card">
      <div className="row-between">
        <h3>Phân tích theo màu & bộ sưu tập</h3>
        <div className="tabs" style={{ margin: 0 }}>
          {DIMS.map(([k, l]) => <button key={k} className={dim === k ? 'active' : ''} onClick={() => setDim(k)}>{l}</button>)}
        </div>
      </div>

      <div className="insight">
        {best && (
          <div>
            <small className="muted">Bán chạy nhất</small>
            <b><Swatch hex={best.sample_hex} /> {best.name}</b>
            <small>{num(best.quantity)} sp • {best.revenue_share}% doanh thu • TB {best.avg_daily}/ngày</small>
          </div>
        )}
        {slow && (
          <div>
            <small className="muted">Tồn nhiều nhất (so với tốc độ bán)</small>
            <b><Swatch hex={slow.sample_hex} /> {slow.name}</b>
            <small>{num(slow.stock)} sp tồn • {slow.days_of_cover === null ? 'không bán được trong kỳ' : `đủ bán ${slow.days_of_cover} ngày`}</small>
          </div>
        )}
        <div>
          <small className="muted">Nhận xét</small>
          <p style={{ margin: '4px 0 0' }}>
            {best && slow && best.name !== slow.name
              ? <>“{best.name} bán chạy nhất, {slow.name} tồn nhiều” – nên ưu tiên nhập {label} {best.name}, hạn chế nhập & đẩy bán {label} {slow.name}.</>
              : 'Chưa đủ dữ liệu để so sánh.'}
          </p>
        </div>
      </div>

      <div className="grid-2">
        <div>
          <h4 className="muted">Số lượng bán ({data.days} ngày)</h4>
          <ResponsiveContainer width="100%" height={height}>
            <BarChart data={data.rows} layout="vertical" margin={{ left: 10, right: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#eee" horizontal={false} />
              <XAxis type="number" fontSize={12} allowDecimals={false} />
              <YAxis type="category" dataKey="name" width={140} fontSize={12} />
              <Tooltip formatter={(v) => [num(v), 'Đã bán']} cursor={{ fill: '#f1f5f9' }} />
              <Bar dataKey="quantity" fill={COLORS.revenue} radius={[0, 4, 4, 0]} barSize={16} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div>
          <h4 className="muted">Số ngày tồn kho (tồn ÷ bán TB/ngày) – càng cao càng chậm</h4>
          <ResponsiveContainer width="100%" height={height}>
            <BarChart data={coverRows} layout="vertical" margin={{ left: 10, right: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#eee" horizontal={false} />
              <XAxis type="number" fontSize={12} allowDecimals={false} />
              <YAxis type="category" dataKey="name" width={140} fontSize={12} />
              <Tooltip formatter={(v) => [`${num(v)} ngày`, 'Đủ bán']} cursor={{ fill: '#f1f5f9' }} />
              <Bar dataKey="days_of_cover" fill={COLORS.cogs} radius={[0, 4, 4, 0]} barSize={16} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <table className="table compact">
        <thead>
          <tr>
            <th>{isColor ? 'Tông màu' : 'Bộ sưu tập'}</th><th className="right">Số mã</th><th className="right">Đã bán</th>
            <th className="right">Doanh thu</th><th className="right">% DT</th><th className="right">Lợi nhuận</th>
            <th className="right">Tồn còn hạn</th><th className="right">Giá trị tồn</th><th className="right">Số ngày tồn</th><th className="right">Khách đặt trước</th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r) => (
            <tr key={r.name}>
              <td><Swatch hex={r.sample_hex} /> {r.name}</td>
              <td className="right">{r.sku_count}</td>
              <td className="right">{num(r.quantity)}</td>
              <td className="right">{money(r.revenue)}</td>
              <td className="right">{r.revenue_share}%</td>
              <td className="right text-success">{money(r.profit)}</td>
              <td className="right">{num(r.stock)}</td>
              <td className="right">{money(r.stock_value)}</td>
              <td className="right">{r.days_of_cover === null ? (r.stock > 0 ? 'không bán được' : '–') : `${r.days_of_cover} ngày`}</td>
              <td className="right">{r.preorder_qty || '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
