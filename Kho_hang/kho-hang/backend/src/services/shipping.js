/**
 * =====================================================================
 *  TÍNH PHÍ VẬN CHUYỂN (kho đặt tại HÀ NỘI)
 * =====================================================================
 *  Cách các hãng giao hàng Việt Nam tính cước: chia tuyến theo khoảng cách
 *  giữa nơi gửi và nơi nhận, mỗi tuyến có giá theo nấc khối lượng.
 *
 *  Tuyến (tính từ kho Hà Nội):
 *    noi_tinh   : giao trong Hà Nội
 *    noi_mien   : các tỉnh miền Bắc
 *    can_mien   : các tỉnh miền Trung (miền liền kề)
 *    dac_biet   : TP. Hồ Chí Minh (tuyến trục Hà Nội ↔ TP.HCM, nhiều chuyến nên rẻ hơn liên miền thường)
 *    lien_mien  : các tỉnh miền Nam còn lại (xa nhất -> đắt nhất)
 *
 *  Bảng giá tham khảo J&T Express (giá đã gồm VAT & phụ phí), nguồn tổng hợp:
 *  https://nhanh.vn/bang-gia-van-chuyen . Nấc 1–2kg của tuyến liên miền không được
 *  công bố nên được ƯỚC TÍNH theo cùng tỉ lệ tăng của tuyến đặc biệt.
 *
 *  Công thức:
 *    Khối lượng tính cước = Σ(khối lượng SP × SL) + khối lượng bao bì (PACKAGING_GRAMS)
 *    ≤ 1kg        -> giá nấc 1
 *    ≤ 1.5kg      -> giá nấc 2
 *    ≤ 2kg        -> giá nấc 3
 *    > 2kg        -> giá nấc 3 + (số lần 0.5kg vượt quá 2kg) × giá mỗi 0.5kg tiếp theo
 * =====================================================================
 */

const PACKAGING_GRAMS = 100; // hộp carton + chống sốc cho mỗi đơn

// 34 tỉnh/thành sau sắp xếp 01/7/2025 (Nghị quyết 202/2025/QH15), chia theo miền để xác định tuyến
const PROVINCES = [
  // Miền Bắc – trung du & miền núi phía Bắc
  ['tuyen-quang', 'Tuyên Quang', 'bac'], ['cao-bang', 'Cao Bằng', 'bac'], ['lai-chau', 'Lai Châu', 'bac'],
  ['lao-cai', 'Lào Cai', 'bac'], ['thai-nguyen', 'Thái Nguyên', 'bac'], ['dien-bien', 'Điện Biên', 'bac'],
  ['lang-son', 'Lạng Sơn', 'bac'], ['son-la', 'Sơn La', 'bac'], ['phu-tho', 'Phú Thọ', 'bac'],
  // Miền Bắc – đồng bằng sông Hồng
  ['ha-noi', 'TP. Hà Nội', 'bac'], ['hai-phong', 'TP. Hải Phòng', 'bac'], ['bac-ninh', 'Bắc Ninh', 'bac'],
  ['quang-ninh', 'Quảng Ninh', 'bac'], ['hung-yen', 'Hưng Yên', 'bac'], ['ninh-binh', 'Ninh Bình', 'bac'],
  // Miền Trung – Bắc Trung Bộ
  ['thanh-hoa', 'Thanh Hóa', 'trung'], ['nghe-an', 'Nghệ An', 'trung'], ['ha-tinh', 'Hà Tĩnh', 'trung'],
  ['quang-tri', 'Quảng Trị', 'trung'], ['hue', 'TP. Huế', 'trung'],
  // Miền Trung – duyên hải Nam Trung Bộ & Tây Nguyên
  ['da-nang', 'TP. Đà Nẵng', 'trung'], ['quang-ngai', 'Quảng Ngãi', 'trung'], ['gia-lai', 'Gia Lai', 'trung'],
  ['dak-lak', 'Đắk Lắk', 'trung'], ['khanh-hoa', 'Khánh Hòa', 'trung'], ['lam-dong', 'Lâm Đồng', 'trung'],
  // Miền Nam – Đông Nam Bộ
  ['dong-nai', 'Đồng Nai', 'nam'], ['tay-ninh', 'Tây Ninh', 'nam'], ['ho-chi-minh', 'TP. Hồ Chí Minh', 'nam'],
  // Miền Nam – đồng bằng sông Cửu Long
  ['dong-thap', 'Đồng Tháp', 'nam'], ['an-giang', 'An Giang', 'nam'], ['vinh-long', 'Vĩnh Long', 'nam'],
  ['can-tho', 'TP. Cần Thơ', 'nam'], ['ca-mau', 'Cà Mau', 'nam'],
].map(([code, name, region]) => ({ code, name, region }));

