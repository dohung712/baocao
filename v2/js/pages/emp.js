// D126 (19/12/2026, chủ quản chốt) Giao diện NHÂN VIÊN. Trang đầu: việc hôm nay (D136: lên đầu, luôn mở; trước nằm trong mục gập nên NV báo không thấy việc) → số của tôi → cam kết → số siêu thị + môn cần đẩy → lịch ca, mục khác.
//   today = Hôm nay · health = Sức khỏe (D128: doanh thu, thi đua, xếp hạng chung 1 trang, số của mình trước) · quick = nút ➕ giữa thanh dưới.
//   Quản lý vẫn dùng pages/today.js như cũ.
import { $, esc, fmt, toast, modal, vnToday, addDays, dm, dow, dmy } from "../ui.js";
import { sb, S, rpc, onChange, isHidden, setting, staffById, errMsg } from "../store.js";
import { loadTypes, jobCard, openSubmit, stateOf, vnAt, whenTxt, openCv } from "../jobs-common.js";
import { slotText } from "../lib-shift.js";
import { pushState, enablePush, disablePush, isIOS } from "../push.js";
import { loadBi } from "../bi.js";
import { keepTodo } from "../simplify.js";
import { openTeamShift } from "../team-shift.js";
import { openShiftFix, pendingFix, weekStrip } from "../shift-fix.js";   // D76
import { openStaffInsight } from "../staff-insight.js";
import { openThemes } from "../theme.js";
import { commitCard } from "../commit-card.js";
import { revGoal } from "../goal.js";
import { groupMon } from "../lib-mon.js";
import { tr } from "../bi-brief.js";
import { CHN, pct, storeCard, monRow, monOf, lateNote } from "../hn.js";
import { loadMyDays, myDay, myNumber, commitHtml, commitClick } from "../day-commit.js";   // D126
import { toolOn } from "../tools.js";
import { monBars } from "../mon-bars.js";   // D130
import { cardItems, rank } from "../lib-health.js";   // D128
import { sameProg } from "../prog-match.js";
import { loadPeople, conStore, rankHtml, storeHero, shell, bindNav } from "./health.js";
import { loadWeek, weekHtml, bindWeek } from "../week.js";   // D132
import { splitCombo, comboCard, openCombo } from "../combo.js";   // D122 thẻ gộp
import { enCard, enLeft, isLearner, setEnDue } from "../en-card.js";   // D139 Tiếng Anh Topzone

const APPS = [
  ["inpopup", "🏷️", "In Pop Up"],   // D118 trang riêng inpopup.html (go() trong app.js mở)
  ["cv:busy", "🗓️", "Lịch bận / OFF"], ["cv:clean", "🧹", "Vệ sinh"], ["cv:tiktok", "🎬", "TikTok"], ["cv:flyer", "📄", "Tờ rơi"], ["cv:mtk", "📣", "Truyền thông"],
  ["cv:rs", "🏍️", "Roadshow"], ["cv:vio", "📋", "Biên bản"], ["cv:fund", "💵", "Quỹ"], ["report", "📝", "Báo cáo ngày"],
  ["theme", "🎨", "Giao diện"], ["store", "🏢", "Siêu thị"], ["history", "🕒", "Đã nộp"], ["assistant", "💬", "Hỏi đáp"], ["ai", "🤖", "Trợ lý AI"], ["top1", "🏆", "Trợ lý top 1"], ["english", "🗣️", "Tiếng Anh"], ["guide", "📖", "Hướng dẫn"], ["rules", "📜", "Rule"],
];
const appOk = (k) => k === "english" ? isLearner() : toolOn(k.replace("cv:", "")) && (   // D126: công cụ QL đang cất thì NV cũng không thấy
  k.startsWith("cv:") ? !isHidden("cv") && !isHidden("cv." + k.slice(3)) : !isHidden(k));
const appsHtml = () => `<div class="td-apps">${APPS.filter(([k]) => appOk(k)).map(([k, i, l]) => `<button type="button" class="td-app" data-go="${k}"><span>${i}</span>${esc(l)}</button>`).join("")}</div>`;
const upd = (iso) => { if (!iso) return ""; const d = new Date(Date.parse(iso) + 7 * 3600e3).toISOString(); return `${d.slice(11, 16)} ${d.slice(8, 10)}/${d.slice(5, 7)}`; };
const monthFrom = () => vnToday().slice(0, 8) + "01";

