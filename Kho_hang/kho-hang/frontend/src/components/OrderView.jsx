import { ORDER_STATUS, PAYMENT_METHOD, PAYMENT_STATUS, dateTime, money, num, percent } from '../utils/format';

// Trạng thái đơn theo cách khách dễ hiểu (gộp trạng thái đơn + thanh toán)
export function customerStatus(o) {
  if (o.status === 'pending' && o.payment_status === 'unpaid') return ['Chờ thanh toán', 'badge-warning'];
  if (o.status === 'pending') return ['Đã thanh toán – chờ cửa hàng xác nhận', 'badge-info'];
  if (o.status === 'approved') return ['Đã xác nhận – đang giao hàng', 'badge-ok'];
  return ORDER_STATUS[o.status];
}

/**
 * Hiển thị 1 đơn hàng cho KHÁCH (trang kết quả thanh toán & tra cứu đơn).
 * Dữ liệu từ API công khai – không có giá vốn / lợi nhuận.
 */
export default function OrderView({ order: o }) {
  const [label, cls] = customerStatus(o);
  const pay = PAYMENT_STATUS[o.payment_status];
  return (
    <div className="card">
      <div className="row-between">
        <h3>Đơn hàng <code>{o.code}</code></h3>
        <span className={`badge ${cls}`}>{label}</span>
      </div>
      <div className="info-grid">
        <div><small>Đặt lúc</small>{dateTime(o.order_date)}</div>
        <div><small>Thanh toán</small>{PAYMENT_METHOD[o.payment_method]} – <span className={`badge ${pay[1]}`}>{pay[0]}</span>
          {o.paid_at && <><br /><small>lúc {dateTime(o.paid_at)}</small></>}</div>
        <div><small>Người nhận</small>{o.customer_name} • {o.phone}<br />{o.email}</div>
        <div><small>Giao đến</small>{o.address}, {o.province}</div>
        {o.reject_reason && <div><small>Lý do hủy</small>{o.reject_reason}</div>}
        {o.payment_url && o.expires_at && <div><small>Giữ hàng tới</small>{dateTime(o.expires_at)}</div>}
      </div>

      <table className="table compact">
        <thead><tr><th>Sản phẩm</th><th className="right">SL</th><th className="right">Đơn giá</th><th className="right">Thành tiền</th></tr></thead>
        <tbody>
          {o.items.map((i, k) => (
            <tr key={k}>
              <td><span className="swatch" style={{ background: i.color_hex || 'transparent' }} /> {i.name}</td>
              <td className="right">{num(i.quantity)}</td>
              <td className="right">{money(i.unit_price)}</td>
              <td className="right">{money(i.quantity * i.unit_price)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="totals">
        <div><span>Tạm tính (chưa VAT)</span><span>{money(o.subtotal)}</span></div>
        <div><span>VAT {percent(o.vat_rate)}</span><span>{money(o.vat_amount)}</span></div>
        <div><span>Phí ship – {o.shipping_zone} ({num(o.total_weight / 1000, 2)} kg)</span><span>{money(o.shipping_fee)}</span></div>
        <div className="grand"><b>Tổng thanh toán</b><b>{money(o.grand_total)}</b></div>
      </div>

      {o.payment_url && (
        <a className="btn btn-primary" href={o.payment_url}>Tiếp tục thanh toán →</a>
      )}

      {o.emails?.length > 0 && (
        <div className="email-list">
          <small className="muted">Email đã gửi tới {o.email}:</small>
          {o.emails.map((e, k) => (
            <div key={k}>
              ✉ {e.subject} <small className="muted">– {dateTime(e.created_at)}</small>{' '}
              {e.preview_url && <a href={e.preview_url} target="_blank" rel="noreferrer">xem nội dung</a>}
              {e.status === 'failed' && <span className="text-danger"> (gửi lỗi)</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
