// D126 (19/12/2026, chủ quản chốt) Giao diện NHÂN VIÊN. Trang đầu: việc hôm nay (D136: lên đầu, luôn mở; trước nằm trong mục gập nên NV báo không thấy việc) → số của tôi → cam kết → số siêu thị + môn cần đẩy → lịch ca, mục khác.
//   D149 (24/12/2026): việc (emp-work.js) tải riêng và hiện trước; số doanh thu, thi đua, xếp hạng tải sau, lỗi hay chậm cũng không che mất việc.
//   today = Việc hôm nay · health = Sức khỏe (D128: doanh thu, thi đua, xếp hạng chung 1 trang, số của mình trước) · quick = nút ➕ giữa thanh dưới.
//   Quản lý vẫn dùng pages/today.js như cũ.
import { $, esc, fmt, toast, modal, vnToday, addDays, dm, dow, dmy } from "../ui.js";
import { sb, S, rpc, onChange, isHidden, setting, staffById, errMsg, isNetErr } from "../store.js";
import { loadTypes, jobCard, openSubmit, whenTxt, openCv } from "../jobs-common.js";
import { slotText } from "../lib-shift.js";
import { pushState, enablePush, disablePush, isIOS } from "../push.js";
import { loadBi } from "../bi.js";
import { openTeamShift } from "../team-shift.js";
import { openShiftFix, weekStrip } from "../shift-fix.js";   // D76
import { openStaffInsight } from "../staff-insight.js";
import { openThemes } from "../theme.js";
import { commitCard } from "../commit-card.js";
import { revGoal } from "../goal.js";
import { groupMon } from "../lib-mon.js";
import { tr } from "../bi-brief.js";
import { CHN, pct, storeCard, monRow, monOf, lateNote } from "../hn.js";
import { loadMyDays, myDay, myNumber, commitHtml, commitClick, commitGate } from "../day-commit.js";   // D126
import { toolOn, cell } from "../tools.js";
import { monBars } from "../mon-bars.js";   // D130
import { cardItems, rank } from "../lib-health.js";   // D128
import { sameProg } from "../prog-match.js";
import { loadPeople, conStore, rankHtml, storeHero, shell, bindNav } from "./health.js";
import { loadWeek, weekHtml, bindWeek } from "../week.js";   // D132
import { splitCombo, comboCard, openCombo } from "../combo.js";   // D122 thẻ gộp
import { isLearner, isFree } from "../en-card.js";   // D139 Tiếng Anh Topzone
import { W, fit, forget, loadWork, workParts, markSeen } from "../emp-work.js";   // D149
import { feed, fill, slot, pause, rows } from "../feed.js";
import { tabIcon } from "../icons.js";

const APPS = [
  ["inpopup", "🏷️", "In Pop Up"],   // D118 trang riêng inpopup.html (go() trong app.js mở)
  ["cv:busy", "🗓️", "Lịch bận / OFF"], ["cv:clean", "🧹", "Vệ sinh"], ["cv:tiktok", "🎬", "TikTok"], ["cv:rs", "🏍️", "Roadshow"], ["cv:flyer", "📄", "Tờ rơi"], ["cv:mtk", "🏘️", "Truyền thông theo khu"],
  ["cv:fund", "💵", "Quỹ"], ["guide", "📖", "Hướng dẫn"], ["report", "📝", "Báo cáo ngày"], ["cv:vio", "📋", "Biên bản"],
  ["ai", "🤖", "Trợ lý AI"], ["top1", "🏆", "Trợ lý top 1"], ["store", "🏢", "Siêu thị"], ["english", "🗣️", "Tiếng Anh"], ["theme", "🎨", "Giao diện"], ["history", "🕒", "Đã nộp"], ["assistant", "💬", "Hỏi đáp"], ["rules", "📜", "Rule"],
];   // D183: thứ tự này cũng là thứ tự ô ở bảng công cụ đầu trang
const appOk = (k) => k === "english" ? isLearner() || isFree() : toolOn(k.replace("cv:", "")) && (   // D126: công cụ QL đang cất thì NV cũng không thấy
  k.startsWith("cv:") ? !isHidden("cv") && !isHidden("cv." + k.slice(3)) : !isHidden(k));
