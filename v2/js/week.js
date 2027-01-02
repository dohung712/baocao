// D132 (19/12/2026, chủ quản chốt) Phần "MỤC TIÊU" (trước 24/12 tên là "Mốc thứ 2") ở đầu trang Sức khỏe: còn thiếu bao nhiêu môn, bao nhiêu doanh thu để sáng thứ 2 đạt 2 mục tiêu.
//   QL: tick đổi môn (số tính lại ngay), bỏ chia doanh thu cho từng bạn (D177: cam kết sáng = mục tiêu ngày của từng bạn). NV: xem mốc siêu thị + chỉnh sức bán của mình (không dưới mức min).
//   Cách tính ở week-lib.js (máy chủ dùng chung để giao môn vào cam kết sáng).
import { esc, dm, toast, vnToday } from "./ui.js";
import { sb, S, rpc, callFn, errMsg } from "./store.js";
import { revGoal, minOf, monOf } from "./goal.js";
import { tr } from "./bi-brief.js";
import { CHN, pct, num } from "./hn.js";
import { weekEnd, weekRev, weekCon, powerOf, revDay } from "./week-lib.js";

const CHS = ["TGD", "AAR"];
const amt = (x, v) => (x.sl ? String(Math.ceil(v - 1e-9)) : v > 0 && v < 1 ? Math.max(10, Math.round(v * 1000)) + "k" : tr(v));
let W = { picks: [], powers: [] }, SEL = {}, PW = null;   // SEL = môn đang tick, chưa lưu · PW = sức bán đang chỉnh, chưa lưu

export async function loadWeek() {
  const end = weekEnd(vnToday()), get = (q) => q.then((r) => (r.error ? [] : r.data || []), () => []);
  const [picks, powers] = await Promise.all([get(sb.from("week_picks").select("branch,items").eq("week_end", end)), get(sb.from("staff_power").select("staff_id,power"))]);
  W = { picks, powers }; return W;
}
const own = (id) => num(W.powers.find((x) => String(x.staff_id) === String(id))?.power);
const revOf = (c, bi) => { const p = bi?.rev?.[c]; return p ? weekRev({ actual: p.actual, target: p.target, forecast: p.v?.forecast }, p.row?.data_through, vnToday(), revGoal()) : null; };
const conOf = (c, bi) => weekCon((bi?.contestRows || []).filter((r) => r.branch === c), bi?.contest?.[c]?.data_through, vnToday(), SEL[c] ? [...SEL[c]] : W.picks.find((x) => x.branch === c)?.items || null, monOf(c));

