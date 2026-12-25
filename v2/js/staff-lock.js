// D154 🔒 Khoá / Mở lại nhân viên: khoá riêng từng phần, tạm khoá đăng nhập, nghỉ việc. Máy chủ chặn thật (hàm _lock_req + RLS), file này chỉ là giao diện.
import { $, esc, toast, modal, confirmBox, vnToday, addDays, dmy, dow } from "./ui.js";
import { sb, S, rpc, errMsg, isManager, loadStaff } from "./store.js";

export const AREAS = [
  ["jobs", "Công việc", "Không xem, nhận, nộp việc, vệ sinh, cam kết. Việc tới hạn trong lúc khoá được miễn, không trừ sao"],
  ["input", "Nhập số liệu", "Không gửi báo cáo ngày, doanh thu, lũy kế, đánh giá phục vụ"],
  ["view", "Xem số liệu", "Không xem doanh thu, thi đua, xếp hạng, số siêu thị, hỏi Trợ lý"],
  ["shift", "Ca và lịch bận", "Không đăng ký bận / OFF, không tự sửa ca"],
  ["push", "Thông báo", "Không gửi thông báo tới điện thoại"],
];
const nameOf = (a) => AREAS.find((x) => x[0] === a)?.[1] || a;
const names = (l) => (l || []).map(nameOf).join(", ");
const untilTxt = (iso) => { if (!iso) return "tới khi quản lý mở lại"; const d = new Date(Date.parse(iso) + 7 * 36e5).toISOString(), y = addDays(d.slice(0, 10), -1); return d.slice(11, 16) === "00:00" ? `hết ${dow(y)} ${dmy(y)}` : `tới ${d.slice(11, 16)} ${dow(d.slice(0, 10))} ${dmy(d.slice(0, 10))}`; };
const live = (l) => l && (!l.until || Date.parse(l.until) > Date.now());

// ---------- Quản lý ----------
// trạng thái từng NV: { lock, off (đăng nhập đang tắt), mgr (tài khoản quản lý: không khoá ở đây), none (chưa có tài khoản) }
export async function loadLocks() {
  const [a, b] = await Promise.all([sb.from("staff_locks").select("*"), sb.from("memberships").select("staff_id,role,active").not("staff_id", "is", null)]);
  if (a.error) throw a.error; if (b.error) throw b.error;
  const out = new Map(), at = (id) => out.get(id) || out.set(id, { lock: null, acc: [] }).get(id);
  for (const l of a.data || []) if (live(l)) at(l.staff_id).lock = l;
  for (const m of b.data || []) at(m.staff_id).acc.push(m);
  for (const x of out.values()) { x.mgr = x.acc.some((m) => m.role !== "employee"); x.off = x.acc.length > 0 && !x.acc.some((m) => m.active); }
  return out;
}
export const isLocked = (s, x) => !!(x?.lock || x?.off || (s.hidden && !x?.mgr));
export function lockPill(s, x) {
  const l = x?.lock, sub = (t) => `<div class="tiny muted">${esc(t)}</div>`;
  if (l?.kind === "quit" || (s.hidden && x?.off)) return '<span class="pill mute">Nghỉ việc</span>';
  if (l?.kind === "temp") return `<span class="pill bad">Tạm khoá</span>${sub(untilTxt(l.until))}`;
  if (l) return `<span class="pill warn">Khoá ${l.areas.length} phần</span>${sub(names(l.areas))}${l.until ? sub(untilTxt(l.until)) : ""}`;
  if (x?.off) return '<span class="pill bad">Khoá đăng nhập</span>';
  return s.hidden ? '<span class="pill mute">Đang ẩn</span>' : '<span class="pill ok">Hoạt động</span>';
}

