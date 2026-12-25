// D139 Tiếng Anh Topzone: ai được học (tách riêng cho nhẹ, app.js nạp ngay lúc mở tool)
import { S, setting, staffById, isManager } from "./store.js";

export const enRule = () => ({ on: true, from: "2026-12-24", hm: "23:00", dept: "Topzone", free: ["Quản Lý", "TGDĐ"], days: 30, pass: 80, per: 3, ...(setting("EN_RULE", {}) || {}) });
export const isLearner = () => { const r = enRule(); return r.on !== false && !isManager() && staffById(S.me?.staff_id)?.dept === r.dept; };
// D161 Nhân viên TGDĐ học tự nguyện, cùng chế độ với quản lý
// D146 Quản lý tự học: có mã nhân viên thì lưu tiến độ, không hạn, không tính quên (SQL _en_free)
export const isFree = () => { const r = enRule(), id = S.me?.staff_id; return r.on !== false && !!id && (isManager() || (r.free || []).includes(staffById(id)?.dept)); };
export const enPage = () => (isManager() ? enRule().on !== false : isLearner() || isFree());
// D141 số bài phải học, hiện trên tab Tiếng Anh của NV. Gọi mỗi lần có en_state mới
let due = 0;
export const enBadge = () => (due ? `<b class="badge" title="Bài phải học">${due}</b>` : "");
export function setEnDue(st) {
  if (!st) return; due = st.on && !st.free ? st.days.filter((x) => !x.done).length : 0;
  if (!isManager()) document.querySelectorAll('#tabbar [data-page="english"], #nav [data-page="english"]').forEach((b) => { b.querySelector(".badge")?.remove(); b.insertAdjacentHTML("beforeend", enBadge()); });
}