// Tiến độ chuẩn của tháng + số ngày còn bán (theo số ngày làm việc được giao, không có thì theo lịch; tính cả hôm nay)
function month(workDays) {
  const t = vnToday(), day = Number(t.slice(8)), dim = new Date(Date.UTC(Number(t.slice(0, 4)), Number(t.slice(5, 7)), 0)).getUTCDate(), cal = dim - day + 1;
  return { day, dim, pace: Math.round((day * 100) / dim), left: Math.max(1, workDays ? Math.round((Number(workDays) * cal) / dim) : cal), byShift: !!workDays };
}

// ---------- dữ liệu dùng chung (giữ lại để mở trang là thấy ngay, tải mới phía sau) ----------
let D = null, DFOR = "", loading = null;
function load() {
  if (loading) return loading;
  const me = S.me?.staff_id, today = vnToday();
  loading = (async () => {
    await loadTypes();
    const showStore = !isHidden("store"), showScore = !isHidden("score");
    const [jr, sr, td, fl, bi, full, people, mt, card, pend, dc, , en] = await Promise.all([
      sb.from("jobs").select("*").eq("staff_id", me).gte("due_at", new Date(Date.now() - 3 * 864e5).toISOString()).lte("due_at", new Date(Date.now() + 8 * 864e5).toISOString()).order("due_at"),
      sb.from("shifts").select("d,slots,hours,ranges,fixed_at").eq("staff_id", me).gte("d", today).lte("d", addDays(today, 6)).order("d"),
      rpc("todo_list", { p_staff: me, p_date: today }).catch(() => []),
      rpc("flyer_todo", { p_staff: me, p_date: today }).catch(() => []),
      showStore ? loadBi(null, 35).catch(() => null) : null,
      showScore ? rpc("score_board", { p_from: monthFrom(), p_to: today, p_full: true }).catch(() => []) : [],   // target CẢ THÁNG của mình
      showScore ? loadPeople().catch(() => []) : [],   // D128 số từng bạn để xếp hạng
      sb.from("monthly_targets").select("work_days,month").eq("staff_id", me).order("month", { ascending: false }).limit(3),
      showStore ? sb.from("bi_files").select("data,data_through,processed_at").eq("kind", "staff_card").eq("status", "ok").eq("staff_id", me).eq("month", today.slice(0, 7)).order("data_through", { ascending: false }).limit(1) : { data: [] },
      pendingFix(me),
      showStore ? loadMyDays(me).catch(() => []) : [],   // D126
      loadWeek(false).catch(() => null),   // D132
      isLearner() ? rpc("en_state").catch(() => null) : null,   // D139
    ]);
    if (jr.error) throw jr.error;
    const mine = (Array.isArray(full) ? full : []).find((r) => r.staff_id === me) || null;
    const wd = (mt?.data || []).find((r) => String(r.month).slice(0, 7) === today.slice(0, 7))?.work_days;
    D = { jobs: jr.data || [], shifts: sr.data || [], legacy: keepTodo((Array.isArray(td) ? td : []).filter((x) => !["cv:rs", "cv:flyer"].includes(x.go))), flyer: fl, en,
      bi, dc, pend, mine, people, m: month(wd), card: card?.data?.[0] || null };
    DFOR = me + today; setEnDue(en);
  })().finally(() => { loading = null; });
  return loading;
}