export async function openLock(s, x) {
  const l = x?.lock, on = isLocked(s, x), kind = l?.kind || "part", noPart = !!(x?.off && !l), today = vnToday();
  const opt = (k, t, d) => `<label class="lk-k"><input type="radio" name="kind" value="${k}" ${k === (noPart && kind === "part" ? "temp" : kind) ? "checked" : ""} ${k === "part" && noPart ? "disabled" : ""}><span><b>${t}</b><small>${d}</small></span></label>`;
  const v = await modal(`<h3>Khoá / Mở lại: ${esc(s.name)}</h3>
    ${on ? `<div class="banner warn lk-now"><div class="grow"><b>Đang khoá:</b> ${l?.kind === "part" ? esc(names(l.areas)) : l?.kind === "temp" ? "đăng nhập" : s.hidden ? "đăng nhập, ẩn khỏi danh sách" : "đăng nhập"}${l ? `, ${esc(untilTxt(l.until))}` : ""}${l?.reason ? `<br>Lý do: ${esc(l.reason)}` : ""}</div><button class="btn primary" type="button" data-v="open">Mở lại</button></div>` : ""}
    <form class="stack">
      <div class="lk-ks">${opt("part", "Khoá từng phần", "Vẫn đăng nhập được, chỉ khoá phần bạn chọn")}${opt("temp", "Tạm khoá đăng nhập", "Không vào tool được, tên vẫn trong danh sách")}${opt("quit", "Nghỉ việc", "Khoá đăng nhập và ẩn tên, giữ toàn bộ dữ liệu cũ")}</div>
      <fieldset class="lk-as" id="lkAreas"><legend>Phần cần khoá</legend>${AREAS.map(([k, t, d]) => `<label class="lk-k"><input type="checkbox" name="a_${k}" ${l?.areas?.includes(k) ? "checked" : ""}><span><b>${t}</b><small>${d}</small></span></label>`).join("")}</fieldset>
      <div class="fields" id="lkTime"><label>Khoá tới<select name="till"><option value="">Khi tôi mở lại</option><option value="${today}">Hết hôm nay</option><option value="${addDays(today, 2)}">Hết 3 ngày</option><option value="${addDays(today, 6)}">Hết 7 ngày</option><option value="pick" ${l?.until ? "selected" : ""}>Chọn ngày</option></select></label>
        <label id="lkDay">Hết ngày<input type="date" name="day" min="${today}" value="${l?.until ? new Date(Date.parse(l.until) + 7 * 36e5 - 1000).toISOString().slice(0, 10) : addDays(today, 1)}"></label></div>
      <label>Lý do (nhân viên đọc được)<input name="reason" maxlength="300" value="${esc(l?.reason || "")}"></label>
      <p class="msg err" id="lkMsg" role="alert"></p>
    </form><div class="modal-actions"><button class="btn" type="button" data-v="cancel">Huỷ</button><button class="btn danger" type="button" id="lkGo" data-v="submit">${on ? "Lưu thay đổi" : "Khoá"}</button></div>`, { onOpen: (b) => {
      const f = b.querySelector("form"), k = () => f.elements.kind.value;
      const draw = () => { $("#lkAreas").hidden = k() !== "part"; $("#lkTime").hidden = k() === "quit"; $("#lkDay").hidden = f.elements.till.value !== "pick"; $("#lkMsg").textContent = ""; };
      f.addEventListener("change", draw); draw();
      $("#lkGo").addEventListener("click", (e) => { if (k() === "part" && !AREAS.some(([a]) => f.elements["a_" + a].checked)) { e.stopPropagation(); $("#lkMsg").textContent = "Chọn ít nhất 1 phần cần khoá."; } });
    } });
  if (!v) return false;
  try {
    let r;
    if (v === "open") r = await rpc("staff_unlock", { p_staff: s.id });
    else {
      if (v.kind === "quit" && !(await confirmBox("Khoá vì nghỉ việc?", `<b>${esc(s.name)}</b> không vào tool được nữa, ẩn khỏi danh sách và ngừng nhận thông báo. Dữ liệu cũ giữ nguyên, mở lại được.`, "Khoá", true))) return false;
      const day = v.till === "pick" ? v.day : v.till;
      r = await rpc("staff_lock_set", { p_staff: s.id, p_kind: v.kind, p_areas: AREAS.map(([a]) => a).filter((a) => v["a_" + a] === "on"), p_until: v.kind !== "quit" && day ? `${addDays(day, 1)}T00:00:00+07:00` : null, p_reason: v.reason || "" });
    }
    toast(r.message, 3500); await loadStaff(); return true;
  } catch (e) { toast(errMsg(e), 5000); return false; }
}

// ---------- Nhân viên ----------
const PAGE_AREA = { health: "view", dt: "view", td: "view", rk: "view", num: "view", mon: "view", store: "view", score: "view", ranking: "view", me: "view", commit: "view", race: "view", nvtrack: "view", assistant: "view", report: "input", cv: "jobs", busy: "shift" };
let mine = null, bound = false;
export const lockText = (l) => `${l.kind === "part" ? `Quản lý đang tạm khoá: ${names(l.areas)}` : l.kind === "quit" ? "Tài khoản này đã ngừng sử dụng" : "Quản lý đang tạm khoá tài khoản của bạn"}${l.kind === "quit" ? "" : `, ${untilTxt(l.until)}`}.${l.reason ? ` Lý do: ${l.reason}` : ""}`;
export const myLock = () => rpc("my_lock").catch(() => undefined);   // undefined = không hỏi được máy chủ
function bar() {
  let b = $("#lockBar"); if (!mine) return b?.remove();
  if (!b) { b = document.createElement("div"); b.id = "lockBar"; b.className = "banner warn"; b.setAttribute("role", "status"); $("#view").before(b); }
  b.innerHTML = `<div>${esc(lockText(mine))}</div>`;
}
// trang thuộc phần đang khoá → hiện lời báo thay cho trang
export function lockPage(id, view) {
  const a = PAGE_AREA[id]; if (!a || !mine?.areas?.includes(a) || isManager()) return false;
  view.innerHTML = `<div class="empty"><b>Phần ${esc(nameOf(a))} đang khoá</b><br>Cần dùng thì liên hệ quản lý.</div>`; return true;
}
export function initLock(redraw) {
  const check = async () => {
    if (isManager() || S.me?.viewAs || !S.me?.staff_id) { mine = null; return bar(); }
    const l = await myLock(); if (l === undefined) return;
    if (l && l.kind !== "part") return location.reload();   // vừa bị khoá đăng nhập → về màn đăng nhập có ghi lý do
    const was = JSON.stringify(mine?.areas || []); mine = l || null; bar(); if (JSON.stringify(mine?.areas || []) !== was) redraw();
  };
  check(); if (bound) return; bound = true;
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("#app").hidden) check(); });
}
