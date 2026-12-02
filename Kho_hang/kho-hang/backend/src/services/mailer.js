/**
 * =====================================================================
 *  GỬI EMAIL CHO KHÁCH
 * =====================================================================
 *  - Có cấu hình SMTP trong .env (SMTP_HOST, SMTP_USER, SMTP_PASS...) -> gửi thật
 *    (VD Gmail: SMTP_HOST=smtp.gmail.com, SMTP_PORT=465, dùng "Mật khẩu ứng dụng")
 *  - Chưa cấu hình -> dùng hộp thư TEST Ethereal (nodemailer tạo tự động): email không tới
 *    hộp thư thật nhưng có link "preview" để xem đúng nội dung đã gửi -> tiện demo.
 *  Mọi email đều được ghi vào bảng email_logs (trang "Email đã gửi").
 *  Gửi email KHÔNG nằm trong transaction và không làm hỏng nghiệp vụ nếu lỗi.
 * =====================================================================
 */
const nodemailer = require('nodemailer');
const pool = require('../config/db');
const { APP_URL } = require('./payment');
const { findProvince } = require('./shipping');

let transporterPromise = null;
function getTransporter() {
  if (!transporterPromise) {
    transporterPromise = (async () => {
      if (process.env.SMTP_HOST) {
        return nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT) || 587,
          secure: Number(process.env.SMTP_PORT) === 465,
          auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
        });
      }
      const test = await nodemailer.createTestAccount(); // hộp thư test Ethereal
      console.log('✉ Chưa cấu hình SMTP – dùng hộp thư test Ethereal:', test.user);
      return nodemailer.createTransport({ host: test.smtp.host, port: test.smtp.port, secure: test.smtp.secure, auth: { user: test.user, pass: test.pass } });
    })().catch((e) => {
      transporterPromise = null; // lần sau thử lại
      throw e;
    });
  }
  return transporterPromise;
}

async function sendMail({ to, subject, html, kind, orderId = null, preorderId = null }) {
  if (!to) return null;
  let status = 'sent', preview = null, error = null;
  try {
    const t = await getTransporter();
    const info = await t.sendMail({ from: process.env.MAIL_FROM || '"Mushie Mushie Cosmetic" <no-reply@mushiemushie.test>', to, subject, html });
    preview = nodemailer.getTestMessageUrl(info) || null;
  } catch (e) {
    status = 'failed';
    error = e.message.slice(0, 250);
    console.error('✉ Gửi email lỗi:', e.message);
  }
  await pool.query(
    'INSERT INTO email_logs (to_email, subject, kind, order_id, preorder_id, status, preview_url, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [to, subject, kind, orderId, preorderId, status, preview, error]
  );
  return { status, preview_url: preview };
}

// ---------- Mẫu email ----------
const vnd = (n) => new Intl.NumberFormat('vi-VN').format(Math.round(Number(n) || 0)) + ' ₫';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const wrap = (title, body) => `
<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#1e293b">
  <div style="background:#be185d;color:#fff;padding:16px 20px;border-radius:10px 10px 0 0;font-size:20px">🍄 Mushie Mushie Cosmetic</div>
  <div style="border:1px solid #e2e8f0;border-top:0;padding:20px;border-radius:0 0 10px 10px">
    <h2 style="margin-top:0">${title}</h2>${body}
    <p style="color:#64748b;font-size:12px;margin-top:24px">Email tự động – vui lòng không trả lời. Tra cứu đơn: <a href="${APP_URL}/track">${APP_URL}/track</a></p>
  </div>
</div>`;

async function loadOrder(orderId) {
  const [[o]] = await pool.query('SELECT * FROM orders WHERE id = ?', [orderId]);
  const [items] = await pool.query(
    'SELECT oi.quantity, oi.unit_price, p.name, p.color_hex FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?',
    [orderId]
  );
  return { o, items };
}

