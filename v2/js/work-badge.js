// D149 Số việc còn lại trên tab "Việc hôm nay" của nhân viên (giống enBadge). Trang Hôm nay tự đặt số; ở trang khác thì đếm nhẹ 1 câu hỏi khi có việc thay đổi.
import { vnToday } from "./ui.js";
import { S, isManager, onChange } from "./store.js";

let left = 0, key = "";
const now = () => (S.me?.staff_id || "") + vnToday();
export const workBadge = () => (left && key === now() ? `<b class="badge" title="Việc còn phải làm">${left}</b>` : "");
export function setWork(n) {
  left = n; key = now(); if (isManager()) return;
  document.querySelectorAll('#tabbar [data-page="today"], #nav [data-page="today"]').forEach((b) => { b.querySelector(".badge")?.remove(); b.insertAdjacentHTML("beforeend", workBadge()); });
}
let timer = null, bound = false;
export function startBadge(onHome) {
  if (isManager() || !S.me?.staff_id) return;
  const ask = (ms) => { clearTimeout(timer); timer = setTimeout(() => { if (!onHome() && !document.hidden) import("./emp-work.js").then((m) => m.countWork()).catch(() => {}); }, ms); };
  ask(2500); if (bound) return; bound = true;
  onChange((w) => { if (w === "jobs" || w === "wake") ask(1500); });
}
