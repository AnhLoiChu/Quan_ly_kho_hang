import { useEffect, useState } from 'react';
import api, { errMsg } from '../api';
import Modal from '../components/Modal';
import { money, num } from '../utils/format';

const EMPTY = {
  sku: '', name: '', category_id: '', supplier_id: '', unit: 'thỏi', cost_price: 0, sale_price: 0, min_stock: 6, lead_time_days: 14, weight_grams: 80,
  collection: '', shade_code: '', shade_name: '', color_family: '', color_hex: '', image_url: '',
};

// Ô tròn hiển thị màu sản phẩm (mã hex gần đúng)
const Swatch = ({ hex }) => <span className="swatch" style={{ background: hex || 'transparent' }} title={hex || 'Chưa có màu'} />;

export default function Products() {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [options, setOptions] = useState({ collections: [], color_families: [] });
  const [filter, setFilter] = useState({ search: '', category_id: '', collection: '', color_family: '', stock_status: '' });
  const [editing, setEditing] = useState(null); // null | object
  const [error, setError] = useState('');

  const load = () =>
    api.get('/products', { params: filter }).then((r) => setItems(r.data)).catch((e) => setError(errMsg(e)));

  useEffect(() => {
    api.get('/categories').then((r) => setCategories(r.data));
    api.get('/suppliers').then((r) => setSuppliers(r.data));
  }, []);
  const loadOptions = () => api.get('/products/options').then((r) => setOptions(r.data));
  useEffect(() => { loadOptions(); }, []);
  useEffect(() => {
    const t = setTimeout(load, 250); // debounce khi gõ tìm kiếm
    return () => clearTimeout(t);
  }, [filter]);

  const save = async (e) => {
    e.preventDefault();
    try {
      if (editing.id) await api.put(`/products/${editing.id}`, editing);
      else await api.post('/products', editing);
      setEditing(null);
      load();
      loadOptions(); // có thể vừa thêm bộ sưu tập / tông màu mới
    } catch (err) {
      alert(errMsg(err));
    }
  };

  const remove = async (p) => {
    if (!confirm(`Ngừng kinh doanh "${p.name}"?`)) return;
    await api.delete(`/products/${p.id}`);
    load();
  };

  const stockBadge = (p) =>
    p.stock <= 0 ? <span className="badge badge-out">Hết hàng</span>
      : p.stock <= p.min_stock ? <span className="badge badge-critical">Sắp hết</span>
      : <span className="badge badge-ok">Còn hàng</span>;

  const set = (k) => (e) => setEditing({ ...editing, [k]: e.target.value });
  const totalValue = items.reduce((s, p) => s + Number(p.stock_value), 0);

  return (
    <>
      <div className="page-header">
        <h2>Quản lý sản phẩm</h2>
        <button className="btn btn-primary" onClick={() => setEditing({ ...EMPTY })}>+ Thêm sản phẩm</button>
      </div>
      {error && <div className="alert alert-danger">{error}</div>}

      <div className="card">
        <div className="toolbar">
          <input placeholder="Tìm theo tên, SKU, mã/tên màu..." value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
          <select value={filter.category_id} onChange={(e) => setFilter({ ...filter, category_id: e.target.value })}>
            <option value="">Tất cả danh mục</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={filter.collection} onChange={(e) => setFilter({ ...filter, collection: e.target.value })}>
            <option value="">Tất cả bộ sưu tập</option>
            {options.collections.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={filter.color_family} onChange={(e) => setFilter({ ...filter, color_family: e.target.value })}>
            <option value="">Mọi tông màu</option>
            {options.color_families.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={filter.stock_status} onChange={(e) => setFilter({ ...filter, stock_status: e.target.value })}>
            <option value="">Mọi tình trạng</option>
            <option value="low">Sắp hết</option>
            <option value="out">Hết hàng</option>
          </select>
          <span className="muted">{items.length} sản phẩm • Giá trị tồn: <b>{money(totalValue)}</b></span>
        </div>

        <table className="table">
          <thead>
            <tr>
              <th>SKU</th><th>Ảnh</th><th>Tên sản phẩm</th><th>Bộ sưu tập / Loại</th><th>Màu</th>
              <th className="right">Giá vốn</th><th className="right">Giá bán</th>
              <th className="right">Tồn kho</th><th>Tình trạng</th><th></th>
            </tr>
          </thead>
          <tbody>
            {items.map((p) => (
              <tr key={p.id}>
                <td><code>{p.sku}</code></td>
                <td>{p.image_url ? <img className="thumb" src={p.image_url} alt="" /> : <Swatch hex={p.color_hex} />}</td>
                <td>{p.name}<br /><small className="muted">{p.supplier_name}</small></td>
                <td>{p.collection || '—'}<br /><small className="muted">{p.category_name}</small></td>
                <td className="nowrap">
                  <Swatch hex={p.color_hex} /> {p.color_family || '—'}
                  {(p.shade_code || p.shade_name) && <><br /><small className="muted">{[p.shade_code, p.shade_name].filter(Boolean).join(' · ')}</small></>}
                </td>
                <td className="right">{money(p.cost_price)}</td>
                <td className="right">{money(p.sale_price)}</td>
                <td className="right">{num(p.stock)} {p.unit}<br /><small className="muted">min {p.min_stock}{p.reserved > 0 && ` • giữ ${p.reserved}`}</small></td>
                <td>{stockBadge(p)}</td>
                <td className="nowrap">
                  <button className="btn btn-light btn-sm" onClick={() => setEditing({ ...p })}>Sửa</button>{' '}
                  <button className="btn btn-danger btn-sm" onClick={() => remove(p)}>Xóa</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <Modal title={editing.id ? 'Sửa sản phẩm' : 'Thêm sản phẩm'} onClose={() => setEditing(null)} width={640}>
          <form onSubmit={save}>
            <div className="form-grid">
              <label>Mã SKU *<input required value={editing.sku} onChange={set('sku')} /></label>
              <label>Tên sản phẩm *<input required value={editing.name} onChange={set('name')} /></label>
              <label>Danh mục
                <select value={editing.category_id || ''} onChange={set('category_id')}>
                  <option value="">-- Chọn --</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label>Nhà cung cấp
                <select value={editing.supplier_id || ''} onChange={set('supplier_id')}>
                  <option value="">-- Chọn --</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <label>Bộ sưu tập
                <input list="dl-collections" value={editing.collection || ''} onChange={set('collection')} placeholder="VD: Little Angel" />
              </label>
              <label>Tông màu
                <input list="dl-families" value={editing.color_family || ''} onChange={set('color_family')} placeholder="VD: Hồng, Đỏ, Nude..." />
              </label>
              <label>Mã màu của hãng<input value={editing.shade_code || ''} onChange={set('shade_code')} placeholder="VD: C03" /></label>
              <label>Tên màu<input value={editing.shade_name || ''} onChange={set('shade_name')} placeholder="VD: Radiant Seraph" /></label>
              <label>Màu hiển thị
                <span className="color-input">
                  <input type="color" value={editing.color_hex || '#cccccc'} onChange={set('color_hex')} />
                  <input value={editing.color_hex || ''} onChange={set('color_hex')} placeholder="#RRGGBB" />
                </span>
              </label>
              <label>Đơn vị tính<input value={editing.unit} onChange={set('unit')} /></label>
              <label>Giá vốn (VNĐ)<input type="number" min="0" value={editing.cost_price} onChange={set('cost_price')} /></label>
              <label>Giá bán (VNĐ, chưa VAT)<input type="number" min="0" value={editing.sale_price} onChange={set('sale_price')} /></label>
              <label>Tồn kho tối thiểu<input type="number" min="0" value={editing.min_stock} onChange={set('min_stock')} /></label>
              <label>Khối lượng kèm hộp (gram) – tính phí ship<input type="number" min="1" max="5000" required value={editing.weight_grams} onChange={set('weight_grams')} /></label>
              <label>Thời gian chờ hàng (ngày)<input type="number" min="1" value={editing.lead_time_days} onChange={set('lead_time_days')} /></label>
              <label style={{ gridColumn: '1 / -1' }}>Ảnh sản phẩm (đường dẫn)
                <span className="color-input">
                  {editing.image_url && <img className="thumb" src={editing.image_url} alt="" />}
                  <input value={editing.image_url || ''} onChange={set('image_url')} placeholder="/images/products/FK-SR01.jpg hoặc https://..." />
                </span>
              </label>
            </div>
            <datalist id="dl-collections">{options.collections.map((c) => <option key={c} value={c} />)}</datalist>
            <datalist id="dl-families">{options.color_families.map((c) => <option key={c} value={c} />)}</datalist>
            <p className="muted small">
              Tồn kho chỉ thay đổi qua phiếu nhập/hóa đơn bán. Giá vốn sẽ tự cập nhật theo bình quân gia quyền khi nhập hàng.
            </p>
            <div className="actions">
              <button type="button" className="btn btn-light" onClick={() => setEditing(null)}>Hủy</button>
              <button className="btn btn-primary">Lưu</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