// D179: 4 nút hay dùng ngay đầu trang Việc hôm nay, khỏi mở ＋ rồi chọn
const TOP4 = [["job", "Nộp ảnh<br>công việc"], ["inpopup", "In<br>Pop Up"], ["cv:busy", "Lịch bận<br>/ OFF"], ["report", "Báo cáo<br>cuối ca"]];
const top4Html = () => { const l = TOP4.filter(([k]) => k === "job" || appOk(k)); return `<nav class="e-top4" aria-label="Làm nhanh">${l.map(([k, t]) => `<button type="button" data-go="${k}"><span>${tabIcon("e-" + k)}</span><b>${t}</b></button>`).join("")}</nav>`; };
// D183: bảng công cụ ngay dưới 4 nút (thay "Mục khác" gập ở cuối trang): 7 ô + Tất cả, bấm Tất cả thì mở đủ tại chỗ
let allTools = false;
const toolsHtml = () => {
  const l = APPS.filter(([k]) => appOk(k) && !TOP4.some(([x]) => x === k)), long = l.length > 8; if (!l.length) return "";
  return `<section class="hn-card tb" aria-label="Công cụ"><div class="tb-g">${(long && !allTools ? l.slice(0, 7) : l).map(([k, i, t]) => cell(k.replace("cv:", ""), i, t, `data-go="${k}"`)).join("")}${long ? cell(allTools ? "less" : "all", "▦", allTools ? "Thu gọn" : "Tất cả", `data-tb aria-expanded="${allTools}"`) : ""}</div></section>`;
};
const upd = (iso) => { if (!iso) return ""; const d = new Date(Date.parse(iso) + 7 * 3600e3).toISOString(); return `${d.slice(11, 16)} ${d.slice(8, 10)}/${d.slice(5, 7)}`; };
const monthFrom = () => vnToday().slice(0, 8) + "01";

// Tiến độ chuẩn của tháng + số ngày còn bán (theo số ngày làm việc được giao, không có thì theo lịch; tính cả hôm nay)
function month(workDays) {
  const t = vnToday(), day = Number(t.slice(8)), dim = new Date(Date.UTC(Number(t.slice(0, 4)), Number(t.slice(5, 7)), 0)).getUTCDate(), cal = dim - day + 1;
  return { day, dim, pace: Math.round((day * 100) / dim), left: Math.max(1, workDays ? Math.round((Number(workDays) * cal) / dim) : cal), byShift: !!workDays };
}

// ---------- số của tôi + số siêu thị (giữ lại để mở trang là thấy ngay, tải mới phía sau). Việc nằm ở emp-work.js ----------
const EMPTY = () => ({ key: "", ready: false, bi: null, dc: [], mine: null, people: [], m: month(null), card: null });
let D = EMPTY();
const dKey = () => (S.me?.staff_id || "") + "|" + vnToday(), fitD = () => { if (D.key !== dKey()) D = { ...EMPTY(), key: dKey() }; return D; };
async function loadNums(live, paint, home) {
  const d = fitD(), me = S.me.staff_id, today = vnToday(), bad = [], showStore = !isHidden("store"), showScore = !isHidden("score");
  // 1 phần lỗi thì giữ số cũ của phần đó, các phần khác vẫn hiện
  const part = (name, p, set) => p.then((v) => { if (live() && D === d) set(v); }).catch((e) => { bad.push(e); console.warn(`Số của tôi, ${name}:`, errMsg(e)); });
  // D180: bảng điểm và số từng bạn là 2 câu nặng nhất; trang Việc hôm nay hỏi sau khi các số nhẹ đã hiện, Sức khỏe hỏi cùng lúc
  const heavy = () => Promise.all([
    showScore && part("bảng điểm", rpc("score_board", { p_from: monthFrom(), p_to: today, p_full: true }), (v) => { d.mine = (Array.isArray(v) ? v : []).find((r) => r.staff_id === me) || null; }),   // target CẢ THÁNG của mình
    showScore && part("xếp hạng", loadPeople(), (v) => { d.people = v || []; }),   // D128 số từng bạn để xếp hạng
  ]);
  const light = Promise.all([
    showStore && part("số siêu thị", loadBi(null, 35), (v) => { d.bi = v; }),
    part("ngày làm việc", rows(sb.from("monthly_targets").select("work_days,month").eq("staff_id", me).order("month", { ascending: false }).limit(3)), (v) => { d.m = month((v || []).find((r) => String(r.month).slice(0, 7) === today.slice(0, 7))?.work_days); }),
    showStore && part("thẻ BI", rows(sb.from("bi_files").select("data,data_through,processed_at").eq("kind", "staff_card").eq("status", "ok").eq("staff_id", me).eq("month", today.slice(0, 7)).order("data_through", { ascending: false }).limit(1)), (v) => { d.card = v?.[0] || null; }),
    showStore && part("cam kết", loadMyDays(me), (v) => { d.dc = v || []; }),   // D126
    part("mục tiêu", loadWeek(), () => {}),   // D132
  ]);
  const all = home ? Promise.race([light, pause(4000)]).then(() => live() && Promise.all([light, heavy()])) : Promise.all([light, heavy()]);
  if (!d.ready) { await Promise.race([home ? light : all, pause(5000)]); if (live()) { d.ready = true; paint(); } }   // chậm quá 5 giây thì hiện phần đã có
  await all; if (live()) d.ready = true;
  const net = bad.find(isNetErr); if (net) throw net;
}

