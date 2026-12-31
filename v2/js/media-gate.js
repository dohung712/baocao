// D167 Quá giờ mà còn nợ báo cáo truyền thông: nhân viên phụ trách chỉ mở được tab Truyền thông tới khi nộp đủ. Không có nút bỏ qua.
//   Không áp cho quản lý, người không phụ trách, chế độ xem thử. Không hỏi được máy chủ (mất mạng) thì giữ nguyên tình trạng đang có.
//   Đang làm dở việc khác lúc vừa tới hạn: báo trước, chờ đóng hộp thoại và tối đa 3 phút rồi mới chuyển, để không mất nội dung đang nhập.
import { toast } from "./ui.js";
import { S, rpc, isManager } from "./store.js";

let on = false, timer = null, busy = false, open = null, bound = false;
export const owes = () => on;
const cls = () => document.documentElement.classList.toggle("mdg", on);
export function release() { on = false; cls(); document.dispatchEvent(new Event("work:done")); }   // trang Truyền thông không mở được thì không giữ người dùng lại
const modalOpen = () => { const m = document.getElementById("modal"); return !!m && !m.hidden; };
function enter(soft, t0 = Date.now()) {
  if (soft && Date.now() - t0 < 18e4) { clearTimeout(timer); timer = setTimeout(() => check(false), 18e4); return; }
  if (modalOpen()) { clearTimeout(timer); timer = setTimeout(() => check(false), 1e4); return; }
  on = true; cls(); open?.("media");
}
export async function check(soft = false) {
  if (!S.me?.staff_id || isManager() || S.me.viewAs) { if (on) release(); return; }
  if (busy) return; busy = true;
  try {
    const r = await rpc("media_debt"), was = on;
    clearTimeout(timer);
    if (r?.n > 0) { if (!was) { if (soft) toast("Đã quá giờ báo cáo truyền thông. Làm xong việc đang mở rồi mở tab Truyền thông nhé.", 8000); enter(soft); } }
    else {
      if (was) { release(); open?.(null); toast("Đã xong, các chức năng khác dùng lại được rồi", 5000); }
      if (r?.next) timer = setTimeout(() => check(true), Math.min(Date.parse(r.next) - Date.parse(r.now) + 3000, 2e9));
    }
  } catch { /* mất mạng: thử lại lần sau */ } finally { busy = false; }
}
export function initGate(go) {
  open = go; check(false); if (bound) return; bound = true;
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !document.getElementById("app").hidden) check(false); });
  document.addEventListener("media:sent", () => check(false));
}
