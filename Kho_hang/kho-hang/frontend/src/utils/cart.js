import { useEffect, useState } from 'react';

/**
 * Giỏ hàng của khách vãng lai – lưu trong localStorage của trình duyệt (không cần tài khoản).
 * Mỗi dòng: { product_id, quantity, name, price, hex, img, available }
 *  - available: số CÓ THỂ MUA lúc thêm vào giỏ; server luôn kiểm tra lại khi báo giá/đặt hàng.
 * Các trang dùng chung hook useCart() và đồng bộ với nhau qua sự kiện 'cart-change'.
 */
const KEY = 'cart';
const read = () => {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
};
const write = (cart) => {
  localStorage.setItem(KEY, JSON.stringify(cart));
  window.dispatchEvent(new Event('cart-change'));
};

export function useCart() {
  const [cart, setCart] = useState(read);
  useEffect(() => {
    const sync = () => setCart(read());
    window.addEventListener('cart-change', sync);
    window.addEventListener('storage', sync); // tab khác thay đổi giỏ
    return () => {
      window.removeEventListener('cart-change', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const clamp = (q, max) => Math.max(1, Math.min(Number(q) || 1, max));
  return {
    cart,
    count: cart.reduce((s, x) => s + x.quantity, 0),
    subtotal: cart.reduce((s, x) => s + x.quantity * x.price, 0),
    add(p, qty = 1) {
      const c = read();
      const found = c.find((x) => x.product_id === p.id);
      if (found) {
        found.quantity = clamp(found.quantity + qty, p.available);
        found.available = p.available;
      } else {
        c.push({ product_id: p.id, quantity: clamp(qty, p.available), name: p.name, price: Number(p.sale_price), hex: p.color_hex, img: p.image_url, available: p.available });
      }
      write(c);
    },
    setQty(id, q) {
      write(read().map((x) => (x.product_id === id ? { ...x, quantity: clamp(q, x.available) } : x)));
    },
    // cập nhật số có thể mua theo báo giá mới nhất từ server (hàng có thể vừa bị người khác mua)
    syncAvailable(lines) {
      write(read().map((x) => {
        const l = lines.find((y) => y.product_id === x.product_id);
        return l ? { ...x, available: l.available, price: Number(l.unit_price) } : x;
      }));
    },
    remove(id) { write(read().filter((x) => x.product_id !== id)); },
    replace(items) { write(items); },
    clear() { write([]); },
  };
}

// Đơn vừa đặt (để trang kết quả thanh toán tra cứu lại mà không bắt khách gõ email)
export const saveLastOrder = (code, email) => localStorage.setItem('last_order', JSON.stringify({ code, email }));
export const lastOrder = () => {
  try { return JSON.parse(localStorage.getItem('last_order') || 'null'); } catch { return null; }
};