// ---------- khung trang ----------
// nums = chỉ số (Sức khỏe) · work = có thêm việc (Việc hôm nay). Mỗi nguồn tự tải, tự thử lại; lỗi ở số không chạm tới việc
function page(view, ctx, { draw, title, work = false, mounts }) {
  const go = ctx.go || ((id) => { location.hash = id; });
  if (!S.me?.staff_id) { view.innerHTML = `<div class="page-h"><h1>${title}</h1></div><div class="banner info"><div>Tài khoản chưa gắn mã nhân viên.</div></div>`; return null; }
  view.innerHTML = `<div class="page-h td-head e-ph"><div><h1>${title}</h1><p>${dow(vnToday())} ${dmy(vnToday())}</p></div></div><div class="emp"></div>`;
  const box = view.querySelector(".emp"), alive = () => box.isConnected;
  let numAt = 0, numT = null, workT = null, day = vnToday();
  const paint = () => { if (!alive()) return; fitD(); if (work) fit(); draw(box, { w, d, go }); if (work) markSeen(); };
  const w = work ? feed((live) => loadWork(live, paint), paint) : null;
  const d = feed((live) => loadNums(live, paint, work), paint, { max: 30e3, tries: 4 });
  const runNums = () => { clearTimeout(numT); numT = null; numAt = Date.now(); d.run(); }, runWork = () => { clearTimeout(workT); workT = null; w?.run(); };
  const refresh = () => { runWork(); runNums(); mounts?.(); };   // vừa nộp việc, nhận cam kết, sửa ca
  paint(); refresh();
  view.onclick = (e) => onClick(e, { go, refresh, w, d });
  const off = onChange((x) => {
    if (!alive()) return;
    if (x === "wake") return refresh();   // mở lại tool, có mạng lại, sang ngày mới (wake.js)
    if (work && (x === "jobs" || x === "cv")) workT ||= setTimeout(runWork, 700);
    if (["contest", "score", "results"].includes(x)) numT ||= setTimeout(runNums, Math.max(1500, numAt + 15e3 - Date.now()));   // số: gom lại, tối đa 1 lần / 15 giây
  });
  const timer = setInterval(() => {
    if (!alive() || document.hidden) return;
    if (vnToday() !== day) { day = vnToday(); return refresh(); }
    paint(); if (work && !w.busy && Date.now() - W.at > 300e3) { runWork(); mounts?.(); }   // để mở lâu: việc tự lấy lại mỗi 5 phút
  }, 60000);
  return () => { off(); clearInterval(timer); clearTimeout(numT); clearTimeout(workT); w?.stop(); d.stop(); };
}
// Bấm + / − chỉ vẽ lại khối cam kết, giữ chỗ đang bấm (không tải lại cả trang)
function redrawDc() {
  const a = document.activeElement?.closest?.("[data-dc]"), box = $(".hn .dc"); if (!box) return;
  const sel = a ? `[data-dc="${CSS.escape(a.dataset.dc)}"]${a.dataset.k === undefined ? "" : `[data-k="${CSS.escape(a.dataset.k)}"]`}` : "";
  const el = box.closest(".sl"); if (el) fill(el.parentElement, el.dataset.s, commitHtml(D.dc)); else box.outerHTML = commitHtml(D.dc);
  if (sel) $(".hn .dc")?.querySelector(sel)?.focus();
}
function jump(k) {
  const at = (x) => { const el = document.querySelector(`.ev [data-s="w-${x}"]`); return el?.firstElementChild ? el : null; }, el = k === "late" ? at("late") || at("hist") : at(k) || at("open");
  const dt = k === "next" && el?.querySelector("details"); if (dt) dt.open = true;
  el?.firstElementChild.scrollIntoView({ behavior: "smooth", block: "center" });
}
async function onClick(e, { go, refresh, w, d }) {
  const dc = e.target.closest("[data-dc]"); if (dc) return commitClick(dc, D.dc, redrawDc, refresh);   // D126
  const re = e.target.closest("[data-wk]"); if (re) { re.disabled = true; re.textContent = "Đang tải lại…"; const el = re.closest(".sl"); if (el) el._h = ""; if (re.dataset.wk === "nums") d.run(); else w?.run(); return; }   // D149
  const jp = e.target.closest("[data-jump]"); if (jp) return jump(jp.dataset.jump);
  const cb = e.target.closest("[data-combo]");
  if (cb) { const c = splitCombo(W.jobs || []).cards.find((x) => x.key === cb.dataset.combo); if (c && (await openCombo(c))) refresh(); return; }
  const wc = e.target.closest("[data-wc]");   // D169
  if (wc) { const k = wc.dataset.wc; if (k === "commit") { if (await commitGate()) refresh(); return; } return go(k, k === "media" ? { tab: wc.dataset.wt } : {}); }
  const j = e.target.closest("[data-job]");
  if (j) { const job = (W.jobs || []).find((x) => String(x.id) === j.dataset.job); if (job && (await openSubmit(job))) refresh(); return; }
  if (e.target.closest("[data-tb]")) { allTools = !allTools; const b = $(".emp"); fill(b, "tools", toolsHtml()); b.querySelector("[data-tb]")?.focus({ preventScroll: true }); return; }   // D183
  if (e.target.closest("[data-team]")) return openTeamShift();
  if (e.target.closest("[data-fix]")) return openShiftFix(S.me.staff_id, refresh);
  const ins = e.target.closest("[data-insight]"); if (ins) return openStaffInsight(ins.dataset.insight);
  const g = e.target.closest("[data-go]");
  if (g) { const k = g.dataset.go; if (!k) return; if (k === "job") return pickJob(go); if (k === "theme") return openThemes(); if (k === "cum") return (await import("../cumulative.js")).openCum(S.me.staff_id); if (k.startsWith("cv:")) return openCv(go, k.slice(3)); return go(k); }
  const p = e.target.closest("[data-push]");
  if (p) {
    e.preventDefault();
    if (p.dataset.push === "hide") { try { localStorage.setItem("thidua-v2-push-hide", vnToday()); } catch { /* bỏ qua */ } return drawPush(true); }
    p.disabled = true;
    try { if (p.dataset.push === "on") { await enablePush(); toast("Đã bật thông báo", 3500); } else { await disablePush(); toast("Đã tắt thông báo trên máy này"); } } catch (x) { toast(errMsg(x), 6000); }
    drawPush(true);
  }
}

