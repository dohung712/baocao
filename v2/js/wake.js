// D149 (24/12/2026) MỞ LẠI TOOL. NV báo không thấy việc: tool để mở từ hôm trước, hôm nay bật máy lên thì trang vẫn giữ danh sách việc cũ và code cũ.
//  • wake(lý do): tải lại dữ liệu chung + báo trang đang mở tự tải ("wake"), khi: quay lại màn hình, có mạng lại, máy ngủ dậy, realtime nối lại. Sang ngày mới thì mở lại cả trang
//  • bản mới: so app.js?v=N đang chạy với trang trên máy chủ; khác thì tự mở lại tool lúc máy để không (≥ 5 phút không chạm) hoặc ở lần đổi trang.
//    Đang mở hộp, đang gõ, đang chọn ảnh, đang học bài thì không đụng tới
import { vnToday } from "./ui.js";
import { S, poke, loadAll } from "./store.js";

const AWAY = 20e3, GAP = 90e3, SPACE = 10e3, IDLE = 5 * 60e3, CHECK = 10 * 60e3, OPEN_CHECK = 30 * 60e3;
let last = 0, soon = null, owed = false, hid = 0, tick = Date.now(), day = vnToday(), reopen = () => {};
let asked = 0, fresh = "", dirty = false, acted = Date.now();
const busy = () => dirty || !document.getElementById("modal")?.hidden || !!document.querySelector('[data-x="quit"]');

export function wake(why = "") {
  if (!S.me) return;
  if (document.hidden) { owed = true; return; }
  const gone = Date.now() - last;
  if (why === "rejoin" && gone < 30e3) return;   // vừa tải xong thì realtime nối lại: khỏi tải lần nữa
  if (gone < SPACE) { soon ||= setTimeout(() => { soon = null; wake(why); }, SPACE - gone); return; }
  last = Date.now(); owed = false;
  const next = vnToday() !== day && !busy(); if (next) { day = vnToday(); reopen(); } else poke("wake");
  loadAll().catch(() => {}); checkVer();
}

// ---------- bản mới ----------
const RUN = (document.querySelector('script[src*="app.js?v="]')?.getAttribute("src").match(/v=(\d+)/) || [])[1] || "";
function apply() {
  if (!fresh || busy() || navigator.onLine === false) return false;
  try {   // mỗi bản tối đa 1 lần / 10 phút: mạng yếu, máy mở lại vẫn ra bản cũ thì không quay vòng
    const [v, t] = (sessionStorage.getItem("v2-fresh") || "").split("|"); if (v === fresh && Date.now() - Number(t) < CHECK) return false;
    sessionStorage.setItem("v2-fresh", fresh + "|" + Date.now());
  } catch { return false; }
  location.reload(); return true;
}
const calm = () => (Date.now() - acted >= IDLE ? apply() : false);
export async function checkVer() {
  if (!fresh && RUN && Date.now() - asked >= CHECK) {
    asked = Date.now();
    try {
      const r = await fetch(location.pathname, { cache: "no-cache", credentials: "same-origin" }), v = r.ok ? ((await r.text()).match(/app\.js\?v=(\d+)/) || [])[1] : "";
      if (Number(v) > Number(RUN)) { fresh = v; navigator.serviceWorker?.getRegistration?.().then((x) => x?.update()).catch(() => {}); }
    } catch { asked = 0; }   // chưa có mạng: lần sau hỏi lại
  }
  return calm();
}
// Gọi khi đổi trang: việc đang gõ dở (nếu có) đã bỏ → có bản mới thì mở lại ngay ở trang vừa chọn. Trả true = đang mở lại
export function pageOpened() { dirty = false; return apply(); }

export function startWake(open) {
  reopen = open;
  for (const ev of ["pointerdown", "keydown", "touchstart"]) addEventListener(ev, () => { acted = Date.now(); }, { capture: true, passive: true });
  for (const ev of ["input", "change"]) document.addEventListener(ev, () => { dirty = true; }, true);
  document.addEventListener("click", (e) => { if (e.target.closest?.('input[type="file"],[data-dc="+"],[data-dc="-"]')) dirty = true; }, true);   // mở máy ảnh / thư viện ảnh, chỉnh số cam kết
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { hid = Date.now(); return; }
    tick = Date.now(); if (owed || Date.now() - hid >= AWAY || vnToday() !== day) wake("back");
  });
  addEventListener("pageshow", (e) => { if (e.persisted) wake("back"); });
  addEventListener("online", () => wake("online"));
  setInterval(() => {   // máy tính ngủ dậy (trang không bị ẩn) hoặc qua 0 giờ
    const now = Date.now(), gap = now - tick; tick = now; if (document.hidden) return;
    if (gap > GAP || (vnToday() !== day && !busy())) wake("clock"); else if (fresh || now - asked > OPEN_CHECK) checkVer();
  }, 15e3);
  asked = Date.now() - OPEN_CHECK + 120e3;   // vừa mở trang: 2 phút sau hỏi lại 1 lần (mạng yếu thì trang có thể vừa mở từ bản lưu trên máy)
}
