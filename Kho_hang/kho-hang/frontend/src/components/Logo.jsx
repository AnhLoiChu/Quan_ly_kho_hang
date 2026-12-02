/**
 * Logo cửa hàng Mushie Mushie Cosmetic: biểu tượng cây nấm (public/logo.svg) + chữ.
 *  - size : kích thước biểu tượng (px)
 *  - dark : true khi đặt trên nền tối (sidebar) -> chữ màu sáng
 */
export const SHOP_NAME = 'Mushie Mushie Cosmetic';

export default function Logo({ size = 40, dark = false, sub = 'COSMETIC' }) {
  return (
    <span className={`logo ${dark ? 'logo-dark' : ''}`}>
      <img src="/logo.svg" alt={SHOP_NAME} width={size} height={size} />
      <span className="logo-text">
        <span className="logo-name">Mushie Mushie</span>
        <span className="logo-sub">{sub}</span>
      </span>
    </span>
  );
}