let pushSt = null;
async function drawPush(force = false) {
  if (force || !pushSt) pushSt = await pushState().catch(() => "unsupported");
  const box = $("#empPush"); if (!box) return;
  const hidden = (() => { try { return localStorage.getItem("thidua-v2-push-hide") === vnToday(); } catch { return false; } })();
  if (pushSt === "on" || pushSt === "unsupported" || hidden) { box.innerHTML = ""; return; }
  box.innerHTML = `<div class="banner info td-push"><div class="grow"><b>🔔 Bật thông báo trên điện thoại</b><br>${pushSt === "ios-install" ? "iPhone: nút <b>Chia sẻ</b> → <b>Thêm vào MH chính</b>, mở tool từ biểu tượng ⚡ rồi bấm bật." : pushSt === "denied" ? "Trình duyệt đang chặn thông báo: vào cài đặt trình duyệt để cho phép." : "Nhận việc mới, nhắc trước hạn ngay trên màn hình khoá." + (isIOS() ? "" : " Nên thêm tool ra màn hình chính.")}</div>
    <div class="row">${pushSt === "off" ? `<button class="btn primary small" type="button" data-push="on">Bật</button>` : ""}<button class="btn ghost small" type="button" data-push="hide">Để sau</button></div></div>`;
}

// ---------- môn thi đua của tôi ----------
// D128: đếm theo thẻ BI (đủ mọi môn) để khớp bảng xếp hạng; môn nào QL có giao target thì hiện thêm số cần bán
function myItems() {
  const own = (D.mine?.items_detail || []).filter((x) => Number(x.target) > 0), c = D.card?.data;
  if (!c) return own.map((x) => ({ name: x.name, pct: Number(x.pct) || 0, actual: Number(x.actual) || 0, target: Number(x.target) }));
  return cardItems(c.programs, c.nodata_programs, c.staff?.contest_total).map((x) => { const t = Number(own.find((y) => sameProg(y.name, x.name))?.target) || null; return { ...x, target: t, actual: t ? (t * x.pct) / 100 : null }; });
}
// chia nhóm Giữ / Kéo lên / Cần đẩy / Đã đủ như trang Môn của QL, mốc 100%
function myGroups() {
  const items = myItems(), through = D.card?.data_through || addDays(vnToday(), -1);
  return groupMon(items.map((x) => ({ name: x.name, actual: x.pct, target: 100, forecast: null })), through, vnToday());
}
const two = (v) => fmt(v, v >= 100 ? 0 : v >= 10 ? 1 : 2);
function rankInfo() {
  const at = (by) => { const l = rank(D.people, by), i = l.findIndex((x) => x.id === String(S.me.staff_id)); return i < 0 ? null : `${i + 1}/${l.length}`; };
  const rev = at("rev"), con = at("con"); return rev || con ? { rev, con } : null;
}
// Siêu thị của mình; PG / Quản lý thấy cả 2
const myChs = () => { const d = staffById(S.me.staff_id)?.dept; return d === "TGDĐ" ? ["TGD"] : d === "Topzone" ? ["AAR"] : ["TGD", "AAR"]; };
const navRow = (go, name, sub, v) => `<button type="button" class="hn-row hn-nav" data-go="${go}"><span class="hn-t"><b>${name}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span><span class="hn-n"><b>${v}</b></span><i aria-hidden="true">›</i></button>`;

