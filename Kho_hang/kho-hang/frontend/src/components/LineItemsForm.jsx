import { useState } from 'react';
import { money, num, toInputDate } from '../utils/format';

/**
 * Form dùng chung cho Phiếu nhập (mode="import") và Hóa đơn bán (mode="order")
 */
export default function LineItemsForm({ mode, products, suppliers = [], initial = {}, onSubmit, onCancel, saving }) {
  const isImport = mode === 'import';
  const priceKey = isImport ? 'unit_cost' : 'unit_price';
  // Nhập hàng: mỗi dòng là 1 lô -> cần số lô (tùy chọn) và hạn sử dụng (bắt buộc)
  const emptyLine = isImport
    ? { product_id: '', quantity: 1, [priceKey]: '', batch_code: '', expiry_date: '' }
    : { product_id: '', quantity: 1, [priceKey]: '' };
  const minExpiry = (() => { const d = new Date(); d.setDate(d.getDate() + 1); return toInputDate(d); })();
  // Bán: chỉ tính hàng CÓ THỂ BÁN = còn hạn − đang giữ cho đơn online / khách đặt trước
  const avail = (pr) => pr.available ?? pr.sellable ?? pr.stock;

  const [header, setHeader] = useState({
    supplier_id: initial.supplier_id || '',
    customer_name: '',
    note: '',
  });
  const [lines, setLines] = useState(initial.items?.length ? initial.items.map((it) => ({ ...emptyLine, ...it })) : [emptyLine]);

  const productOf = (id) => products.find((p) => p.id === Number(id));

  const updateLine = (idx, patch) => {
    setLines((ls) =>
      ls.map((l, i) => {
        if (i !== idx) return l;
        const next = { ...l, ...patch };
        // chọn sản phẩm -> tự điền giá mặc định
        if (patch.product_id !== undefined) {
          const p = productOf(patch.product_id);
          next[priceKey] = p ? (isImport ? p.cost_price : p.sale_price) : '';
        }
        return next;
      })
    );
  };

  const total = lines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l[priceKey] || 0), 0);

  const submit = (e) => {
    e.preventDefault();
    const items = lines
      .filter((l) => l.product_id)
      .map((l) => ({
        product_id: Number(l.product_id), quantity: Number(l.quantity), [priceKey]: Number(l[priceKey]),
        ...(isImport ? { batch_code: l.batch_code, expiry_date: l.expiry_date } : {}),
      }));
    onSubmit({ ...header, items });
  };

  return (
    <form onSubmit={submit}>
      <div className="form-grid">
        {isImport ? (
          <label>
            Nhà cung cấp
            <select value={header.supplier_id} onChange={(e) => setHeader({ ...header, supplier_id: e.target.value })}>
              <option value="">-- Chọn nhà cung cấp --</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>
        ) : (
          <label>
            Khách hàng
            <input placeholder="Khách lẻ" value={header.customer_name} onChange={(e) => setHeader({ ...header, customer_name: e.target.value })} />
          </label>
        )}
        <label>
          Ghi chú
          <input value={header.note} onChange={(e) => setHeader({ ...header, note: e.target.value })} />
        </label>
      </div>

      <table className="table compact">
        <thead>
          <tr>
            <th style={{ width: isImport ? '34%' : '45%' }}>Sản phẩm</th>
            <th>Số lượng</th>
            <th>{isImport ? 'Giá nhập' : 'Đơn giá'}</th>
            {isImport && <><th>Số lô</th><th>Hạn sử dụng *</th></>}
            <th className="right">Thành tiền</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => {
            const p = productOf(l.product_id);
            const over = !isImport && p && Number(l.quantity) > avail(p);
            return (
              <tr key={i}>
                <td>
                  <select required value={l.product_id} onChange={(e) => updateLine(i, { product_id: e.target.value })}>
                    <option value="">-- Chọn sản phẩm --</option>
                    {products.map((pr) => (
                      <option key={pr.id} value={pr.id} disabled={!isImport && avail(pr) <= 0}>
                        {pr.sku} - {pr.name} ({isImport ? 'tồn' : 'còn bán được'} {num(isImport ? pr.stock : avail(pr))})
                      </option>
                    ))}
                  </select>
                  {over && <small className="text-danger">Vượt số hàng còn hạn ({avail(p)})</small>}
                </td>
                <td>
                  <input type="number" min="1" required value={l.quantity} onChange={(e) => updateLine(i, { quantity: e.target.value })} />
                </td>
                <td>
                  <input type="number" min="0" required value={l[priceKey]} onChange={(e) => updateLine(i, { [priceKey]: e.target.value })} />
                </td>
                {isImport && (
                  <>
                    <td><input placeholder="Tự sinh" value={l.batch_code} onChange={(e) => updateLine(i, { batch_code: e.target.value })} /></td>
                    <td><input type="date" required min={minExpiry} value={l.expiry_date} onChange={(e) => updateLine(i, { expiry_date: e.target.value })} /></td>
                  </>
                )}
                <td className="right">{money(Number(l.quantity || 0) * Number(l[priceKey] || 0))}</td>
                <td>
                  <button type="button" className="icon-btn" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, j) => j !== i))}>🗑</button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="row-between">
        <button type="button" className="btn btn-light" onClick={() => setLines([...lines, emptyLine])}>+ Thêm dòng</button>
        <div className="total">Tổng cộng: <b>{money(total)}</b></div>
      </div>

      <div className="actions">
        <button type="button" className="btn btn-light" onClick={onCancel}>Hủy</button>
        <button className="btn btn-primary" disabled={saving}>{saving ? 'Đang lưu...' : isImport ? 'Lưu phiếu nhập' : 'Lưu hóa đơn'}</button>
      </div>
    </form>
  );
}
