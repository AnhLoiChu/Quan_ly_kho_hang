/**
 * =====================================================================
 *  CỔNG THANH TOÁN
 * =====================================================================
 *  1) ZaloPay (môi trường SANDBOX – tiền ảo) – API v2
 *     Tài liệu: https://developers.zalopay.vn/v2/general/overview.html
 *     Luồng:
 *       a. Server gọi /v2/create (ký HMAC-SHA256 bằng key1) -> nhận order_url
 *       b. Trình duyệt chuyển khách sang order_url (cổng ZaloPay) để thanh toán
 *       c. Xong, ZaloPay chuyển khách về redirecturl (trang /payment/result của web)
 *       d. Server gọi /v2/query để HỎI LẠI ZaloPay trạng thái thật (không tin tham số
 *          trên URL vì khách có thể sửa) -> cập nhật đơn đã thanh toán
 *       (callback server-to-server cũng được hỗ trợ nếu web chạy trên domain public)
 *  2) mock – cổng GIẢ LẬP để demo khi không có Internet (bật bằng PAYMENT_METHODS)
 * =====================================================================
 */
const crypto = require('crypto');

const ZP = {
  appId: Number(process.env.ZALOPAY_APP_ID || 2554),
  key1: process.env.ZALOPAY_KEY1 || 'sdngKKJmqEMzvh5QQcdD2A9XBSKUNaYn',
  key2: process.env.ZALOPAY_KEY2 || 'trMrHtvjo6myautxDUiAcYsVtaeQ8nhf',
  endpoint: process.env.ZALOPAY_ENDPOINT || 'https://sb-openapi.zalopay.vn',
};
const APP_URL = process.env.APP_URL || 'http://localhost:5173'; // địa chỉ frontend để cổng thanh toán quay về
const PAYMENT_HOLD_MINUTES = 15; // giữ hàng cho khách trong lúc thanh toán (đơn ZaloPay cũng hết hạn sau 15 phút)

const METHODS = {
  zalopay: 'ZaloPay (sandbox – thẻ ATM/Visa test)',
  mock: 'Thanh toán giả lập (demo offline)',
};
// Các phương thức đang bật, VD: PAYMENT_METHODS=zalopay,mock
const enabledMethods = () =>
  (process.env.PAYMENT_METHODS || 'zalopay,mock').split(',').map((s) => s.trim()).filter((m) => METHODS[m]);

const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest('hex');

// yymmdd theo giờ Việt Nam (GMT+7) – tiền tố bắt buộc của app_trans_id
const vnDate = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(2, 10).replace(/-/g, '');

async function zpPost(path, params) {
  const res = await fetch(ZP.endpoint + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(15000),
  });
  return res.json();
}

/**
 * Tạo giao dịch ZaloPay cho 1 đơn
 * @returns { payment_ref (app_trans_id), payment_url }
 */
async function zalopayCreate(order, items) {
  const appTransId = `${vnDate()}_${order.code}`;
  const params = {
    app_id: ZP.appId,
    app_user: (order.email || 'guest').slice(0, 50),
    app_trans_id: appTransId,
    app_time: Date.now(),
    amount: Math.round(order.grand_total),
    item: JSON.stringify(items.map((i) => ({ itemid: i.sku, itemname: i.name.slice(0, 50), itemprice: i.unit_price, itemquantity: i.quantity }))),
    embed_data: JSON.stringify({ redirecturl: `${APP_URL}/payment/result` }),
    description: `Mushie Mushie Cosmetic - Thanh toan don hang #${order.code}`,
    bank_code: '',
    expire_duration_seconds: PAYMENT_HOLD_MINUTES * 60,
    callback_url: process.env.ZALOPAY_CALLBACK_URL || '',
  };
  params.mac = hmac(ZP.key1, [params.app_id, params.app_trans_id, params.app_user, params.amount, params.app_time, params.embed_data, params.item].join('|'));
  const r = await zpPost('/v2/create', params);
  if (r.return_code !== 1) throw new Error(`ZaloPay từ chối tạo giao dịch: ${r.sub_return_message || r.return_message}`);
  return { payment_ref: appTransId, payment_url: r.order_url };
}

/**
 * Hỏi ZaloPay trạng thái giao dịch
 * @returns { status: 'paid' | 'failed' | 'processing', zp_trans_id, amount }
 */
async function zalopayQuery(appTransId) {
  const params = { app_id: ZP.appId, app_trans_id: appTransId };
  params.mac = hmac(ZP.key1, [ZP.appId, appTransId, ZP.key1].join('|'));
  const r = await zpPost('/v2/query', params);
  const status = r.return_code === 1 ? 'paid' : r.return_code === 3 ? 'processing' : 'failed';
  return { status, zp_trans_id: r.zp_trans_id ? String(r.zp_trans_id) : null, amount: r.amount, message: r.sub_return_message || r.return_message };
}

// Kiểm tra callback ZaloPay gửi về (ký bằng key2)
function zalopayVerifyCallback(data, mac) {
  return hmac(ZP.key2, data) === mac;
}

/**
 * Hoàn tiền ZaloPay
 * @returns 'refunded' | 'refund_pending'
 */
async function zalopayRefund(zpTransId, amount, description) {
  const timestamp = Date.now();
  const params = {
    app_id: ZP.appId,
    m_refund_id: `${vnDate()}_${ZP.appId}_${timestamp}${Math.floor(Math.random() * 1000)}`,
    zp_trans_id: zpTransId,
    amount: Math.round(amount),
    timestamp,
    description: description.slice(0, 100),
  };
  params.mac = hmac(ZP.key1, [params.app_id, params.zp_trans_id, params.amount, params.description, params.timestamp].join('|'));
  const r = await zpPost('/v2/refund', params);
  if (r.return_code === 1) return 'refunded';
  if (r.return_code === 3) return 'refund_pending';
  throw new Error(r.sub_return_message || r.return_message || 'Hoàn tiền thất bại');
}

/**
 * Tạo phiên thanh toán theo phương thức khách chọn
 */
async function createPayment(method, order, items) {
  if (method === 'zalopay') return zalopayCreate(order, items);
  if (method === 'mock') {
    const token = crypto.randomBytes(12).toString('hex');
    return { payment_ref: `MOCK_${token}`, payment_url: `${APP_URL}/payment/mock?ref=MOCK_${token}` };
  }
  throw new Error('Phương thức thanh toán không hợp lệ');
}

/**
 * Hoàn tiền cho đơn đã thanh toán (khi nhân viên từ chối / hủy đơn)
 * Không ném lỗi: nếu cổng thanh toán lỗi thì trả 'refund_pending' để nhân viên xử lý thủ công.
 */
async function refundPayment(order) {
  if (order.payment_status !== 'paid') return order.payment_status;
  if (order.payment_method === 'cash') return 'refunded'; // bán tại quầy: trả tiền mặt tại chỗ
  if (order.payment_method === 'mock') return 'refunded';
  try {
    return await zalopayRefund(order.zp_trans_id, order.grand_total, `Hoan tien don ${order.code}`);
  } catch (e) {
    console.error('Hoàn tiền ZaloPay lỗi:', e.message);
    return 'refund_pending';
  }
}

module.exports = {
  METHODS, enabledMethods, PAYMENT_HOLD_MINUTES, APP_URL,
  createPayment, zalopayQuery, zalopayVerifyCallback, refundPayment,
};