// ---------- 1. Hôm nay ----------
function storeBlock() {
  if (!D.bi) return "";
  const today = vnToday(), yesterday = addDays(today, -1), chs = myChs(), goal = revGoal();
  if (!chs.some((c) => D.bi.rev?.[c])) return "";
  const mon = (c) => { const m = monOf(D.bi, c, today); if (!m || !(m.giu.length + m.keo.length)) return "";
    return `<section class="hn-card"><div class="hn-h"><h2>Môn ${CHN[c]} cần đẩy</h2><span${m.through < yesterday ? ' class="warn"' : ""}>${lateNote(m.through, yesterday, m.live)}</span></div>
      ${m.giu.length ? `<h4>Giữ trên 100%</h4>${m.giu.slice(0, 2).map(monRow).join("")}` : ""}${m.keo.length ? `<h4>Kéo lên 100%</h4>${m.keo.slice(0, 3).map(monRow).join("")}` : ""}
      <div class="hn-foot"><button type="button" class="hn-link" data-go="td">Xem tất cả môn</button></div></section>`; };
  return `<div class="hn-goals${chs.length < 2 ? " one" : ""}">${chs.map((c) => storeCard(c, D.bi, goal)).join("")}</div>${chs.map(mon).join("")}`;
}
// Khung cố định, mỗi ô vẽ lại khi có thay đổi: thẻ việc luôn nằm đầu trang, các thẻ nạp riêng (đánh giá Google, ảnh tổng kết, cam kết vòng) không bị dựng lại mỗi phút
const HOME = `<div class="hn">${slot("top")}${slot("top4")}${slot("tools")}<section class="hn-card ev" data-k="viec">${["head", "late", "open", "done", "next", "hist"].map((k) => slot("w-" + k)).join("")}</section>
  ${slot("num")}${slot("dc")}<section class="hn-card st" id="empStar" hidden></section><section class="hn-card gr" id="empGreview" hidden></section><div id="empPush"></div>${slot("store")}${slot("cta")}<div id="empCommit"></div>${slot("navs")}${slot("shift")}<section id="empShot" hidden></section></div>`;
