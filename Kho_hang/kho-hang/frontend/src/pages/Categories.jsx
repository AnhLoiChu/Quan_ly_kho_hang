import { useEffect, useState } from 'react';
import api, { errMsg } from '../api';

// Bảng CRUD đơn giản dùng chung cho Danh mục và Nhà cung cấp
function SimpleCrud({ title, endpoint, fields }) {
  const empty = Object.fromEntries(fields.map((f) => [f.key, '']));
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState(empty);

  const load = () => api.get(endpoint).then((r) => setRows(r.data));
  useEffect(() => { load(); }, []);

  const save = async (e) => {
    e.preventDefault();
    try {
      if (form.id) await api.put(`${endpoint}/${form.id}`, form);
      else await api.post(endpoint, form);
      setForm(empty);
      load();
    } catch (err) {
      alert(errMsg(err));
    }
  };

  const remove = async (r) => {
    if (!confirm(`Xóa "${r.name}"?`)) return;
    try {
      await api.delete(`${endpoint}/${r.id}`);
      load();
    } catch (err) {
      alert(errMsg(err));
    }
  };

  return (
    <div className="card">
      <h3>{title}</h3>
      <form className="inline-form" onSubmit={save}>
        {fields.map((f) => (
          <input key={f.key} placeholder={f.label} required={f.required} value={form[f.key] || ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
        ))}
        <button className="btn btn-primary">{form.id ? 'Cập nhật' : 'Thêm'}</button>
        {form.id && <button type="button" className="btn btn-light" onClick={() => setForm(empty)}>Hủy</button>}
      </form>
      <table className="table compact">
        <thead>
          <tr>{fields.map((f) => <th key={f.key}>{f.label}</th>)}<th></th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              {fields.map((f) => <td key={f.key}>{r[f.key]}</td>)}
              <td className="nowrap">
                <button className="btn btn-light btn-sm" onClick={() => setForm(r)}>Sửa</button>{' '}
                <button className="btn btn-danger btn-sm" onClick={() => remove(r)}>Xóa</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Categories() {
  return (
    <>
      <div className="page-header"><h2>Danh mục & Nhà cung cấp</h2></div>
      <SimpleCrud
        title="Danh mục sản phẩm"
        endpoint="/categories"
        fields={[{ key: 'name', label: 'Tên danh mục', required: true }, { key: 'description', label: 'Mô tả' }]}
      />
      <SimpleCrud
        title="Nhà cung cấp"
        endpoint="/suppliers"
        fields={[
          { key: 'name', label: 'Tên nhà cung cấp', required: true },
          { key: 'phone', label: 'Điện thoại' },
          { key: 'email', label: 'Email' },
          { key: 'address', label: 'Địa chỉ' },
        ]}
      />
    </>
  );
}
