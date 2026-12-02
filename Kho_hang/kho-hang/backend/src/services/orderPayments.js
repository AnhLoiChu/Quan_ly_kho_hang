/**
 * Đồng bộ trạng thái thanh toán của đơn online
 *  - confirmPaid      : ghi nhận đơn đã thanh toán -> chờ nhân viên duyệt + gửi email xác nhận
 *  - syncZaloPay      : hỏi ZaloPay trạng thái thật của giao dịch rồi cập nhật đơn
 *  - expireUnpaid     : chạy định kỳ – hủy đơn quá hạn thanh toán để trả lại hàng đang giữ
 */
const pool = require('../config/db');
const { withTransaction, cancelUnpaidOrder, markPreordersArrived } = require('./inventory');
const { zalopayQuery, refundPayment } = require('./payment');
const mailer = require('./mailer');

/**
 * Ghi nhận thanh toán thành công.
 * Trường hợp hiếm: tiền về SAU KHI đơn đã bị hủy vì quá hạn -> tự hoàn tiền cho khách.
 */
async function confirmPaid(orderId, { zpTransId = null } = {}) {
  const result = await withTransaction(pool, async (conn) => {
    const [[o]] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [orderId]);
    if (!o || o.payment_status !== 'unpaid') return { changed: false };
    await conn.query(
      "UPDATE orders SET payment_status = 'paid', paid_at = NOW(), zp_trans_id = COALESCE(?, zp_trans_id), expires_at = NULL WHERE id = ?",
      [zpTransId, o.id]
    );
    return { changed: true, lateAfterCancel: o.status !== 'pending', order: { ...o, payment_status: 'paid', zp_trans_id: zpTransId || o.zp_trans_id } };
  });
  if (!result.changed) return;
  if (result.lateAfterCancel) {
    const st = await refundPayment(result.order);
    await pool.query('UPDATE orders SET payment_status = ? WHERE id = ?', [st, orderId]);
    await mailer.sendOrderRejected(orderId, 'Đơn đã hết hạn giữ hàng trước khi thanh toán hoàn tất');
    return;
  }
  await mailer.sendOrderPaid(orderId);
}

// Hỏi ZaloPay rồi cập nhật đơn; trả về trạng thái giao dịch
async function syncZaloPay(order) {
  const q = await zalopayQuery(order.payment_ref);
  if (q.status === 'paid') await confirmPaid(order.id, { zpTransId: q.zp_trans_id });
  return q.status;
}

/**
 * Hủy các đơn online chưa thanh toán đã quá hạn giữ hàng.
 * Với ZaloPay: hỏi lại cổng trước khi hủy (khách có thể đã trả tiền nhưng đóng trình duyệt).
 */
async function expireUnpaid() {
  const [rows] = await pool.query(
    "SELECT * FROM orders WHERE source = 'online' AND status = 'pending' AND payment_status = 'unpaid' AND expires_at < NOW()"
  );
  for (const o of rows) {
    try {
      if (o.payment_method === 'zalopay' && o.payment_ref) {
        const st = await syncZaloPay(o);
        if (st === 'paid') continue;
      }
      const arrived = await withTransaction(pool, async (conn) => {
        const done = await cancelUnpaidOrder(conn, o.id, 'Quá hạn thanh toán');
        if (!done) return [];
        // hàng được nhả ra -> có thể đủ để báo khách đặt trước
        const [items] = await conn.query('SELECT DISTINCT product_id FROM order_items WHERE order_id = ? ORDER BY product_id', [o.id]);
        const ids = [];
        for (const it of items) ids.push(...(await markPreordersArrived(conn, it.product_id)));
        return ids;
      });
      await notifyPreordersArrived(arrived);
    } catch (e) {
      console.error(`Xử lý đơn quá hạn ${o.code} lỗi:`, e.message);
    }
  }
}

// Gửi email "hàng đã về" cho các phiếu đặt trước có email
async function notifyPreordersArrived(ids) {
  if (!ids?.length) return;
  const [rows] = await pool.query('SELECT id FROM preorders WHERE id IN (?) AND email IS NOT NULL', [ids]);
  for (const r of rows) await mailer.sendPreorderArrived(r.id);
}

module.exports = { confirmPaid, syncZaloPay, expireUnpaid, notifyPreordersArrived };