function drawHome(box, { w, d }) {
  if (!box.firstElementChild) box.innerHTML = HOME;
  const today = vnToday(), now = Date.now(), staff = staffById(S.me.staff_id), slots = setting("SHIFT_SLOTS", []), sh = (W.shifts || []).find((x) => x.d === today);
  const parts = workParts(w); for (const k of Object.keys(parts)) fill(box, "w-" + k, parts[k]);
  // giờ tan ca hôm nay → 2 giờ cuối hiện nút báo cáo
  const ends = sh?.ranges?.length ? sh.ranges.map((r) => r[1]) : (sh?.slots || []).map((i) => String(slots[i - 1] || "").split("-")[1]).filter(Boolean);
  const end = ends.sort().pop(), endAt = end ? Date.parse(`${today}T${end.padStart(5, "0")}:00+07:00`) : null;
  const closing = endAt && now >= endAt - 2 * 3600e3 && !isHidden("report"), work = !!(sh?.slots?.length || sh?.ranges?.length), off = !!sh && !work;
  const nv = myChs().length === 1, ten = String(staff?.name || "").trim().split(/\s+/).pop();
  fill(box, "top", `<header class="hn-top"><div><h1>Chào ${esc(ten || "bạn")}</h1><p>${dow(today) === "CN" ? "Chủ nhật" : "Thứ " + dow(today).slice(1)}, ${dm(today)}. ${sh ? (work ? esc(slotText(sh.slots, slots, sh.ranges)).replace(/^PG · /, "Ca ") : "Hôm nay bạn nghỉ") : W.shifts ? "Chưa có lịch ca" : ""}</p></div></header>`);
  fill(box, "top4", top4Html()); fill(box, "tools", toolsHtml());
  fill(box, "cta", closing ? `<button type="button" class="btn primary block hn-cta" data-go="report">Sắp tan ca ${esc(end)}: làm báo cáo cuối ca</button>` : "");
  fill(box, "shift", `<section class="hn-card"><div class="hn-h"><h2>Lịch ca 7 ngày</h2><button class="hn-link" type="button" data-team>Ca cả nhóm</button></div>
      ${W.shifts?.length ? weekStrip(W.shifts, W.pend || new Map(), today) : `<p class="hn-none">${W.shifts ? "Chưa có lịch ca." : "Đang tải lịch ca…"}</p>`}
      <div class="hn-foot"><button type="button" class="hn-link" data-fix>Ca chưa đúng hoặc vừa đổi ca? Tự sửa lại</button></div></section>`);
  if (!D.ready) { fill(box, "num", '<section class="hn-card"><p class="hn-none">Đang tải số của bạn…</p></section>'); return ["dc", "store", "navs"].forEach((k) => fill(box, k, "")); }
  const g = myGroups(), rk = rankInfo(), miss = d.err && !D.bi && !D.card;
  fill(box, "num", miss ? `<section class="hn-card"><p class="hn-none">Chưa tải được số của bạn. ${esc(errMsg(d.err))} <button type="button" class="hn-link" data-wk="nums">Tải lại</button></p></section>` : nv ? myNumber(myDay(D.card, D.dc), off) : "");
  fill(box, "dc", nv ? commitHtml(D.dc) : "");
  fill(box, "store", storeBlock());
  const navs = `${nv && g.total ? navRow("td", "Thi đua của tôi", `${g.ok}/${g.total} môn dự kiến từ 100%`, `${g.giu.length + g.keo.length + g.xa.length} môn cần đẩy`) : ""}${rk ? navRow("rk", "Xếp hạng", `Doanh thu ${rk.rev || "chưa có"}, thi đua ${rk.con || "chưa có"}`, rk.rev || rk.con) : ""}`;
  fill(box, "navs", navs ? `<section class="hn-card hn-navs">${navs}</section>` : "");
}
// Các thẻ nạp riêng: lúc mở trang, lúc mở lại tool, sau khi nộp việc; để mở lâu thì 5 phút 1 lần
function homeMounts() {
  commitCard($("#empCommit"));
  if (myChs().length === 1) import("../star-card.js").then((m) => m.mountStar($("#empStar"))).catch((e) => console.warn("Thẻ sao:", e));   // D159
  import("../dayshot.js").then((m) => m.mountDayShot($("#empShot"))).catch((e) => console.warn("Ảnh tổng kết:", e));   // D122: nạp riêng, lỗi chỉ ẩn thẻ
  if (myChs().length === 1) import("../greview.js").then((m) => m.mountMine($("#empGreview"))).catch((e) => console.warn("Đánh giá Google:", e));   // D137
  drawPush();
}

