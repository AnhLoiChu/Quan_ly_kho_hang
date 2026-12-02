// Thông tin người đăng nhập (lưu lúc login) – chỉ dùng để hiển thị/ẩn menu;
// quyền thật luôn được backend kiểm tra lại bằng token.
export const currentUser = () => {
  try {
    return JSON.parse(localStorage.getItem('user') || 'null');
  } catch {
    return null;
  }
};

export const ROLE_LABEL = { admin: 'Quản trị viên', staff: 'Nhân viên' };

export const saveLogin = (data) => {
  localStorage.setItem('token', data.token);
  localStorage.setItem('user', JSON.stringify(data.user));
};
