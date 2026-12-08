// 👁️ Xem như (chỉ chủ quản): xem thử đúng giao diện của NHÂN VIÊN (1 mã NV) hoặc QUẢN LÝ (các bộ phận được giao)
// mà không cần tài khoản khác. Đổi cả giao diện lẫn QUYỀN trên máy chủ (D72, header x-view-as): NV chỉ đọc / làm được đúng như NV.
// Thao tác (nộp ảnh, báo cáo…) vẫn ghi thật cho NV đang xem.
// File riêng (không thêm export vào store.js) để trình duyệt còn giữ store.js cũ trong bộ nhớ đệm không bị lỗi import.
const KEY = globalThis.__VIEWAS_KEY || "thidua-v2-viewas";
// 06/12/2026: link v2 mặc định hiện giao diện NHÂN VIÊN cho cả quản lý / chủ quản (có mã NV); chức năng quản lý ở trang riêng ../v3/.
// v3 đặt __VIEWAS_KEY riêng + __VIEWAS_DEFAULT_EMP=false nên không bị ảnh hưởng. Mở v2 với ?full=1 để tạm thấy đủ chức năng (lưu lại), ?full=0 để quay về giao diện NV.
const FULL_KEY = "thidua-v2-full";
function wantsFull() {
  try {
    const q = new URLSearchParams(location.search).get("full");
    if (q === "1") localStorage.setItem(FULL_KEY, "1"); else if (q === "0") localStorage.removeItem(FULL_KEY);
    return localStorage.getItem(FULL_KEY) === "1";
  } catch { return false; }
}
let defaultEmp = null;

export function getViewAs() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    return (v && (v.role === "employee" ? !!v.staff_id : v.role === "manager") ? v : null) || defaultEmp;
  } catch { return defaultEmp; }
}
export function setViewAs(v) {
  try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch { /* bỏ qua */ }
}
// D72: header gửi kèm mọi truy vấn dữ liệu để máy chủ cấp ĐÚNG quyền của vai đang xem (chỉ tài khoản chủ quản được hạ quyền)
export function viewAsHeader() {
  const v = getViewAs(); if (!v) return null;
  const b64 = (t) => btoa(String.fromCharCode(...new TextEncoder().encode(t)));
  return v.role === "employee" ? "emp:" + b64(String(v.staff_id)) : "mgr:" + b64(JSON.stringify(v.stores || []));
}
// Dòng memberships dùng cho giao diện (S.me) từ dòng thật (S.realMe)
export function applyMe(real) {
  defaultEmp = null;
  // 08/12/2026: gộp v3 vào v2 → quản lý / chủ quản mở v2 thấy đủ chức năng quản lý (bỏ mặc định giao diện NV)
  if (false && real?.role === "owner" && real.staff_id && !wantsFull()) defaultEmp = { role: "employee", staff_id: real.staff_id, auto: true };
  const va = real?.role === "owner" ? getViewAs() : null;
  if (!va) return real;
  return { ...real, role: va.role, staff_id: va.role === "employee" ? va.staff_id : real.staff_id, stores: va.role === "manager" ? (va.stores || []) : [], viewAs: va };
}
// Danh sách nhân sự như tài khoản thật nhìn thấy (RLS can_see_staff)
export function filterStaff(rows, me) {
  const va = me?.viewAs;
  if (!va) return rows;
  if (va.role === "employee") return rows.filter((s) => s.id === me.staff_id);
  return rows.filter((s) => (me.stores || []).includes(s.dept));
}