// ---------- khung trang ----------
function page(view, ctx, draw, title) {
  const go = ctx.go || ((id) => { location.hash = id; });
  if (!S.me?.staff_id) { view.innerHTML = `<div class="page-h"><h1>${title}</h1></div><div class="banner info"><div>Tài khoản chưa gắn mã nhân viên.</div></div>`; return null; }
  if (DFOR !== S.me.staff_id + vnToday()) D = null;
  view.innerHTML = `<div class="page-h td-head e-ph"><div><h1>${title}</h1><p>${dow(vnToday())} ${dmy(vnToday())}</p></div></div><div class="emp"><div class="empty">Đang tải…</div></div>`;
  const box = view.querySelector(".emp"), alive = () => box.isConnected;
  const paint = () => { if (!alive() || !D) return; const key = (d, i) => d.dataset.k || i, op = new Map([...box.querySelectorAll("details")].map((d, i) => [key(d, i), d.open])); draw(box); box.querySelectorAll("details").forEach((d, i) => { if (op.has(key(d, i))) d.open = op.get(key(d, i)); }); };   // vẽ lại mỗi phút: giữ mục đang mở
  const refresh = () => load().then(paint).catch((e) => { if (alive() && !D) box.innerHTML = `<div class="banner bad"><div>${esc(errMsg(e))}</div></div>`; else if (alive()) toast(errMsg(e), 4000); });
  paint(); refresh();
  view.onclick = (e) => onClick(e, go, paint, refresh);
  const off = onChange((w) => { if (["jobs", "cv", "contest", "score", "results"].includes(w) && alive()) refresh(); });
  const timer = setInterval(paint, 60000);
  return () => { off(); clearInterval(timer); };
}
// Bấm + / − chỉ vẽ lại khối cam kết, giữ chỗ đang bấm (không tải lại cả trang)
function redrawDc() {
  const a = document.activeElement?.closest?.("[data-dc]"), box = $(".hn .dc"); if (!box) return;
  const sel = a ? `[data-dc="${CSS.escape(a.dataset.dc)}"]${a.dataset.k === undefined ? "" : `[data-k="${CSS.escape(a.dataset.k)}"]`}` : "";
  box.outerHTML = commitHtml(D.dc); if (sel) $(".hn .dc")?.querySelector(sel)?.focus();
}
async function onClick(e, go, paint, refresh) {
  const dc = e.target.closest("[data-dc]"); if (dc) return commitClick(dc, D?.dc, redrawDc, refresh);   // D126
  const cb = e.target.closest("[data-combo]");
  if (cb) { const c = splitCombo(D?.jobs || []).cards.find((x) => x.key === cb.dataset.combo); if (c && (await openCombo(c))) refresh(); return; }
  const j = e.target.closest("[data-job]");
  if (j) { const job = D?.jobs.find((x) => String(x.id) === j.dataset.job); if (job && (await openSubmit(job))) refresh(); return; }
  if (e.target.closest("[data-team]")) return openTeamShift();
  if (e.target.closest("[data-fix]")) return openShiftFix(S.me.staff_id, refresh);
  const ins = e.target.closest("[data-insight]"); if (ins) return openStaffInsight(ins.dataset.insight);
  const g = e.target.closest("[data-go]");
  if (g) { const k = g.dataset.go; if (!k) return; if (k === "theme") return openThemes(); if (k === "cum") return (await import("../cumulative.js")).openCum(S.me.staff_id); if (k.startsWith("cv:")) return openCv(go, k.slice(3)); return go(k); }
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
    return `<section class="hn-card"><div class="hn-h"><h2>Môn ${CHN[c]} cần đẩy</h2><span${m.through < yesterday ? ' class="warn"' : ""}>${lateNote(m.through, yesterday)}</span></div>
      ${m.giu.length ? `<h4>Giữ trên 100%</h4>${m.giu.slice(0, 2).map(monRow).join("")}` : ""}${m.keo.length ? `<h4>Kéo lên 100%</h4>${m.keo.slice(0, 3).map(monRow).join("")}` : ""}
      <div class="hn-foot"><button type="button" class="hn-link" data-go="td">Xem tất cả môn</button></div></section>`; };
  return `<div class="hn-goals${chs.length < 2 ? " one" : ""}">${chs.map((c) => storeCard(c, D.bi, goal)).join("")}</div>${chs.map(mon).join("")}`;
}
function drawHome(box) {
  const today = vnToday(), now = Date.now(), staff = staffById(S.me.staff_id), slots = setting("SHIFT_SLOTS", []), sh = D.shifts.find((x) => x.d === today);
  const sp = splitCombo(D.jobs);   // D122: dòng của thẻ gộp → 1 thẻ / loại / ngày
  const jobs = [...sp.rest, ...sp.cards].map((j) => ({ ...j, _st: stateOf(j, now), _d: vnAt(j.due_at).date }));
  const byDue = (a, b) => Date.parse(a.due_at) - Date.parse(b.due_at);
  const over = jobs.filter((j) => j._st === "over").sort(byDue);
  const open = jobs.filter((j) => j._d === today && j.status === "todo" && j._st !== "over").sort(byDue);
  const next = jobs.filter((j) => j._d > today && j.status === "todo").sort(byDue);
  const done = jobs.filter((j) => j.status !== "todo" && j._d >= addDays(today, -1) && j._d <= today).sort((a, b) => Date.parse(b.done_at || b.due_at) - Date.parse(a.done_at || a.due_at));
  const n = over.length + open.length + D.legacy.length + sp.notes.length + enLeft(D.en);
  const card = (j) => (j._card ? comboCard(j, { today }) : jobCard(j, { today }));
  const leg = (x) => `<button type="button" class="jb-card leg lv-${esc(x.lv || "info")}" data-go="${esc(x.go || "")}"><span class="jb-ic">${esc(x.icon || "📌")}</span><span class="jb-main"><b>${esc(x.t)}</b>${x.d ? `<span class="jb-meta">${esc(x.d)}</span>` : ""}</span><span class="pill ${x.lv === "bad" ? "bad" : x.lv === "warn" ? "warn" : "info"}">Mở ›</span></button>`;
  // giờ tan ca hôm nay → 2 giờ cuối hiện nút báo cáo
  const ends = sh?.ranges?.length ? sh.ranges.map((r) => r[1]) : (sh?.slots || []).map((i) => String(slots[i - 1] || "").split("-")[1]).filter(Boolean);
  const end = ends.sort().pop(), endAt = end ? Date.parse(`${today}T${end.padStart(5, "0")}:00+07:00`) : null;
  const closing = endAt && now >= endAt - 2 * 3600e3 && !isHidden("report"), work = !!(sh?.slots?.length || sh?.ranges?.length), off = !!sh && !work;
  const g = myGroups(), rk = rankInfo(), nv = myChs().length === 1, ten = String(staff?.name || "").trim().split(/\s+/).pop();
  const x = nv ? myDay(D.card, D.dc) : null;

  box.innerHTML = `<div class="hn">
    <header class="hn-top"><div><h1>Chào ${esc(ten || "bạn")}</h1><p>${dow(today) === "CN" ? "Chủ nhật" : "Thứ " + dow(today).slice(1)}, ${dm(today)}. ${sh ? (work ? esc(slotText(sh.slots, slots, sh.ranges)).replace(/^PG · /, "Ca ") : "Hôm nay bạn nghỉ") : "Chưa có lịch ca"}</p></div></header>
    <section class="hn-card ev" data-k="viec"><div class="hn-h"><h2>Việc hôm nay</h2><span>${n ? `${n} việc cần làm` : ""}</span></div>
      ${over.length ? `<h4 class="ev-bad">Đang trễ ${over.length} việc, làm ngay</h4><div class="jb-list">${over.map(card).join("")}</div>` : ""}
      ${over.length && n > over.length ? "<h4>Trong hôm nay</h4>" : ""}<div class="jb-list">${enCard(D.en)}${open.map(card).join("")}${sp.notes.map((j) => `<button type="button" class="btn block e-nhac" data-job="${j.id}">${esc(j.title.startsWith("🧹") ? j.title : "Nhớ: " + j.title)} ›</button>`).join("")}${D.legacy.map(leg).join("")}</div>
      ${n ? "" : `<p class="hn-none">${done.some((j) => j._d === today) ? "Bạn đã xong hết việc hôm nay." : "Hôm nay bạn chưa có việc nào."}</p>`}
      ${next.length || done.length ? `<details class="e-more" data-k="jobs2"><summary>Sắp tới ${next.length}, đã xong ${done.length}</summary><div class="jb-list">${next.map(card).join("")}${done.map(card).join("")}</div></details>` : ""}</section>
    ${nv ? myNumber(x, off) : ""}
    ${nv ? commitHtml(D.dc) : ""}
    <section class="hn-card gr" id="empGreview" hidden></section>
    <div id="empPush"></div>
    ${storeBlock()}
    ${closing ? `<button type="button" class="btn primary block hn-cta" data-go="report">Sắp tan ca ${esc(end)}: làm báo cáo cuối ca</button>` : ""}
    <div id="empCommit"></div>
    <section class="hn-card hn-navs">${nv && g.total ? navRow("td", "Thi đua của tôi", `${g.ok}/${g.total} môn dự kiến từ 100%`, `${g.giu.length + g.keo.length + g.xa.length} môn cần đẩy`) : ""}${rk ? navRow("rk", "Xếp hạng", `Doanh thu ${rk.rev || "chưa có"}, thi đua ${rk.con || "chưa có"}`, rk.rev || rk.con) : ""}</section>
    <section class="hn-card"><div class="hn-h"><h2>Lịch ca 7 ngày</h2><button class="hn-link" type="button" data-team>Ca cả nhóm</button></div>
      ${D.shifts.length ? weekStrip(D.shifts, D.pend, today) : `<p class="hn-none">Chưa có lịch ca.</p>`}
      <div class="hn-foot"><button type="button" class="hn-link" data-fix>Ca chưa đúng hoặc vừa đổi ca? Tự sửa lại</button></div></section>
    <section id="empShot" hidden></section>
    <details class="hn-card hn-jobs" data-k="apps"><summary><span class="hn-t"><b>Mục khác</b><small>In Pop Up, lịch bận, vệ sinh, báo cáo, hướng dẫn</small></span><i aria-hidden="true">›</i></summary>${appsHtml()}</details></div>`;
  const navs = box.querySelector(".hn-navs"); if (!navs.children.length) navs.remove();
  commitCard($("#empCommit"));
  import("../dayshot.js").then((m) => m.mountDayShot($("#empShot"))).catch((e) => console.warn("Ảnh tổng kết:", e));   // D122: nạp riêng, lỗi chỉ ẩn thẻ
  if (nv) import("../greview.js").then((m) => m.mountMine($("#empGreview"))).catch((e) => console.warn("Đánh giá Google:", e));   // D137
  drawPush();
  markSeen();   // D136: việc nằm ngay đầu trang, mở trang là đã xem
}
function markSeen() {
  const unseen = D.jobs.filter((j) => j.status === "todo" && !j.seen_at).map((j) => j.id);
  if (!unseen.length || S.me.viewAs || document.visibilityState !== "visible") return;
  D.jobs.forEach((j) => { j.seen_at ||= new Date().toISOString(); }); rpc("job_seen", { p_ids: unseen }).catch(() => {});
}