function tile(k, cap, big, unit, l1, l2) { return `<div class="wk-t ${k}"><p>${cap}</p><strong>${big}<small>${unit}</small></strong><b>${l1}</b><span>${l2}</span></div>`; }
function storeHtml(c, bi, mgr) {
  const r = revOf(c, bi), m = conOf(c, bi);
  if (!r && !m) return `<section class="hn-card"><div class="hn-h"><h3>${CHN[c]}</h3></div><p class="hn-none">Chưa có số BI của tháng này.</p></section>`;
  const t1 = m ? tile(m.now >= m.want ? "g" : "r", "Môn dự kiến từ 100%", `${m.now}/${m.want}`, "môn", m.now >= m.want ? "Đủ mốc, giữ đừng rớt" : `Thiếu ${m.want - m.now} môn`, `Mốc ${m.want} trên ${m.total} môn`) : `<div class="wk-t n"><p>Thi đua</p><b>Chưa có số</b></div>`;
  const day = revDay(bi?.rev?.[c], revGoal())?.need || 0;   // D177: số mỗi ngày luôn là mục tiêu ngày, khớp trang Hôm nay
  const t2 = r ? tile(r.fc >= r.goal ? "g" : r.fc >= 100 ? "y" : "r", `Doanh thu, mốc ${pct(r.goal)}`, Math.round(r.fc), "%", r.ok ? "Đủ cho sáng thứ 2" : `Hôm nay cần ${tr(day)}`, r.ok ? `Hôm nay cần ${tr(day)}, đang bán ${tr(r.pace)}/ngày` : `Đang bán ${tr(r.pace)}/ngày. Kịp mốc thì tới hết ${dm(r.end)} cần ${tr(r.gap)}`) : `<div class="wk-t n"><p>Doanh thu</p><b>Chưa có số</b></div>`;
  let list = "";
  if (m) {
    const row = (x) => { const inn = `<span class="hn-t"><button type="button" class="mon-a" data-mon="${esc(x.name)}">${esc(x.name)}</button><small>Dự kiến ${pct(x.fc)}${x.need ? (x.hold ? ", bán để khỏi rớt" : "") : ", đủ tới hết tuần"}</small></span><span class="hn-n"><b>${x.need ? (x.sl && x.per < 1 ? amt(x, x.need) : amt(x, x.per)) : "Đủ"}</b><small>${x.need ? (x.sl && x.per < 1 ? `cả tuần` : `mỗi ngày, tổng ${amt(x, x.need)}`) : ""}</small></span>`;
      return mgr ? `<label class="hn-row wk-m"><input type="checkbox" data-wkm="${c}" value="${esc(x.name)}" ${x.on ? "checked" : ""}>${inn}</label>` : `<div class="hn-row">${inn}</div>`; };
    const rest = m.all.filter((x) => !x.on), few = m.pick.length < m.want;
    list = `<div class="hn-h wk-h"><h4>Môn phải đạt để đủ mốc</h4><span class="${few ? "warn" : ""}">${few ? `Mới chọn ${m.pick.length}/${m.want} môn` : m.auto && !SEL[c] ? "Tool chọn các môn dễ đạt nhất" : `Đã chọn ${m.pick.length} môn`}</span></div>${[...m.pick].sort((a, b) => Number(!a.need) - Number(!b.need) || b.fc - a.fc).map(row).join("")}
      ${mgr && rest.length ? `<details class="hn-det" data-k="wk-${c}"><summary>Đổi sang môn khác (${rest.length})</summary>${rest.map(row).join("")}</details>` : ""}
      ${mgr && SEL[c] ? `<div class="wk-b"><button type="button" class="btn primary" data-wksave="${c}" ${few ? "disabled" : ""}>Lưu môn đã chọn</button><button type="button" class="btn" data-wkundo="${c}">Bỏ thay đổi</button></div>` : mgr && !m.auto ? `<button type="button" class="hn-link" data-wkauto="${c}">Để tool chọn lại</button>` : ""}`;
  }
  return `<section class="hn-card wk"><div class="hn-h"><h3>${CHN[c]}</h3><span>Tới hết ${dm((r || m).end)}, còn ${(r || m).left} ngày</span></div><div class="wk-2">${t1}${t2}</div>${list}</section>`;
}

// ---------- sức bán của mình (NV) ----------
const step = (v) => (v >= 20 ? 5 : v >= 5 ? 1 : 0.5);
function mineHtml(me) {
  if (!me?.t) return "";
  const p = powerOf(me, minOf(me.id), own(me.id)), lo = Math.ceil(p.floor * 10) / 10, cur = Math.max(lo, PW ?? Math.round(p.power * 10) / 10), ch = PW !== null && Math.abs(PW - p.power) > 0.04;
  return `<section class="hn-card"><div class="hn-h"><h3>Sức bán của bạn</h3><span>Số bạn bán được trong 1 ngày</span></div>
    <div class="hn-row"><div class="hn-t"><b>Mỗi ngày</b><small>Thấp nhất ${tr(lo)}, bằng mức min ${pct(minOf(me.id))}</small></div><div class="dc-step"><button type="button" data-pw="-" aria-label="Giảm sức bán" ${cur <= lo ? "disabled" : ""}>−</button><b>${tr(cur)}</b><button type="button" data-pw="+" aria-label="Tăng sức bán">+</button></div></div>
    ${ch ? '<button type="button" class="btn primary block dc-go" data-pw="save">Lưu sức bán</button>' : ""}
    <p class="hn-note">Số này dùng để chia môn thi đua vào cam kết mỗi sáng. Doanh thu cam kết tính theo đích của bạn.</p></section>`;
}

