/**
 * Tạo CSDL + bảng + dữ liệu mẫu (giả lập ~120 ngày nhập/bán hàng tính đến hôm nay)
 * Chạy: npm run seed
 * Tài khoản (chỉ nhân viên): admin/admin123 • staff, staff2, staff3/staff123
 * Khách mua online là khách VÃNG LAI (không có tài khoản): tên/email/SĐT/địa chỉ là dữ liệu GIẢ (example.com)
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const { PROVINCES, quoteShipping, vatRate } = require('./services/shipping');

const DB = process.env.DB_NAME || 'inventory_db';
const DAYS = 120;

const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pad = (n) => String(n).padStart(2, '0');
const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

// ---------- Danh mục sản phẩm hãng Flower Knows ----------
// Danh mục = LOẠI sản phẩm; bộ sưu tập + màu lưu ở cột riêng của bảng products.
const categories = [
  ['Son kem', 'Son kem lì / son mây (lip cream)'],
  ['Son thỏi', 'Son thỏi lì và son thỏi bóng'],
  ['Phấn mắt', 'Bảng phấn mắt nhiều ô'],
  ['Má hồng', 'Phấn má'],
  ['Highlight', 'Phấn bắt sáng dạng nén và dạng lỏng'],
];
// Nhà cung cấp mẫu (tên/liên hệ giả định) – thay bằng nhà cung cấp thật của bạn
const suppliers = [
  ['Nhà phân phối mỹ phẩm Hoa Anh', '0901234567', 'hoaanh@example.com', 'Q.1, TP.HCM'],
  ['Kênh order hàng chính hãng Quảng Châu', '0912345678', 'order-qc@example.com', 'Quảng Châu, Trung Quốc'],
];

// Mỗi dòng sản phẩm (cùng bộ sưu tập, cùng giá) có nhiều màu.
//   shades: [mã màu, tên màu, tông màu, mã hex gần đúng, bán TB/ngày, kịch bản]
//   kịch bản: normal = nhập đều | noRestock = ngừng nhập (sẽ sắp hết/hết) | slow = bán chậm, tồn nhiều | hot = bán tăng mạnh gần đây
//   Giá vốn/giá bán là GIÁ ƯỚC TÍNH (VNĐ, chưa VAT) – chỉnh lại theo giá nhập thực tế.
//   weight: khối lượng 1 sản phẩm kèm hộp (gram, ƯỚC TÍNH) – dùng tính phí ship.
const lines = [
  {
    prefix: 'FK-SR', weight: 60, type: 'Son kem', collection: 'Strawberry Rococo', cat: 0, sup: 0, unit: 'thỏi',
    cost: 185000, price: 279000, min: 6, lead: 14,
    shades: [
      ['S01', 'Soy Milk Cheese', 'Nude', '#D9A58F', 0.8, 'normal'],
      ['S02', 'Peachy Milk', 'Cam đào', '#E8A087', 1.2, 'normal'],
      ['S03', 'Caffe Mocha', 'Nâu', '#A0675A', 0.6, 'slow'],
      ['S04', 'Strawberry Moon', 'Hồng', '#D9667A', 2.2, 'hot'],
      ['S05', 'Tiny Tulip', 'Hồng', '#E07B8A', 1.5, 'normal'],
      ['S06', 'Tea Break', 'Nâu', '#B0705F', 0.9, 'normal'],
      ['S07', 'Lychee Tea', 'Hồng', '#D88990', 1.1, 'noRestock'],
      ['S08', 'Velvet Redwood', 'Đỏ', '#8E2D34', 0.7, 'normal'],
      ['S09', 'Strawberry Crown', 'Đỏ', '#C0323F', 1.3, 'normal'],
    ],
  },
  {
    prefix: 'FK-LA', weight: 75, type: 'Son thỏi lì', collection: 'Little Angel', cat: 1, sup: 0, unit: 'thỏi',
    cost: 210000, price: 319000, min: 6, lead: 14,
    shades: [
      ['C01', 'Starry Cross', 'Cam đào', '#D98572', 1.0, 'normal'],
      ['C02', 'Fantasia', 'Hồng', '#C9636B', 1.4, 'normal'],
      ['C03', 'Radiant Seraph', 'Hồng đất', '#B0605F', 1.6, 'hot'],
      ['C04', 'Cupid', 'Hồng', '#D4566D', 1.0, 'normal'],
      ['C05', 'Choir', 'Tím mận', '#B8396B', 0.4, 'slow'],
      ['C06', 'Lyric Poetry', 'Hồng đất', '#A85A5C', 1.1, 'normal'],
      ['C07', 'Golden Wheat', 'Nude', '#C08470', 0.9, 'noRestock'],
      ['C08', 'Sand Tower', 'Nude', '#B98A74', 0.6, 'normal'],
      ['C09', 'Dark Angel', 'Nâu', '#6E3A32', 0.5, 'normal'],
    ],
  },
  {
    prefix: 'FK-BF', weight: 75, type: 'Son thỏi bóng', collection: 'Butterfly Cloud Collar', cat: 1, sup: 1, unit: 'thỏi',
    cost: 195000, price: 299000, min: 5, lead: 21,
    shades: [
      ['C01', 'Birchleaf Pear', 'Cam đào', '#E39A7E', 0.8, 'normal'],
      ['C02', 'Agarwood', 'Nâu', '#9A5A4E', 0.6, 'normal'],
      ['C03', 'Sandalwood', 'Hồng đất', '#B87266', 0.9, 'normal'],
      ['C04', 'Peachy Aqua', 'Cam đào', '#EDA48C', 0.7, 'normal'],
      ['C05', 'Peach Blossom', 'Hồng', '#E58B95', 1.2, 'hot'],
      ['C06', 'Cardamom', 'Nâu', '#8C5446', 0.3, 'slow'],
      ['C07', 'Red Bean', 'Đỏ', '#9E3B3B', 0.8, 'normal'],
      ['C08', 'Sunset Clouds', 'Cam đào', '#E0785F', 0.7, 'normal'],
    ],
  },
  {
    prefix: 'FK-LAE', weight: 250, type: 'Bảng phấn mắt 9 ô', collection: 'Little Angel', cat: 2, sup: 1, unit: 'bảng',
    cost: 420000, price: 629000, min: 4, lead: 21,
    shades: [
      ['01', 'Edens Angel', 'Nhiều màu', '#E3B5A4', 0.5, 'normal'],
      ['02', 'Weeping Angel', 'Nhiều màu', '#B9A3B8', 0.4, 'normal'],
    ],
  },
  {
    prefix: 'FK-SBE', weight: 200, type: 'Bảng phấn mắt 6 ô', collection: 'Swan Ballet', cat: 2, sup: 1, unit: 'bảng',
    cost: 330000, price: 499000, min: 4, lead: 21,
    shades: [
      ['01', 'Pink Swan', 'Hồng', '#E7A9B4', 0.6, 'normal'],
      ['02', 'Black Swan', 'Khói/Đen', '#4A3F48', 0.3, 'slow'],
    ],
  },
  {
    prefix: 'FK-CWE', weight: 220, type: 'Bảng phấn mắt 8 ô', collection: 'Chocolate Wonder-Shop', cat: 2, sup: 1, unit: 'bảng',
    cost: 380000, price: 569000, min: 4, lead: 21,
    shades: [[null, null, 'Nâu', '#7B4B3A', 0.5, 'normal']],
  },
  {
    prefix: 'FK-MFB', weight: 120, type: 'Má hồng nhung', collection: 'Midsummer Fairytales', cat: 3, sup: 0, unit: 'hộp',
    cost: 220000, price: 329000, min: 4, lead: 14,
    shades: [[null, 'Taupe', 'Nâu', '#B88A7A', 0.6, 'normal']],
  },
  {
    prefix: 'FK-LAH', weight: 130, type: 'Highlight nén', collection: 'Little Angel', cat: 4, sup: 0, unit: 'hộp',
    cost: 260000, price: 389000, min: 4, lead: 14,
    shades: [
      ['01', 'Chanting Anthem', 'Ánh nhũ', '#F2DCC8', 0.4, 'normal'],
      ['02', 'Moon River', 'Ánh nhũ', '#E6E0EE', 0.3, 'normal'],
    ],
  },
  {
    prefix: 'FK-MFH', weight: 90, type: 'Highlight lỏng', collection: 'Midsummer Fairytales', cat: 4, sup: 0, unit: 'chai',
    cost: 180000, price: 269000, min: 4, lead: 14,
    shades: [
      ['01', 'Pixie Dream', 'Ánh nhũ', '#F0D9E4', 0.5, 'normal'],
      ['02', 'Fairy Whisper', 'Ánh nhũ', '#F3E6C9', 0.4, 'noRestock'],
    ],
  },
];

// Trải phẳng thành từng SKU:
// [sku, tên, danh mục, NCC, đơn vị, giá vốn, giá bán, bán TB/ngày, tồn tối thiểu, lead time, kịch bản,
//  bộ sưu tập, mã màu, tên màu, tông màu, hex, khối lượng]
const products = lines.flatMap((l) =>
  l.shades.map(([code, shade, family, hex, daily, scenario], i) => [
    `${l.prefix}${String(i + 1).padStart(2, '0')}`,
    ['Flower Knows', l.type, l.collection, code, shade].filter(Boolean).join(' '),
    l.cat, l.sup, l.unit, l.cost, l.price, daily, l.min, l.lead, scenario,
    l.collection, code, shade, family, hex, l.weight,
  ])
);

// ---------- Tài khoản ----------
// [username, mật khẩu, họ tên, vai trò, SĐT] – CHỈ nhân viên có tài khoản; khách mua hàng không cần đăng nhập
const users = [
  ['admin', 'admin123', 'Quản trị viên', 'admin', null],
  ['staff', 'staff123', 'Nguyễn Thu Hà', 'staff', '0901000001'],
  ['staff2', 'staff123', 'Trần Minh Khoa', 'staff', '0901000002'],
  ['staff3', 'staff123', 'Lê Bảo Ngọc', 'staff', '0901000003'],
];

// ---------- Khách vãng lai GIẢ LẬP (email @example.com – không phải người thật) ----------
const HO = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô'];
const DEM = ['Thị', 'Ngọc', 'Thu', 'Minh', 'Khánh', 'Bảo', 'Phương', 'Hoài', 'Gia'];
const TEN = ['Mai', 'Linh', 'Trâm', 'Hân', 'Anh', 'Vy', 'Ngân', 'Thảo', 'Hà', 'Yến', 'Nhi', 'Trang', 'My', 'Quỳnh', 'Hương'];
const STREETS = ['Nguyễn Trãi', 'Lê Lợi', 'Trần Phú', 'Hai Bà Trưng', 'Lý Thường Kiệt', 'Quang Trung', 'Lê Duẩn', 'Hùng Vương'];
const unaccent = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
// Tỉ trọng khách theo tỉnh: Hà Nội (gần kho) & TP.HCM nhiều nhất, còn lại rải đều
const pickProvince = () => {
  const r = Math.random();
  if (r < 0.38) return 'ha-noi';
  if (r < 0.6) return 'ho-chi-minh';
  return pick(PROVINCES.filter((p) => !['ha-noi', 'ho-chi-minh'].includes(p.code))).code;
};
const fakeGuest = () => {
  const ten = pick(TEN);
  return {
    name: `${pick(HO)} ${pick(DEM)} ${ten}`,
    email: `${unaccent(ten).toLowerCase()}${randInt(10, 9999)}@example.com`,
    phone: '09' + String(randInt(0, 99999999)).padStart(8, '0'),
    address: `${randInt(1, 250)} ${pick(STREETS)}`,
    province: pickProvince(),
  };
};
const POS_SELLERS = [1, 2, 2, 3, 3, 4]; // người bán tại quầy (admin thỉnh thoảng đứng quầy)
// Thói quen duyệt đơn online của từng nhân viên: tỉ lệ nhận đơn & thời gian xử lý (phút)
//   -> trang "Nhân viên duyệt đơn" của admin sẽ thấy rõ ai làm nhiều, ai xử lý chậm
const APPROVERS = [
  { id: 2, share: 0.5, min: 5, max: 40 },
  { id: 3, share: 0.35, min: 20, max: 120 },
  { id: 4, share: 0.15, min: 60, max: 420 },
];
const REJECT_REASONS = [
  'Khách không nghe máy xác nhận đơn',
  'Địa chỉ giao hàng không hợp lệ',
  'Khách yêu cầu đổi màu, sẽ đặt lại đơn mới',
  'Sản phẩm lỗi vỏ hộp khi kiểm tra đóng gói',
];
// Hạn dùng của LÔ ĐẦU TIÊN (số ngày tính từ hôm nay) cho vài mã bán chậm -> để demo cảnh báo hạn dùng
const EXPIRY_OVERRIDE = { 'FK-SBE02': -10, 'FK-SR03': 25, 'FK-LA05': 70, 'FK-BF06': 150 };

const pick = (arr) => arr[randInt(0, arr.length - 1)];
const pickApprover = () => {
  let r = Math.random();
  for (const a of APPROVERS) { if ((r -= a.share) < 0) return a; }
  return APPROVERS[0];
};
const dayOnly = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fmtDate = (d) => fmt(d).slice(0, 10);

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true,
  });
  console.log('→ Tạo CSDL', DB);
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${DB}\``);
  let sql = fs.readFileSync(path.join(__dirname, '../../database/schema.sql'), 'utf8');
  sql = sql.replace(/^\s*(CREATE DATABASE|USE)\b.*$/gim, '');
  await conn.query(sql);

  console.log('→ Thêm người dùng, danh mục, nhà cung cấp, sản phẩm');
  const userRows = [];
  for (const [i, u] of users.entries()) userRows.push([i + 1, u[0], await bcrypt.hash(u[1], 10), u[2], u[3], u[4]]);
  await conn.query('INSERT INTO users (id, username, password_hash, full_name, role, phone) VALUES ?', [userRows]);
  await conn.query('INSERT INTO categories (name, description) VALUES ?', [categories]);
  await conn.query('INSERT INTO suppliers (name, phone, email, address) VALUES ?', [suppliers]);
  await conn.query(
    `INSERT INTO products (sku, name, category_id, supplier_id, unit, cost_price, sale_price, stock, min_stock, lead_time_days,
                           collection, shade_code, shade_name, color_family, color_hex, weight_grams) VALUES ?`,
    [products.map((p) => [p[0], p[1], p[2] + 1, p[3] + 1, p[4], p[5], p[6], 0, p[8], p[9], p[11], p[12], p[13], p[14], p[15], p[16]])]
  );
  // Ảnh sản phẩm: dùng lại ảnh đã tải bằng `npm run images` (nếu có) – seed không cần Internet
  const imgList = path.join(__dirname, '../../frontend/public/images/products/sources.json');
  if (fs.existsSync(imgList)) {
    for (const [sku, s] of Object.entries(JSON.parse(fs.readFileSync(imgList, 'utf8')))) {
      await conn.query('UPDATE products SET image_url = ? WHERE sku = ?', [`/images/products/${s.file}`, sku]);
    }
  }

  // ---------- Giả lập giao dịch ----------
  const now = new Date();
  const state = products.map((p) => ({ cost: p[5], batches: [] }));
  const stockOf = (i) => state[i].batches.reduce((s, b) => s + b.remaining, 0);
  // hàng còn bán được tại ngày `day` = tổng các lô chưa hết hạn
  const sellable = (i, day) => state[i].batches.filter((b) => b.exp >= dayOnly(day)).reduce((s, b) => s + b.remaining, 0);

  const importRows = []; // [id, code, supplier_id, user_id, date, total, note]
  const importItems = []; // [id, import_id, product_id, qty, unit_cost]
  const orderRows = [];
  const orderItems = []; // [id, order_id, product_id, qty, price, cost]
  const oibRows = []; // [order_item_id, batch_id, qty]
  let batchSeq = 0;

  const doImport = (day, list) => {
    // gom theo nhà cung cấp -> mỗi NCC 1 phiếu
    const bySup = {};
    for (const [pi, qty] of list) (bySup[products[pi][3]] ||= []).push([pi, qty]);
    for (const [sup, lines] of Object.entries(bySup)) {
      const id = importRows.length + 1;
      const dt = new Date(day); dt.setHours(7, randInt(0, 50), 0);
      let total = 0;
      for (const [pi, qty] of lines) {
        const unitCost = Math.round((products[pi][5] * rand(0.96, 1.05)) / 100) * 100;
        const s = state[pi];
        const stock = stockOf(pi);
        s.cost = (stock * s.cost + qty * unitCost) / (stock + qty); // bình quân gia quyền
        total += qty * unitCost;
        const itemId = importItems.length + 1;
        importItems.push([itemId, id, pi + 1, qty, unitCost]);
        // Mỗi dòng nhập = 1 lô; hạn dùng mỹ phẩm thường còn 18–33 tháng khi về kho
        const ov = EXPIRY_OVERRIDE[products[pi][0]];
        const exp = dayOnly(ov !== undefined && s.batches.length === 0 ? addDays(now, ov) : addDays(day, randInt(540, 1000)));
        const bid = ++batchSeq;
        s.batches.push({
          id: bid, itemId, exp, qty, remaining: qty, cost: unitCost, received: fmt(dt),
          code: `L${fmtDate(dt).replace(/-/g, '').slice(2)}-${String(bid).padStart(4, '0')}`,
        });
      }
      importRows.push([id, `PN${String(id).padStart(6, '0')}`, Number(sup) + 1, pick([1, 2, 3]), fmt(dt), total, 'Nhập hàng định kỳ']);
    }
  };

  // Xuất kho theo FEFO: lô hết hạn gần nhất đi trước, bỏ qua lô đã hết hạn
  const deduct = (pi, qty, day, orderItemId) => {
    const lots = state[pi].batches
      .filter((b) => b.remaining > 0 && b.exp >= dayOnly(day))
      .sort((a, b) => a.exp - b.exp || a.id - b.id);
    let left = qty;
    for (const b of lots) {
      if (!left) break;
      const t = Math.min(left, b.remaining);
      b.remaining -= t;
      oibRows.push([orderItemId, b.id, t]);
      left -= t;
    }
  };

  for (let d = DAYS; d >= 0; d--) {
    const day = new Date(now); day.setDate(now.getDate() - d);

    // Nhập hàng
    if (d === DAYS) {
      doImport(day, products.map((p, i) => [i, p[10] === 'slow' ? Math.ceil(p[7] * 200) + 20 : Math.ceil(p[7] * 25) + 10]));
    } else if (d % 7 === 0 && d >= 7) {
      const g = 1 + ((DAYS - d) / DAYS) * 0.25;
      const list = [];
      products.forEach((p, i) => {
        if (p[10] === 'slow') return;
        if (p[10] === 'noRestock' && d < 40) return; // ngừng nhập từ ~40 ngày trước -> sắp hết/hết
        const hot = p[10] === 'hot' && d < 21 ? 1.8 : 1;
        // Kiểm kho mỗi tuần: nếu tồn < đủ bán (lead time + 21 ngày) thì nhập bù lên mức đủ bán (lead time + 28 ngày)
        const daily = p[7] * g * hot;
        const stock = sellable(i, day);
        if (stock < daily * (p[9] + 21)) list.push([i, Math.ceil(daily * (p[9] + 28) - stock)]);
      });
      if (list.length) doImport(day, list);
    }

    // Bán hàng
    const weekend = [0, 6].includes(day.getDay()) ? 1.35 : 1;
    const growth = 1 + ((DAYS - d) / DAYS) * 0.25; // doanh thu tăng dần
    const nOrders = randInt(6, 14);
    const dayOrders = Array.from({ length: nOrders }, () => []);
    products.forEach((p, i) => {
      let demand = p[7] * weekend * growth * rand(0.4, 1.6);
      if (p[10] === 'hot' && d < 21) demand *= 1.8;
      let qty = Math.min(Math.round(demand), sellable(i, day));
      while (qty > 0) {
        const part = Math.min(qty, randInt(1, Math.max(1, Math.ceil(p[7] / 3))));
        dayOrders[randInt(0, nOrders - 1)].push([i, part]);
        qty -= part;
      }
    });
    const maxHour = d === 0 ? Math.max(8, now.getHours() - 1) : 21;
    for (const lines of dayOrders) {
      if (!lines.length) continue;
      const id = orderRows.length + 1;
      const dt = new Date(day); dt.setHours(randInt(8, maxHour), randInt(0, 59), randInt(0, 59));
      if (dt > now) dt.setTime(now.getTime() - randInt(5, 60) * 60000);

      // ~35% là đơn online của khách, còn lại bán tại quầy
      const online = Math.random() < (d <= 1 ? 0.6 : 0.35); // 2 ngày gần đây nhiều đơn online hơn -> có đơn chờ duyệt để demo
      const o = {
        source: online ? 'online' : 'pos', status: 'approved', customerName: null, email: null, phone: null, address: null, province: null,
        userId: null, approvedBy: null, approvedAt: fmt(dt), reason: null, cancelledBy: null, cancelledAt: null,
        method: 'cash', payStatus: 'paid', paidAt: fmt(dt), payRef: null, expiresAt: null,
      };
      if (online) {
        const g = fakeGuest();
        Object.assign(o, { customerName: g.name, email: g.email, phone: g.phone, address: g.address, province: g.province });
        o.method = Math.random() < 0.6 ? 'zalopay' : 'mock';
        const paid = new Date(dt.getTime() + randInt(1, 6) * 60000); // khách thanh toán xong sau 1–6 phút
        o.paidAt = fmt(paid);
        o.payRef = o.method === 'zalopay' ? `${fmtDate(dt).slice(2).replace(/-/g, '')}_SEED${id}` : `MOCK_seed${id}`;
        const ap = pickApprover();
        const at = new Date(paid.getTime() + randInt(ap.min, ap.max) * 60000); // thời gian duyệt tính từ lúc đã thanh toán
        const r = Math.random();
        if (r < 0.03) {
          // khách bỏ dở, không thanh toán -> hệ thống tự hủy sau 15 phút giữ hàng
          Object.assign(o, { status: 'cancelled', approvedAt: null, payStatus: 'unpaid', paidAt: null,
            reason: 'Quá hạn thanh toán', cancelledAt: fmt(new Date(dt.getTime() + 15 * 60000)) });
        } else if (at > now || now - dt < 18 * 3600e3) {
          // chưa kịp duyệt (hoặc đơn trong 18 giờ gần đây) -> đã thanh toán, chờ nhân viên duyệt (để demo)
          Object.assign(o, { status: 'pending', approvedAt: null, method: 'mock', payRef: `MOCK_seed${id}` });
        } else if (r < 0.07) {
          Object.assign(o, { status: 'rejected', approvedBy: ap.id, approvedAt: fmt(at), reason: pick(REJECT_REASONS), payStatus: 'refunded' });
        } else {
          Object.assign(o, { approvedBy: ap.id, approvedAt: fmt(at) });
        }
      } else {
        o.customerName = Math.random() < 0.8 ? 'Khách lẻ' : `Khách quen ${randInt(1, 40)}`;
        o.userId = pick(POS_SELLERS);
      }

      // gộp dòng trùng sản phẩm
      const merged = {};
      for (const [pi, q] of lines) merged[pi] = (merged[pi] || 0) + q;
      let total = 0, cost = 0, weight = 0;
      for (const [piStr, q] of Object.entries(merged)) {
        const pi = Number(piStr);
        const price = products[pi][6];
        const c = Math.round(state[pi].cost);
        const itemId = orderItems.length + 1;
        orderItems.push([itemId, id, pi + 1, q, price, c]);
        total += q * price; cost += q * c; weight += q * products[pi][16];
        if (o.status === 'approved') deduct(pi, q, day, itemId); // chỉ đơn đã duyệt mới trừ kho
      }
      const code = `${online ? 'DH' : 'HD'}${String(id).padStart(6, '0')}`;
      const rate = vatRate(dt);
      const vat = Math.round(total * rate);
      const ship = online ? quoteShipping(o.province, weight) : null; // bán tại quầy không có phí ship
      orderRows.push([id, code, o.source, o.status, o.customerName, o.email, o.phone, o.address, o.province, o.userId, fmt(dt),
        total, o.status === 'approved' ? cost : 0, rate, vat, ship?.weight || 0, ship?.zone || null, ship?.fee || 0,
        total + vat + (ship?.fee || 0), o.method, o.payStatus, o.payRef,
        o.method === 'zalopay' && o.paidAt ? String(randInt(1e8, 9e8)) : null, o.paidAt, o.expiresAt, null,
        o.approvedBy, o.approvedAt, o.reason, o.cancelledBy, o.cancelledAt]);
    }
  }

  // ---------- Đặt trước cho các màu đang hết hàng ----------
  const preRows = [];
  const PHONE_CUSTOMERS = [['Chị Hương (gọi điện)', '0938111222'], ['Anh Tuấn (mua tặng)', '0977333444'], ['Bạn Vy (nhắn fanpage)', '0909555666']];
  products.forEach((p, i) => {
    if (sellable(i, now) > 0) return;
    const n = randInt(2, 4);
    for (let k = 0; k < n; k++) {
      const created = new Date(now.getTime() - randInt(1, 15) * 86400000 - randInt(0, 600) * 60000);
      const id = preRows.length + 1;
      const code = `DT${String(id).padStart(6, '0')}`;
      if (Math.random() < 0.65) {
        // khách tự đặt trên web (để lại email để nhận thông báo hàng về)
        const g = fakeGuest();
        preRows.push([id, code, i + 1, randInt(1, 2), g.name, g.email, g.phone, null, 'waiting', null, fmt(created)]);
      } else {
        // nhân viên nhập hộ cho khách gọi điện (không có email -> gọi lại khi hàng về)
        const [name, phone] = pick(PHONE_CUSTOMERS);
        preRows.push([id, code, i + 1, randInt(1, 3), name, null, phone, 'Gọi lại khi hàng về', 'waiting', pick([2, 3, 4]), fmt(created)]);
      }
    }
  });

  const batchRows = state.flatMap((s, i) =>
    s.batches.map((b) => [b.id, i + 1, b.itemId, b.code, fmtDate(b.exp), b.qty, b.remaining, b.cost, b.received])
  );
  const online = orderRows.filter((r) => r[2] === 'online');
  console.log(`→ Ghi ${importRows.length} phiếu nhập (${batchRows.length} lô), ${orderRows.length} đơn (${online.length} online, ` +
    `${online.filter((r) => r[3] === 'pending').length} đang chờ duyệt), ${preRows.length} phiếu đặt trước`);
  const chunk = async (sqlText, rows) => {
    for (let i = 0; i < rows.length; i += 1000) await conn.query(sqlText, [rows.slice(i, i + 1000)]);
  };
  await chunk('INSERT INTO imports (id, code, supplier_id, user_id, import_date, total_amount, note) VALUES ?', importRows);
  await chunk('INSERT INTO import_items (id, import_id, product_id, quantity, unit_cost) VALUES ?', importItems);
  await chunk('INSERT INTO batches (id, product_id, import_item_id, batch_code, expiry_date, quantity, remaining, unit_cost, received_at) VALUES ?', batchRows);
  await chunk(
    `INSERT INTO orders (id, code, source, status, customer_name, email, phone, address, province, user_id, order_date,
                         total_amount, total_cost, vat_rate, vat_amount, total_weight, shipping_zone, shipping_fee, grand_total,
                         payment_method, payment_status, payment_ref, zp_trans_id, paid_at, expires_at, note,
                         approved_by, approved_at, reject_reason, cancelled_by, cancelled_at) VALUES ?`,
    orderRows
  );
  await chunk('INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, unit_cost) VALUES ?', orderItems);
  await chunk('INSERT INTO order_item_batches (order_item_id, batch_id, quantity) VALUES ?', oibRows);
  if (preRows.length) {
    await chunk('INSERT INTO preorders (id, code, product_id, quantity, customer_name, email, phone, note, status, created_by, created_at) VALUES ?', preRows);
  }
  for (let i = 0; i < products.length; i++) {
    // products.stock = tổng tồn các lô (kể cả lô hết hạn đang chờ hủy)
    await conn.query('UPDATE products SET stock = ?, cost_price = ? WHERE id = ?', [stockOf(i), state[i].cost.toFixed(2), i + 1]);
  }

  await conn.end();
  console.log('✔ Xong! Tài khoản nhân viên: admin/admin123 • staff, staff2, staff3/staff123 (khách mua hàng không cần đăng nhập)');
}

main().catch((e) => {
  console.error('✘ Lỗi seed:', e.message);
  process.exit(1);
});