// ---------- 2. Sức khỏe: doanh thu, thi đua, xếp hạng; số của mình trước, siêu thị sau ----------
function myContest() {
  const g = myGroups(); if (!g.total) return `<section class="hn-card"><p class="hn-none">Chưa có số thi đua của bạn tháng này.</p></section>`;
  const has = new Map(myItems().map((x) => [x.name, x]));
  const need = (x) => { const it = has.get(x.name), p = it.pct, ok = p >= 100;
    return { sub: it.target === null ? `Đang ${pct(p)}` : `Đã ${two(it.actual)} / ${two(it.target)}`, act: ok ? ["Đủ", "cả tháng"] : it.target === null ? [pct(100 - p), "còn thiếu"] : [two(Math.max(0.01, (it.target - it.actual) / Math.max(1, D.m.left))), "cần mỗi ngày"] }; };
  return `<section class="hn-card"><div class="hl-top"><div class="hn-t"><h3>Môn của bạn</h3><span>Số BI tới hết ${dm(g.through)}</span></div><div class="hn-n hl-n"><b>${g.ok}/${g.total}</b><small>môn từ 100%</small></div></div>${monBars(g.all, need)}</section>`;
}
const myPerson = () => (D?.people || []).find((x) => x.id === String(S.me.staff_id)) || null;
function drawHealth(box) {
  const nv = myChs().length === 1, chs = ["TGD", "AAR"].sort((a, b) => Number(myChs().includes(b)) - Number(myChs().includes(a))), can = !isHidden("store");
  const rev = `${nv ? myNumber(myDay(D.card, D.dc)) : ""}${D.card ? `<button type="button" class="hn-approve" data-insight="${esc(S.me.staff_id)}"><span>Xem đầy đủ số của bạn</span><i aria-hidden="true">›</i></button>` : ""}
    ${can ? `<div class="hs-two">${chs.map((c) => storeHero(c, D.bi || {}, revGoal())).join("")}</div>` : ""}`;
  const con = `${nv ? myContest() : ""}${can ? `<div class="hn-2">${chs.map((c) => conStore(c, D.bi || {}, `Siêu thị ${CHN[c]}`)).join("")}</div>` : ""}${isHidden("score") ? "" : '<div class="hl-links"><button type="button" class="hn-link" data-go="score">Điểm thưởng tháng</button></div>'}`;
  const rk = isHidden("score") ? '<section class="hn-card"><p class="hn-none">Bảng xếp hạng đang tạm ẩn.</p></section>' : rankHtml(D.people, String(S.me.staff_id));
  box.innerHTML = `<div class="hn hl"><div class="hl-body">${shell({ wk: weekHtml(D.bi, { me: nv ? myPerson() : null, rows: D.dc, store: can }), rev, con, rk })}</div></div>`;
}

