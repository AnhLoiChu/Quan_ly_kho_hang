import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api, { errMsg } from '../api';
import Modal from '../components/Modal';
import { useCart } from '../utils/cart';
import { money } from '../utils/format';

const EMPTY_PRE = { quantity: 1, customer_name: '', email: '', phone: '', note: '' };

/**
 * Cửa hàng công khai cho khách vãng lai:
 *  - Xem son/phấn theo bộ sưu tập, lọc theo loại / tông màu
 *  - Số "có thể mua" lấy từ KHO THẬT (tồn còn hạn − hàng đang giữ cho đơn khác)
 *  - Thêm vào giỏ không vượt quá số có thể mua -> sang trang Thanh toán
 *  - Hết hàng -> đặt trước bằng email, hàng về hệ thống tự gửi email báo
 */
export default function Shop() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { cart, add, replace, subtotal, count } = useCart();
  const [products, setProducts] = useState([]);
  const [options, setOptions] = useState({ categories: [], collections: [], color_families: [] });
  const [filter, setFilter] = useState({ search: '', category_id: '', collection: '', color_family: '' });
  const [preorder, setPreorder] = useState(null); // { product, ...EMPTY_PRE }
  const [message, setMessage] = useState(null);

  const load = () => api.get('/shop/products', { params: filter }).then((r) => setProducts(r.data));
  useEffect(() => { api.get('/shop/options').then((r) => setOptions(r.data)); }, []);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [filter]);

  // Khách bấm link "Đặt mua ngay" trong email hàng về: /shop?preorder=DT...
  useEffect(() => {
    const code = params.get('preorder');
    if (!code) return;
    api.get(`/shop/preorders/${code}`).then(({ data: p }) => {
      if (p.status !== 'arrived') {
        setMessage(['warning', p.status === 'converted' ? `Phiếu ${code} đã được dùng để đặt hàng.` : `Phiếu ${code} chưa có hàng hoặc đã hủy.`]);
        return;
      }
      // giỏ chỉ gồm món đã đặt trước (phần hàng đang được giữ riêng cho khách)
      replace([{ product_id: p.product_id, quantity: p.quantity, name: p.name, price: Number(p.sale_price), hex: p.color_hex, img: p.image_url, available: p.quantity }]);
      sessionStorage.setItem('preorder', JSON.stringify({ code: p.code, name: p.customer_name, email: p.email, phone: p.phone }));
      navigate('/checkout');
    }).catch((e) => setMessage(['danger', errMsg(e)]));
    setParams({}, { replace: true });
  }, []);

  const inCart = (id) => cart.find((x) => x.product_id === id)?.quantity || 0;

  const placePreorder = async (e) => {
    e.preventDefault();
    const { product, ...body } = preorder;
    try {
      const { data } = await api.post('/shop/preorders', { ...body, product_id: product.id });
      setPreorder(null);
      setMessage(['success', `Đã đặt trước (mã ${data.code}). Email xác nhận đã gửi tới ${body.email}; khi hàng về chúng tôi sẽ email cho bạn.`]);
    } catch (err) {
      alert(errMsg(err));
    }
  };

  const groups = products.reduce((g, p) => ((g[p.collection || 'Khác'] ||= []).push(p), g), {});
  const stockLabel = (p) =>
    p.available <= 0 ? <span className="badge badge-out">Hết hàng</span>
      : p.available <= 5 ? <span className="badge badge-warning">Chỉ còn {p.available}</span>
      : <span className="badge badge-ok">Còn {p.available}</span>;

  return (
    <>
      {message && <div className={`alert alert-${message[0]}`} onClick={() => setMessage(null)}>{message[1]}</div>}

      <div className="card toolbar">
        <input placeholder="Tìm tên màu, mã màu..." value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
        <select value={filter.category_id} onChange={(e) => setFilter({ ...filter, category_id: e.target.value })}>
          <option value="">Mọi loại</option>
          {options.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={filter.collection} onChange={(e) => setFilter({ ...filter, collection: e.target.value })}>
          <option value="">Mọi bộ sưu tập</option>
          {options.collections.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select value={filter.color_family} onChange={(e) => setFilter({ ...filter, color_family: e.target.value })}>
          <option value="">Mọi tông màu</option>
          {options.color_families.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>

      <div className="shop-layout">
        <div>
          {Object.keys(groups).length === 0 && <p className="muted">Không có sản phẩm phù hợp.</p>}
          {Object.entries(groups).map(([col, list]) => (
            <div key={col}>
              <h3 className="collection-title">{col}</h3>
              <div className="product-grid">
                {list.map((p) => {
                  const left = p.available - inCart(p.id); // còn thêm được bao nhiêu nữa
                  return (
                    <div className="product-card" key={p.id}>
                      {p.image_url ? (
                        <div className="product-img">
                          <img src={p.image_url} alt={p.name} loading="lazy" />
                          <span className="swatch-dot" style={{ background: p.color_hex || 'transparent' }} title={p.color_family} />
                        </div>
                      ) : (
                        // chưa có ảnh (dòng sản phẩm đã ngừng bán trên web hãng) -> hiển thị ô màu thay thế
                        <div className="product-img no-img" style={{ background: p.color_hex || '#f1f5f9' }}>
                          <span>{p.shade_name || p.collection}</span>
                        </div>
                      )}
                      <div className="title">{[p.shade_code, p.shade_name].filter(Boolean).join(' · ') || p.name}</div>
                      <small className="muted">{p.category_name} • {p.color_family} • {p.weight_grams}g</small>
                      <div className="row-between" style={{ margin: 0 }}>
                        <span className="price">{money(p.sale_price)}</span>
                        {stockLabel(p)}
                      </div>
                      {p.available <= 0
                        ? <button className="btn btn-light" onClick={() => setPreorder({ product: p, ...EMPTY_PRE })}>⏳ Đặt trước</button>
                        : <button className="btn btn-primary" disabled={left <= 0} onClick={() => add(p)}>
                            {left <= 0 ? 'Đã đủ số có thể mua' : inCart(p.id) ? `+ Thêm (trong giỏ: ${inCart(p.id)})` : '+ Thêm vào giỏ'}
                          </button>}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="card cart">
          <h3>🛒 Giỏ hàng</h3>
          {cart.length === 0 ? <p className="muted">Chưa có sản phẩm.</p> : cart.map((x) => (
            <div className="cart-line" key={x.product_id}>
              {x.img ? <img className="thumb" src={x.img} alt="" /> : <span className="swatch" style={{ background: x.hex || 'transparent' }} />}
              <span className="name">{x.name}</span>
              <span className="nowrap">× {x.quantity}</span>
            </div>
          ))}
          <div className="row-between"><span>Tạm tính ({count} sp)</span><b>{money(subtotal)}</b></div>
          <Link to="/checkout" className={`btn btn-primary btn-block ${cart.length ? '' : 'disabled'}`}>Thanh toán →</Link>
          <p className="muted small">VAT và phí ship (theo tỉnh nhận & khối lượng) được tính ở bước thanh toán.</p>
        </div>
      </div>

      {preorder && (
        <Modal title="Đặt trước sản phẩm" onClose={() => setPreorder(null)}>
          <form onSubmit={placePreorder}>
            <p><span className="swatch" style={{ background: preorder.product.color_hex || 'transparent' }} /> <b>{preorder.product.name}</b><br />
              <small className="muted">{money(preorder.product.sale_price)} – hiện đang hết hàng</small></p>
            <div className="form-grid">
              <label>Họ tên *<input required value={preorder.customer_name} onChange={(e) => setPreorder({ ...preorder, customer_name: e.target.value })} /></label>
              <label>Email * (nhận thông báo)<input type="email" required value={preorder.email} onChange={(e) => setPreorder({ ...preorder, email: e.target.value })} /></label>
              <label>Số điện thoại<input value={preorder.phone} onChange={(e) => setPreorder({ ...preorder, phone: e.target.value })} /></label>
              <label>Số lượng<input type="number" min="1" max="50" required value={preorder.quantity} onChange={(e) => setPreorder({ ...preorder, quantity: e.target.value })} /></label>
            </div>
            <p className="muted small">Bạn chưa phải thanh toán. Khi hàng về, hệ thống email cho bạn kèm link đặt mua; phần hàng được giữ riêng cho bạn. Ai đặt trước được ưu tiên trước.</p>
            <div className="actions">
              <button type="button" className="btn btn-light" onClick={() => setPreorder(null)}>Hủy</button>
              <button className="btn btn-primary">Xác nhận đặt trước</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