// ---------- 2. Sức khỏe: doanh thu, thi đua, xếp hạng; số của mình trước, siêu thị sau ----------
function myContest() {
  const g = myGroups(); if (!g.total) return `<section class="hn-card"><p class="hn-none">Chưa có số thi đua của bạn tháng này.</p></section>`;
  const has = new Map(myItems().map((x) => [x.name, x]));
  const need = (x) => { const it = has.get(x.name), p = it.pct, ok = p >= 100;
    return { sub: it.target === null ? `Đang ${pct(p)}` : `Đã ${two(it.actual)} / ${two(it.target)}`, act: ok ? ["Đủ", "cả tháng"] : it.target === null ? [pct(100 - p), "còn thiếu"] : [two(Math.max(0.01, (it.target - it.actual) / Math.max(1, D.m.left))), "cần mỗi ngày"] }; };
  return `<section class="hn-card"><div class="hl-top"><div class="hn-t"><h3>Môn của bạn</h3><span>Số BI tới hết ${dm(g.through)}</span></div><div class="hn-n hl-n"><b>${g.ok}/${g.total}</b><small>môn từ 100%</small></div></div>${monBars(g.all, need)}</section>`;
}
const myPerson = () => (D.people || []).find((x) => x.id === String(S.me.staff_id)) || null;
function healthHtml() {
  const nv = myChs().length === 1, chs = ["TGD", "AAR"].sort((a, b) => Number(myChs().includes(b)) - Number(myChs().includes(a))), can = !isHidden("store");
  const rev = `${nv ? myNumber(myDay(D.card, D.dc)) : ""}${D.card ? `<button type="button" class="hn-approve" data-insight="${esc(S.me.staff_id)}"><span>Xem đầy đủ số của bạn</span><i aria-hidden="true">›</i></button>` : ""}
    ${can ? `<div class="hs-two">${chs.map((c) => storeHero(c, D.bi || {}, revGoal())).join("")}</div>` : ""}`;
  const con = `${nv ? myContest() : ""}${can ? `<div class="hn-2">${chs.map((c) => conStore(c, D.bi || {}, `Siêu thị ${CHN[c]}`)).join("")}</div>` : ""}${isHidden("score") ? "" : '<div class="hl-links"><button type="button" class="hn-link" data-go="score">Điểm thưởng tháng</button></div>'}`;
  const rk = isHidden("score") ? '<section class="hn-card"><p class="hn-none">Bảng xếp hạng đang tạm ẩn.</p></section>' : rankHtml(D.people, String(S.me.staff_id));
  return `<div class="hn hl"><div class="hl-body">${shell({ wk: weekHtml(D.bi, { me: nv ? myPerson() : null, rows: D.dc, store: can }), rev, con, rk })}</div></div>`;
}

export const home = { render: (view, _p, ctx = {}) => { const off = page(view, ctx, { draw: drawHome, title: "Việc hôm nay", work: true, mounts: homeMounts }); import("../guide-track.js").then((m) => { const el = document.createElement("div"); view.querySelector(".emp")?.after(el); m.todayBanner(el, ctx.go); }).catch(() => {}); return off; } };
export const health = (sec) => ({ render: (view, _p, ctx = {}) => {
  let nav = null, feedD = null, html = "";
  const draw = (box, f = {}) => {
    feedD = f.d || feedD;
    if (!D.ready) { html = ""; box.innerHTML = '<div class="empty">Đang tải…</div>'; return; }
    if (feedD?.err && !D.bi && !D.people.length && !D.card) { html = ""; box.innerHTML = `<div class="banner bad"><div>${esc(errMsg(feedD.err))}</div></div><button type="button" class="btn block" data-wk="nums">Tải lại</button>`; return; }
    const op = new Map([...box.querySelectorAll("details[data-k]")].map((d) => [d.dataset.k, d.open])), t = healthHtml(); if (t === html && box.querySelector(".hl")) return; html = t;   // số không đổi thì không vẽ lại
    box.innerHTML = t; box.querySelectorAll("details[data-k]").forEach((d) => { if (op.has(d.dataset.k)) d.open = op.get(d.dataset.k); }); nav?.painted();
  };
  const repaint = () => { const b = view.querySelector(".emp"); if (b) { html = ""; draw(b); } };
  nav = bindNav(view, repaint, sec);
  const unWeek = bindWeek(view, { bi: () => D.bi, paint: repaint, mgr: false, me: myPerson });
  const off = page(view, ctx, { draw, title: "Sức khỏe" }); return () => { off?.(); unWeek(); nav.stop(); };
} });