export const home = { render: (view, _p, ctx = {}) => { const off = page(view, ctx, drawHome, "Hôm nay"); import("../guide-track.js").then((m) => { const el = document.createElement("div"); view.querySelector(".emp")?.after(el); m.todayBanner(el, ctx.go); }).catch(() => {}); return off; } };
export const health = (sec) => ({ render: (view, _p, ctx = {}) => {
  let nav = null; const draw = (box) => { drawHealth(box); nav?.painted(); };
  nav = bindNav(view, () => { const b = view.querySelector(".emp"); if (b && D) { const op = new Map([...b.querySelectorAll("details[data-k]")].map((d) => [d.dataset.k, d.open])); draw(b); b.querySelectorAll("details[data-k]").forEach((d) => { if (op.has(d.dataset.k)) d.open = op.get(d.dataset.k); }); } }, sec);
  const repaint = () => { const b = view.querySelector(".emp"); if (b && D) draw(b); }, unWeek = bindWeek(view, { bi: () => D?.bi, paint: repaint, mgr: false, me: myPerson });
  const off = page(view, ctx, draw, "Sức khỏe"); return () => { off?.(); unWeek(); nav.stop(); };
} });

// ---------- ➕ Làm nhanh ----------
export async function quick(go) {
  const list = [["job", "📷", "Nộp ảnh công việc"], ["report", "📝", "Báo cáo cuối ca · bán thêm"], ["cv:busy", "🗓️", "Đăng ký bận / OFF"], ["fix", "✏️", "Sửa ca / đổi ca"], ["team", "👥", "Ca cả nhóm"]]
    .filter(([k]) => k === "job" || k === "team" || k === "fix" || appOk(k));
  const v = await modal(`<h3>⚡ Làm nhanh</h3><div class="e-quick">${list.map(([k, i, l]) => `<button type="button" data-v="${k}"><span>${i}</span>${l}</button>`).join("")}</div>
    <h3 class="e-h">▦ Mục khác</h3><div class="sheet">${APPS.filter(([k]) => appOk(k) && !list.some(([x]) => x === k)).map(([k, i, l]) => `<button type="button" data-v="${k}"><span>${i}</span>${esc(l)}</button>`).join("")}</div>`);
  if (!v) return;
  if (v === "team") return openTeamShift();
  if (v === "fix") return openShiftFix(S.me.staff_id, () => { D = null; go(location.hash.slice(1).split("?")[0] || "today"); });
  if (v === "theme") return openThemes();
  if (v === "job") {
    const { data } = await sb.from("jobs").select("*").eq("staff_id", S.me.staff_id).eq("status", "todo").eq("excused", false).lte("due_at", new Date(Date.now() + 36 * 3600e3).toISOString()).order("due_at").limit(30);
    const now = new Date().toISOString(), all = (data || []).filter((j) => (!j.start_at || j.start_at <= now) && !(j.lock_at && j.lock_at < now));
    const { cards, rest: openJ } = splitCombo(all);   // D122: thẻ gộp hiện 1 thẻ
    const opts = [...cards, ...openJ];
    if (!opts.length) {   // D136: còn việc nhưng chưa tới giờ mở thì nói rõ, đừng báo "không có việc"
      const w = splitCombo((data || []).filter((j) => j.start_at > now)), l = [...w.cards, ...w.rest].filter((j) => j.start_at).sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at))[0];
      return toast(l ? `Chưa tới giờ nộp. Việc gần nhất: ${l.title}, mở lúc ${whenTxt(l.start_at)}` : "Không có việc nào đang chờ nộp ✅", 4500);
    }
    let pick = opts[0];
    if (opts.length > 1) { await loadTypes(); const id = await modal(`<h3>📷 Chọn việc để nộp</h3><div class="jb-list">${opts.map((j) => (j._card ? comboCard(j, { today: vnToday() }).replace(`data-combo="${esc(j.key)}"`, `data-v="${esc(j.id)}"`) : jobCard(j, { today: vnToday() }).replace(`data-job="${j.id}"`, `data-v="${j.id}"`))).join("")}</div>`); pick = opts.find((j) => String(j.id) === String(id)); }
    if (pick && (await (pick._card ? openCombo(pick) : openSubmit(pick)))) { D = null; go(location.hash.slice(1).split("?")[0] || "today"); }
    return;
  }
  if (v.startsWith("cv:")) return openCv(go, v.slice(3));
  go(v);
}
