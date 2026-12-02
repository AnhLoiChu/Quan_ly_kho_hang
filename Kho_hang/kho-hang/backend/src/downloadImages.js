/**
 * Tải ẢNH SẢN PHẨM từ website chính hãng Flower Knows (https://flowerknows.co) về máy
 * và gán vào cột products.image_url.
 *
 * Chạy: npm run images      (cần Internet; chạy lại bao nhiêu lần cũng được)
 *
 * Cách làm:
 *  1. Web Flower Knows dùng Shopify -> mỗi sản phẩm có sẵn dữ liệu JSON tại /products/<handle>.json
 *     (mỗi sản phẩm có nhiều "variant" = màu, mỗi màu thường có ảnh riêng).
 *  2. Với mỗi SKU trong kho, tìm dòng sản phẩm tương ứng (LINE_HANDLES) rồi tìm màu có TÊN MÀU trùng.
 *       - Có ảnh đúng màu  -> dùng ảnh đó (match = "exact")
 *       - Màu đã ngừng bán -> dùng ảnh chung của dòng sản phẩm (match = "line")
 *       - Dòng đã ngừng bán hẳn, web không còn -> không có ảnh, giao diện hiển thị ô màu thay thế
 *  3. Ảnh lưu ở frontend/public/images/products/<SKU>.<đuôi> (Vite phục vụ tại /images/products/...)
 *     và ghi danh sách nguồn vào sources.json (để seed.js dùng lại + ghi rõ nguồn ảnh).
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const pool = require('./config/db');

const SITE = 'https://flowerknows.co';
const OUT_DIR = path.join(__dirname, '../../frontend/public/images/products');
const WIDTH = 600; // CDN Shopify tự thu nhỏ ảnh theo tham số width -> file nhẹ

// Tiền tố SKU -> "handle" (đường dẫn) của sản phẩm trên web chính hãng. null = đã ngừng bán, web không còn.
const LINE_HANDLES = {
  'FK-SR': 'strawberry-rococo-cloud-lip-cream',
  'FK-LA': null, // Little Angel Matte Lipstick – đã gỡ khỏi web
  'FK-BF': 'flower-knows-butterfly-cloud-collar-collection-glossy-lipstick',
  'FK-LAE': 'little-angel-9-color-eyeshadow-palette',
  'FK-SBE': 'swan-ballet-six-color-makeup-palette-us',
  'FK-CWE': null, // Chocolate Wonder-Shop Eyeshadow – đã gỡ khỏi web
  'FK-MFB': 'midsummer-fairytales-velvet-embossed-blush-usa',
  'FK-LAH': 'little-angel-embossed-highlighter',
  'FK-MFH': 'midsummer-fairytales-liquid-highlighter-multichrome',
};

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const prefixOf = (sku) => sku.replace(/\d+$/, '');
const sized = (src) => `${src}${src.includes('?') ? '&' : '?'}width=${WIDTH}`;
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

async function download(url, sku) {
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'image/jpeg,image/png,image/*' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const ext = EXT[(res.headers.get('content-type') || '').split(';')[0]] || 'jpg';
  const file = `${sku}.${ext}`;
  fs.writeFileSync(path.join(OUT_DIR, file), Buffer.from(await res.arrayBuffer()));
  return file;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  console.log(`Đang lấy thông tin sản phẩm từ ${SITE} ...`);
  // Tùy chọn: --catalog <file> = file products.json tải sẵn, dùng DỰ PHÒNG khi web trả 404 cho sản phẩm nào đó
  const catIdx = process.argv.indexOf('--catalog');
  const catalog = catIdx > 0
    ? Object.fromEntries(JSON.parse(fs.readFileSync(process.argv[catIdx + 1], 'utf8')).products.map((p) => [p.handle, p]))
    : {};
  const byHandle = {};
  for (const handle of Object.values(LINE_HANDLES).filter(Boolean)) {
    const res = await fetch(`${SITE}/products/${handle}.json`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (res.ok) byHandle[handle] = (await res.json()).product;
    else if (catalog[handle]) byHandle[handle] = catalog[handle];
    else console.log(`  (không lấy được ${handle}: HTTP ${res.status})`);
  }

  const [rows] = await pool.query('SELECT id, sku, shade_name FROM products ORDER BY sku');
  const sources = {};
  for (const r of rows) {
    const handle = LINE_HANDLES[prefixOf(r.sku)];
    const product = handle && byHandle[handle];
    if (!product) {
      console.log(`  ${r.sku.padEnd(10)} –  không có ảnh (dòng sản phẩm đã ngừng bán, web không còn)`);
      continue;
    }
    // tìm màu có tên trùng (VD variant "S04 Strawberry Moon" chứa "Strawberry Moon")
    const imageOf = (v) => v.featured_image || product.images.find((i) => i.id === v.image_id);
    const variant = r.shade_name && product.variants.find((v) => imageOf(v) && norm(v.title).includes(norm(r.shade_name)));
    const src = variant ? imageOf(variant).src : product.images[0]?.src;
    if (!src) continue;
    try {
      const file = await download(sized(src), r.sku);
      sources[r.sku] = {
        file,
        match: variant ? 'exact' : 'line',
        source: src,
        page: `${SITE}/products/${handle}`,
      };
      await pool.query('UPDATE products SET image_url = ? WHERE id = ?', [`/images/products/${file}`, r.id]);
      console.log(`  ${r.sku.padEnd(10)} ✔  ${variant ? 'ảnh đúng màu   ' : 'ảnh chung dòng '} ${file}`);
    } catch (e) {
      console.log(`  ${r.sku.padEnd(10)} ✘  lỗi tải ảnh: ${e.message}`);
    }
  }
  fs.writeFileSync(path.join(OUT_DIR, 'sources.json'), JSON.stringify(sources, null, 2));
  const exact = Object.values(sources).filter((s) => s.match === 'exact').length;
  console.log(`\nXong: ${Object.keys(sources).length}/${rows.length} sản phẩm có ảnh (${exact} ảnh đúng màu). Lưu tại ${OUT_DIR}`);
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