const orderTable = (o, items) => `
<table style="width:100%;border-collapse:collapse;font-size:14px">
  ${items.map((i) => `<tr><td style="padding:6px 0;border-bottom:1px solid #f1f5f9">
      <span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:${esc(i.color_hex || '#ddd')}"></span>
      ${esc(i.name)} × ${i.quantity}</td><td style="text-align:right;border-bottom:1px solid #f1f5f9">${vnd(i.quantity * i.unit_price)}</td></tr>`).join('')}
  <tr><td style="padding:6px 0">Tạm tính (chưa VAT)</td><td style="text-align:right">${vnd(o.total_amount)}</td></tr>
  <tr><td>VAT ${Math.round(o.vat_rate * 100)}%</td><td style="text-align:right">${vnd(o.vat_amount)}</td></tr>
  <tr><td>Phí vận chuyển (${(o.total_weight / 1000).toFixed(2)} kg)</td><td style="text-align:right">${vnd(o.shipping_fee)}</td></tr>
  <tr><td style="padding-top:8px"><b>Tổng thanh toán</b></td><td style="text-align:right;padding-top:8px"><b>${vnd(o.grand_total)}</b></td></tr>
</table>
<p><b>Giao đến:</b> ${esc(o.customer_name)} – ${esc(o.phone)}<br>${esc(o.address)}, ${esc(findProvince(o.province)?.name || o.province)}</p>
<p><b>Mã đơn:</b> ${o.code}</p>`;

async function sendOrderPaid(orderId) {
  const { o, items } = await loadOrder(orderId);
  return sendMail({
    to: o.email, kind: 'order_paid', orderId,
    subject: `Xác nhận thanh toán đơn hàng ${o.code}`,
    html: wrap('Cảm ơn bạn đã đặt hàng!', `<p>Chào ${esc(o.customer_name)}, chúng tôi đã nhận được thanh toán <b>${vnd(o.grand_total)}</b> qua ${o.payment_method === 'zalopay' ? 'ZaloPay' : 'cổng thanh toán'}. Đơn hàng đang chờ nhân viên xác nhận và đóng gói.</p>${orderTable(o, items)}`),
  });
}

async function sendOrderApproved(orderId) {
  const { o, items } = await loadOrder(orderId);
  return sendMail({
    to: o.email, kind: 'order_approved', orderId,
    subject: `Đơn hàng ${o.code} đã được xác nhận`,
    html: wrap('Đơn hàng đã được xác nhận 🎉', `<p>Đơn hàng của bạn đã được nhân viên xác nhận và đang được chuẩn bị giao.</p>${orderTable(o, items)}`),
  });
}

async function sendOrderRejected(orderId, reason) {
  const { o, items } = await loadOrder(orderId);
  const refund = o.payment_status === 'refunded' ? `Số tiền <b>${vnd(o.grand_total)}</b> đã được hoàn về tài khoản thanh toán của bạn.`
    : o.payment_status === 'refund_pending' ? `Cửa hàng đang xử lý hoàn lại <b>${vnd(o.grand_total)}</b> cho bạn.` : '';
  return sendMail({
    to: o.email, kind: 'order_rejected', orderId,
    subject: `Đơn hàng ${o.code} đã bị hủy`,
    html: wrap('Rất tiếc, đơn hàng đã bị hủy', `<p>Lý do: <b>${esc(reason)}</b></p><p>${refund}</p>${orderTable(o, items)}`),
  });
}

async function sendPreorderCreated(preorderId) {
  const [[p]] = await pool.query('SELECT pr.*, pd.name FROM preorders pr JOIN products pd ON pd.id = pr.product_id WHERE pr.id = ?', [preorderId]);
  return sendMail({
    to: p.email, kind: 'preorder_created', preorderId,
    subject: `Đã nhận đặt trước ${p.code}`,
    html: wrap('Đã nhận yêu cầu đặt trước', `<p>Chào ${esc(p.customer_name)}, cửa hàng đã ghi nhận bạn đặt trước <b>${esc(p.name)} × ${p.quantity}</b> (mã ${p.code}). Khi hàng về chúng tôi sẽ email cho bạn ngay.</p>`),
  });
}

async function sendPreorderArrived(preorderId) {
  const [[p]] = await pool.query('SELECT pr.*, pd.name FROM preorders pr JOIN products pd ON pd.id = pr.product_id WHERE pr.id = ?', [preorderId]);
  const link = `${APP_URL}/shop?preorder=${p.code}`;
  return sendMail({
    to: p.email, kind: 'preorder_arrived', preorderId,
    subject: `Hàng bạn đặt trước đã về – ${p.name}`,
    html: wrap('Hàng đặt trước đã về! 🎉', `<p>Chào ${esc(p.customer_name)}, <b>${esc(p.name)} × ${p.quantity}</b> (mã ${p.code}) đã về kho và đang được <b>giữ riêng cho bạn</b>.</p>
      <p><a href="${link}" style="background:#be185d;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Đặt mua ngay</a></p>`),
  });
}

module.exports = { sendMail, sendOrderPaid, sendOrderApproved, sendOrderRejected, sendPreorderCreated, sendPreorderArrived };
