import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api, { errMsg } from '../api';
import OrderView from '../components/OrderView';
import { lastOrder, useCart } from '../utils/cart';

/**
 * Trang khách quay về sau khi thanh toán.
 *  - ZaloPay chuyển về kèm ?apptransid=...&status=... -> KHÔNG tin status trên URL,
 *    gọi server để server hỏi lại ZaloPay (/v2/query) trạng thái thật.
 *  - Cổng giả lập chuyển về /payment/result (không tham số) -> tra cứu đơn vừa đặt.
 */
export default function PaymentResult() {
  const [params] = useSearchParams();
  const { clear } = useCart();
  const [order, setOrder] = useState(null);
  const [gateway, setGateway] = useState(null);
  const [error, setError] = useState('');

  const check = async () => {
    setError('');
    try {
      const apptransid = params.get('apptransid');
      if (apptransid) {
        const { data } = await api.post('/shop/payments/zalopay/return', { apptransid });
        setGateway(data.gateway);
        setOrder(data.order);
      } else {
        const last = lastOrder();
        if (!last) throw new Error('Không tìm thấy đơn vừa đặt – hãy dùng mục Tra cứu đơn');
        const { data } = await api.get('/shop/orders/lookup', { params: last });
        setOrder(data);
      }
    } catch (e) {
      setError(errMsg(e));
    }
  };
  useEffect(() => { check(); }, []);
  // thanh toán xong -> xóa giỏ hàng
  useEffect(() => { if (order && order.payment_status === 'paid') clear(); }, [order?.payment_status]);

  if (error) return <div className="alert alert-danger">{error} <Link to="/track">Tra cứu đơn →</Link></div>;
  if (!order) return <p className="muted">Đang kiểm tra kết quả thanh toán với cổng thanh toán...</p>;

  const paid = order.payment_status === 'paid' || order.status === 'approved';
  return (
    <div className="narrow">
      {paid && <div className="alert alert-success">🎉 Thanh toán thành công! Email xác nhận đã được gửi tới <b>{order.email}</b>. Cửa hàng sẽ xác nhận và giao hàng sớm.</div>}
      {!paid && order.status === 'pending' && (
        <div className="alert alert-warning">
          {gateway === 'processing' ? 'Giao dịch đang được cổng thanh toán xử lý.' : 'Đơn hàng chưa được thanh toán.'}{' '}
          Bạn có thể tiếp tục thanh toán trước khi hết thời gian giữ hàng.{' '}
          <button className="btn btn-light btn-sm" onClick={check}>Kiểm tra lại</button>
        </div>
      )}
      {['cancelled', 'rejected'].includes(order.status) && <div className="alert alert-danger">Đơn hàng đã bị hủy{order.reject_reason ? `: ${order.reject_reason}` : ''}.</div>}
      <OrderView order={order} />
      <Link to="/shop" className="btn btn-light">← Tiếp tục mua sắm</Link>
    </div>
  );
}