export function weekHtml(bi, { mgr = false, me = null, store = true } = {}) {
  const note = `<p class="hn-note wk-note">Sáng thứ 2 mở BI phải đạt 2 mốc: ${CHS.some(monOf) ? `số môn dự kiến từ 100% là ${CHS.map((c) => `${CHN[c]} ${monOf(c) ? monOf(c) + " môn" : "hơn nửa số môn"}`).join(", ")}` : "hơn nửa số môn thi đua dự kiến từ 100%"} và doanh thu dự kiến từ ${pct(revGoal())}.</p>`;
  return `${note}${store ? `<div class="hn-2">${CHS.map((c) => `<div class="hl-col">${storeHtml(c, bi || {}, mgr)}</div>`).join("")}</div>` : ""}${mgr ? "" : mineHtml(me)}
    ${mgr && S.me?.role === "owner" && !S.me.viewAs ? '<div class="hl-links"><button type="button" class="hn-link" data-wkpics>Xuất lại 5 ảnh vào Dropbox</button></div>' : ""}`;
}
// Gắn 1 lần mỗi lần mở trang. bi() = số đang hiện · paint = vẽ lại · me() = số của mình (NV)
export function bindWeek(view, { bi, paint, mgr, me = () => null }) {
  const save = async (b, fn, msg) => { if (S.me.viewAs) return toast("Đang xem thử, không lưu", 3000); b.disabled = true; try { const r = await fn(); await loadWeek(); toast(msg || r.message, 4500); } catch (e) { toast(errMsg(e), 5000); } paint(); };
  const change = (e) => {
    const i = e.target.closest("[data-wkm]"); if (!i) return;
    const c = i.dataset.wkm, s = SEL[c] || new Set(conOf(c, bi())?.pick.map((x) => x.name) || []); if (i.checked) s.add(i.value); else s.delete(i.value);
    if (!s.size) { i.checked = true; return toast("Chọn ít nhất 1 môn", 2500); }
    SEL[c] = s; paint(); view.querySelector(`[data-wkm="${c}"][value="${CSS.escape(i.value)}"]`)?.focus({ preventScroll: true });
  };
  const click = (e) => {
    const b = e.target.closest("[data-wksave],[data-wkundo],[data-wkauto],[data-pw],[data-wkpics]"); if (!b) return; const d = b.dataset;
    if (d.wkundo) { delete SEL[d.wkundo]; return paint(); }
    if (d.wksave || d.wkauto) { const c = d.wksave || d.wkauto, items = d.wksave ? [...SEL[c]] : []; return save(b, async () => { await rpc("week_pick_save", { p_branch: c, p_week: weekEnd(vnToday()), p_items: items }); delete SEL[c]; }, "Đã lưu. Bạn nào chưa nhận cam kết thì khoảng 5 phút nữa số tính lại"); }
    if (d.wkpics !== undefined) return save(b, () => callFn("notify", { mode: "export_now" }));
    const x = me(); if (!x) return;
    const p = powerOf(x, minOf(x.id), own(x.id)), lo = Math.ceil(p.floor * 10) / 10, cur = Math.max(lo, PW ?? Math.round(p.power * 10) / 10);
    if (d.pw === "save") return save(b, async () => { await rpc("staff_power_save", { p_staff: x.id, p_power: cur }); PW = null; }, "Đã lưu sức bán. Chưa nhận cam kết thì khoảng 5 phút nữa số tính lại, nhận rồi thì áp dụng từ sáng mai");
    const s = step(cur); PW = Math.round(Math.max(lo, d.pw === "+" ? Math.floor(cur / s + 1e-6) * s + s : Math.ceil(cur / s - 1e-6) * s - s) * 10) / 10; paint(); view.querySelector(`[data-pw="${d.pw}"]`)?.focus({ preventScroll: true });
  };
  view.addEventListener("change", change); view.addEventListener("click", click);
  return () => { view.removeEventListener("change", change); view.removeEventListener("click", click); SEL = {}; PW = null; };
}