const WAREHOUSE = 'ha-noi';

// [≤1kg, ≤1.5kg, ≤2kg, mỗi 0.5kg tiếp theo] – VNĐ, đã gồm VAT
const ZONES = {
  noi_tinh: { label: 'Nội tỉnh (Hà Nội)', rates: [20000, 24700, 28700, 2500], eta: '1–2 ngày' },
  noi_mien: { label: 'Nội miền (miền Bắc)', rates: [20700, 27500, 32500, 4000], eta: '1–3 ngày' },
  can_mien: { label: 'Cận miền (miền Trung)', rates: [22500, 31200, 37200, 5000], eta: '2–4 ngày' },
  dac_biet: { label: 'Liên miền đặc biệt (Hà Nội → TP.HCM)', rates: [25200, 35800, 42800, 6000], eta: '2–4 ngày' },
  lien_mien: { label: 'Liên miền (miền Nam)', rates: [28800, 40900, 48900, 7000], eta: '3–5 ngày' },
};

const findProvince = (code) => PROVINCES.find((p) => p.code === code) || null;

// Xác định tuyến giao hàng từ kho Hà Nội tới tỉnh nhận
function zoneOf(provinceCode) {
  const p = findProvince(provinceCode);
  if (!p) return null;
  if (p.code === WAREHOUSE) return 'noi_tinh';
  if (p.code === 'ho-chi-minh') return 'dac_biet';
  return { bac: 'noi_mien', trung: 'can_mien', nam: 'lien_mien' }[p.region];
}

// Phí ship theo tuyến và khối lượng (gram)
function shippingFee(zone, weightGrams) {
  const [r1, r15, r2, step] = ZONES[zone].rates;
  if (weightGrams <= 1000) return r1;
  if (weightGrams <= 1500) return r15;
  if (weightGrams <= 2000) return r2;
  return r2 + Math.ceil((weightGrams - 2000) / 500) * step;
}

/**
 * Báo giá vận chuyển cho 1 đơn
 * @param provinceCode mã tỉnh nhận
 * @param productWeightGrams tổng khối lượng sản phẩm (chưa gồm bao bì)
 */
function quoteShipping(provinceCode, productWeightGrams) {
  const zone = zoneOf(provinceCode);
  if (!zone) return null;
  const weight = productWeightGrams + PACKAGING_GRAMS;
  return { zone, zone_label: ZONES[zone].label, eta: ZONES[zone].eta, weight, fee: shippingFee(zone, weight) };
}

/**
 * Thuế GTGT (VAT) áp cho hàng hóa.
 * Mỹ phẩm chịu thuế suất 10%; Nghị quyết 204/2025/QH15 giảm còn 8% từ 01/7/2025 đến hết 31/12/2026.
 * Có thể ghi đè bằng biến môi trường VAT_RATE (VD: 0.1) nếu chính sách thay đổi.
 */
function vatRate(date = new Date()) {
  if (process.env.VAT_RATE) return Number(process.env.VAT_RATE);
  return date < new Date('2027-01-01T00:00:00+07:00') ? 0.08 : 0.1;
}

module.exports = { PROVINCES, ZONES, WAREHOUSE, PACKAGING_GRAMS, findProvince, zoneOf, shippingFee, quoteShipping, vatRate };
