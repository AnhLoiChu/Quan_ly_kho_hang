import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api, { errMsg } from '../api';
import { dateTime, money } from '../utils/format';

/**
 * Cổng thanh toán GIẢ LẬP – chỉ để demo khi không có Internet / không muốn dùng ZaloPay sandbox.
 * Đóng vai trang của cổng thanh toán: khách bấm "Thanh toán" hoặc "Hủy" rồi quay về web bán hàng.
 */
export default function MockPay() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const ref = params.get('ref');
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get(`/shop/payments/mock/${ref}`).then((r) => setInfo(r.data)).catch((e) => setError(errMsg(e)));
  }, [ref]);

  const act = async (action) => {
    setBusy(true);
    try {
      await api.post(`/shop/payments/mock/${ref}`, { action });
      navigate('/payment/result', { replace: true });
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  };

  return (
    <div className="mockpay">
      <div className="mockpay-card">
        <div className="mockpay-head">💳 Cổng thanh toán GIẢ LẬP</div>
        {error && <div className="alert alert-danger">{error}</div>}
        {info && (
          <>
            <p>Đơn hàng <b>{info.code}</b></p>
            <div className="mockpay-amount">{money(info.grand_total)}</div>
            {info.payment_status !== 'unpaid' || info.status !== 'pending' ? (
              <div className="alert alert-info">Giao dịch này đã được xử lý.</div>
            ) : (
              <>
                <p className="muted small">Hết hạn lúc {dateTime(info.expires_at)}. Đây là trang mô phỏng – không trừ tiền thật.</p>
                <button className="btn btn-success btn-block" disabled={busy} onClick={() => act('pay')}>✔ Thanh toán thành công</button>
                <button className="btn btn-light btn-block" disabled={busy} onClick={() => act('cancel')} style={{ marginTop: 8 }}>✘ Hủy giao dịch</button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