// ---------- ➕ Làm nhanh ----------
async function pickJob(go) {
  const { data, error } = await sb.from("jobs").select("*").eq("staff_id", S.me.staff_id).eq("status", "todo").eq("excused", false).lte("due_at", new Date(Date.now() + 36 * 3600e3).toISOString()).order("due_at").limit(30);
  if (error) return toast(errMsg(error), 5000);   // D149: rớt mạng thì nói rõ, đừng báo "không có việc"
  const now = new Date().toISOString(), all = (data || []).filter((j) => (!j.start_at || j.start_at <= now) && !(j.lock_at && j.lock_at < now));
  const { cards, rest: openJ } = splitCombo(all);   // D122: thẻ gộp hiện 1 thẻ
  const opts = [...cards, ...openJ];
  if (!opts.length) {   // D136: còn việc nhưng chưa tới giờ mở thì nói rõ, đừng báo "không có việc"
    const w = splitCombo((data || []).filter((j) => j.start_at > now)), l = [...w.cards, ...w.rest].filter((j) => j.start_at).sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at))[0];
    return toast(l ? `Chưa tới giờ nộp. Việc gần nhất: ${l.title}, mở lúc ${whenTxt(l.start_at)}` : "Không có việc nào đang chờ nộp ✅", 4500);
  }
  let pick = opts[0];
  if (opts.length > 1) { await loadTypes().catch(() => {}); const id = await modal(`<h3>📷 Chọn việc để nộp</h3><div class="jb-list">${opts.map((j) => (j._card ? comboCard(j, { today: vnToday() }).replace(`data-combo="${esc(j.key)}"`, `data-v="${esc(j.id)}"`) : jobCard(j, { today: vnToday() }).replace(`data-job="${j.id}"`, `data-v="${j.id}"`))).join("")}</div>`); pick = opts.find((j) => String(j.id) === String(id)); }
  if (pick && (await (pick._card ? openCombo(pick) : openSubmit(pick)))) { forget(); go(location.hash.slice(1).split("?")[0] || "today"); }
}
export async function quick(go) {
  const list = [["job", "📷", "Nộp ảnh công việc"], ["report", "📝", "Báo cáo cuối ca · bán thêm"], ["cv:busy", "🗓️", "Đăng ký bận / OFF"], ["fix", "✏️", "Sửa ca / đổi ca"], ["team", "👥", "Ca cả nhóm"]]
    .filter(([k]) => k === "job" || k === "team" || k === "fix" || appOk(k));
  const v = await modal(`<h3>⚡ Làm nhanh</h3><div class="e-quick">${list.map(([k, i, l]) => `<button type="button" data-v="${k}"><span>${i}</span>${l}</button>`).join("")}</div>
    <h3 class="e-h">▦ Mục khác</h3><div class="sheet">${APPS.filter(([k]) => appOk(k) && !list.some(([x]) => x === k)).map(([k, i, l]) => `<button type="button" data-v="${k}"><span>${i}</span>${esc(l)}</button>`).join("")}</div>`);
  if (!v) return;
  if (v === "team") return openTeamShift();
  if (v === "fix") return openShiftFix(S.me.staff_id, () => { forget(); go(location.hash.slice(1).split("?")[0] || "today"); });
  if (v === "theme") return openThemes();
  if (v === "job") return pickJob(go);
  if (v.startsWith("cv:")) return openCv(go, v.slice(3));
  go(v);
}
