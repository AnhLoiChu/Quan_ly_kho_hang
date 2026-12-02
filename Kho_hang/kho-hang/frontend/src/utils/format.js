export const money = (n) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(Number(n) || 0);

export const num = (n, digits = 0) =>
  new Intl.NumberFormat('vi-VN', { maximumFractionDigits: digits }).format(Number(n) || 0);

// Rút gọn tiền cho trục biểu đồ: 1.2tr, 350k
export const shortMoney = (n) => {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1e9) return (v / 1e9).toFixed(1) + ' tỷ';
  if (Math.abs(v) >= 1e6) return (v / 1e6).toFixed(1) + ' tr';
  if (Math.abs(v) >= 1e3) return Math.round(v / 1e3) + 'k';
  return String(v);
};

export const dateTime = (s) => (s ? new Date(s.replace(' ', 'T')).toLocaleString('vi-VN') : '');

export const toInputDate = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const today = () => toInputDate(new Date());

export const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return toInputDate(d);
};

// Xuất mảng object ra file CSV (mở được bằng Excel)
export function exportCsv(filename, rows, columns) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [columns.map((c) => esc(c.label)).join(',')];
  for (const r of rows) lines.push(columns.map((c) => esc(typeof c.value === 'function' ? c.value(r) : r[c.key])).join(','));
  const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export const COLORS = {
  revenue: '#2563eb',
  cogs: '#f59e0b',
  profit: '#16a34a',
  import: '#9333ea',
};
export const PIE_COLORS = ['#2563eb', '#16a34a', '#f59e0b', '#9333ea', '#ef4444', '#0891b2', '#db2777'];

export const dateOnly = (s) => (s ? new Date(String(s).slice(0, 10) + 'T00:00:00').toLocaleDateString('vi-VN') : '');

// Thời lượng phút -> "1 giờ 20 phút"
export const duration = (mins) => {
  if (mins === null || mins === undefined) return '–';
  const m = Math.round(Number(mins));
  if (m < 60) return `${m} phút`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} giờ${m % 60 ? ` ${m % 60} phút` : ''}`;
  return `${Math.floor(h / 24)} ngày ${h % 24} giờ`;
};

// Nhãn + class badge cho các trạng thái
export const ORDER_STATUS = {
  pending: ['Chờ duyệt', 'badge-warning'],
  approved: ['Đã duyệt', 'badge-ok'],
  rejected: ['Từ chối', 'badge-out'],
  cancelled: ['Đã hủy', 'badge-overstock'],
};
export const PREORDER_STATUS = {
  waiting: ['Đang chờ hàng', 'badge-warning'],
  arrived: ['Hàng đã về', 'badge-ok'],
  converted: ['Đã thành đơn', 'badge-info'],
  cancelled: ['Đã hủy', 'badge-overstock'],
};
export const EXPIRY_STATUS = {
  expired: ['Đã hết hạn', 'badge-out'],
  critical: ['Sắp hết hạn', 'badge-critical'],
  warning: ['Cần theo dõi', 'badge-warning'],
  ok: ['Còn hạn', 'badge-ok'],
};

export const PAYMENT_STATUS = {
  unpaid: ['Chưa thanh toán', 'badge-overstock'],
  paid: ['Đã thanh toán', 'badge-ok'],
  refund_pending: ['Chờ hoàn tiền', 'badge-critical'],
  refunded: ['Đã hoàn tiền', 'badge-info'],
};
export const PAYMENT_METHOD = { cash: 'Tiền mặt', zalopay: 'ZaloPay', mock: 'Giả lập' };
export const REGION_LABEL = { bac: 'Miền Bắc', trung: 'Miền Trung', nam: 'Miền Nam' };
export const percent = (r) => `${Math.round(Number(r) * 100)}%`;
