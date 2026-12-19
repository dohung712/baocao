// D126 (19/12/2026, chủ quản chốt) Giao diện NHÂN VIÊN. Trang đầu: số của tôi → cam kết → số siêu thị + môn cần đẩy → việc trong ca (gập) → lịch ca, mục khác.
//   today = Hôm nay · dt = 💰 Doanh thu (Của tôi | Siêu thị) · td = 🏁 Thi đua (Của tôi | Siêu thị) · quick = nút ➕ giữa thanh dưới.
//   Quản lý vẫn dùng pages/today.js như cũ.
import { $, esc, fmt, toast, modal, vnToday, addDays, dm, dow, dmy } from "../ui.js";
import { sb, S, rpc, rankFilter, onChange, isHidden, setting, staffById, errMsg } from "../store.js";
import { loadTypes, jobCard, openSubmit, stateOf, vnAt, openCv } from "../jobs-common.js";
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
import { splitCombo, comboCard, openCombo } from "../combo.js";   // D122 thẻ gộp

const APPS = [
  ["cv:busy", "🗓️", "Lịch bận / OFF"], ["cv:clean", "🧹", "Vệ sinh"], ["cv:tiktok", "🎬", "TikTok"], ["cv:flyer", "📄", "Tờ rơi"], ["cv:mtk", "📣", "Truyền thông"],
  ["cv:rs", "🏍️", "Roadshow"], ["cv:vio", "📋", "Biên bản"], ["cv:fund", "💵", "Quỹ"], ["report", "📝", "Báo cáo ngày"],
  ["theme", "🎨", "Giao diện"], ["store", "🏢", "Siêu thị"], ["history", "🕒", "Đã nộp"], ["assistant", "💬", "Hỏi đáp"], ["ai", "🤖", "Trợ lý AI"], ["top1", "🏆", "Trợ lý top 1"], ["guide", "📖", "Hướng dẫn"], ["rules", "📜", "Rule"],
];
const appOk = (k) => toolOn(k.replace("cv:", "")) && (   // D126: công cụ QL đang cất thì NV cũng không thấy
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
    const [jr, sr, td, fl, bi, full, board, mt, card, pend, dc] = await Promise.all([
      sb.from("jobs").select("*").eq("staff_id", me).gte("due_at", new Date(Date.now() - 3 * 864e5).toISOString()).lte("due_at", new Date(Date.now() + 8 * 864e5).toISOString()).order("due_at"),
      sb.from("shifts").select("d,slots,hours,ranges,fixed_at").eq("staff_id", me).gte("d", today).lte("d", addDays(today, 6)).order("d"),
      rpc("todo_list", { p_staff: me, p_date: today }).catch(() => []),
      rpc("flyer_todo", { p_staff: me, p_date: today }).catch(() => []),
      showStore ? loadBi(null, 35).catch(() => null) : null,
      showScore ? rpc("score_board", { p_from: monthFrom(), p_to: today, p_full: true }).catch(() => []) : [],   // target CẢ THÁNG của mình
      showScore ? rpc("score_board", { p_from: monthFrom(), p_to: today, p_full: false }).then(rankFilter).catch(() => []) : [],   // hạng (so tiến độ)
      sb.from("monthly_targets").select("work_days,month").eq("staff_id", me).order("month", { ascending: false }).limit(3),
      showStore ? sb.from("bi_files").select("data,data_through,processed_at").eq("kind", "staff_card").eq("status", "ok").eq("staff_id", me).eq("month", today.slice(0, 7)).order("data_through", { ascending: false }).limit(1) : { data: [] },
      pendingFix(me),
      showStore ? loadMyDays(me).catch(() => []) : [],   // D126
    ]);
    if (jr.error) throw jr.error;
    const mine = (Array.isArray(full) ? full : []).find((r) => r.staff_id === me) || null;
    const wd = (mt?.data || []).find((r) => String(r.month).slice(0, 7) === today.slice(0, 7))?.work_days;
    D = { jobs: jr.data || [], shifts: sr.data || [], legacy: keepTodo((Array.isArray(td) ? td : []).filter((x) => !["cv:rs", "cv:flyer"].includes(x.go))), flyer: fl,
      bi, dc, pend, mine, board: Array.isArray(board) ? board : [], m: month(wd), card: card?.data?.[0] || null };
    DFOR = me + today;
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
  const paint = () => { if (!alive() || !D) return; const key = (d, i) => d.dataset.k || i, op = new Map([...box.querySelectorAll("details")].map((d, i) => [key(d, i), d.open])); draw(box); box.querySelectorAll("details").forEach((d, i) => { d.open = !!op.get(key(d, i)); }); };   // vẽ lại mỗi phút: giữ mục đang mở
  const refresh = () => load().then(paint).catch((e) => { if (alive() && !D) box.innerHTML = `<div class="banner bad"><div>${esc(errMsg(e))}</div></div>`; else if (alive()) toast(errMsg(e), 4000); });
  paint(); refresh();
  view.onclick = (e) => onClick(e, go, paint, refresh);
  const off = onChange((w) => { if (["jobs", "cv", "contest", "score", "results"].includes(w) && alive()) refresh(); });
  const timer = setInterval(paint, 60000);
  return () => { off(); clearInterval(timer); };
}
const seg = (key, cur, list) => `<div class="seg eseg">${list.map(([v, l]) => `<button type="button" data-seg="${key}|${v}" class="${v === cur ? "on" : ""}">${l}</button>`).join("")}</div>`;
const T = { dt: "me", td: "me" };   // nút gạt Của tôi | Siêu thị đang chọn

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
  const s = e.target.closest("[data-seg]"); if (s) { const [k, v] = s.dataset.seg.split("|"); T[k] = v; if (!s.dataset.go) return paint(); }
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
function myItems() {
  const l = (D.mine?.items_detail || []).filter((x) => Number(x.target) > 0).map((x) => ({ name: x.name, pct: Number(x.pct) || 0, actual: Number(x.actual) || 0, target: Number(x.target) }));
  if (l.length) return l;
  return (D.card?.data ? [...(D.card.data.programs || []), ...(D.card.data.nodata_programs || []).map((name) => ({ name, pct: 0 }))] : []).filter((x) => x.pct !== null && x.pct !== undefined).map((x) => ({ name: x.name, pct: Number(x.pct) || 0, actual: null, target: null }));
}
// chia nhóm Giữ / Kéo lên / Cần đẩy / Đã đủ như trang Môn của QL, mốc 100%
function myGroups() {
  const items = myItems(), through = D.card?.data_through || addDays(vnToday(), -1);
  return groupMon(items.map((x) => ({ name: x.name, actual: x.target === null ? x.pct : x.actual, target: x.target === null ? 100 : x.target, forecast: null })), through, vnToday());
}
const two = (v) => fmt(v, v >= 100 ? 0 : v >= 10 ? 1 : 2);
function rankInfo() {
  const me = S.me.staff_id, mine = D.board.find((r) => r.staff_id === me); if (!mine) return null;
  const list = D.board.filter((r) => r.dept === mine.dept).sort((a, b) => a.rank - b.rank), i = list.findIndex((r) => r.staff_id === me);
  return { pos: i + 1, n: list.length, dept: mine.dept, total: Number(mine.total) || 0, up: i > 0 ? Math.max(0.1, (Number(list[i - 1].total) || 0) - (Number(mine.total) || 0)) : null };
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
      <div class="hn-foot"><button type="button" class="hn-link" data-seg="td|st" data-go="td">Xem tất cả môn</button></div></section>`; };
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
  const queue = [...over, ...open], n = queue.length + D.legacy.length + sp.notes.length;
  const card = (j) => (j._card ? comboCard(j, { today }) : jobCard(j, { today }));
  const leg = (x) => `<button type="button" class="jb-card leg lv-${esc(x.lv || "info")}" data-go="${esc(x.go || "")}"><span class="jb-ic">${esc(x.icon || "📌")}</span><span class="jb-main"><b>${esc(x.t)}</b>${x.d ? `<span class="jb-meta">${esc(x.d)}</span>` : ""}</span><span class="pill ${x.lv === "bad" ? "bad" : x.lv === "warn" ? "warn" : "info"}">Mở ›</span></button>`;
  // giờ tan ca hôm nay → 2 giờ cuối hiện nút báo cáo
  const ends = sh?.ranges?.length ? sh.ranges.map((r) => r[1]) : (sh?.slots || []).map((i) => String(slots[i - 1] || "").split("-")[1]).filter(Boolean);
  const end = ends.sort().pop(), endAt = end ? Date.parse(`${today}T${end.padStart(5, "0")}:00+07:00`) : null;
  const closing = endAt && now >= endAt - 2 * 3600e3 && !isHidden("report"), work = !!(sh?.slots?.length || sh?.ranges?.length), off = !!sh && !work;
  const near = open[0], g = myGroups(), rk = rankInfo(), nv = myChs().length === 1, ten = String(staff?.name || "").trim().split(/\s+/).pop();
  const x = nv ? myDay(D.card, D.dc) : null;

  box.innerHTML = `<div class="hn">
    <header class="hn-top"><div><h1>Chào ${esc(ten || "bạn")}</h1><p>${dow(today) === "CN" ? "Chủ nhật" : "Thứ " + dow(today).slice(1)}, ${dm(today)}. ${sh ? (work ? esc(slotText(sh.slots, slots, sh.ranges)).replace(/^PG · /, "Ca ") : "Hôm nay bạn nghỉ") : "Chưa có lịch ca"}</p></div></header>
    ${nv ? myNumber(x, off) : ""}
    ${nv ? commitHtml(D.dc) : ""}
    <div id="empPush"></div>
    ${storeBlock()}
    <details class="hn-card hn-jobs" data-k="jobs"><summary><span class="hn-t"><b>Việc trong ca</b><small>${over.length ? `<em>${over.length} việc quá hạn</em>${near ? ", " : ""}` : ""}${near ? `gần nhất ${vnAt(near.due_at).hm}: ${esc(near.title)}` : over.length ? "" : n ? "Bấm để xem" : "Đã xong hết việc hôm nay"}</small></span><span class="hn-n"><b>${n}</b></span><i aria-hidden="true">›</i></summary>
      <div class="jb-list">${sp.notes.map((j) => `<button type="button" class="btn block e-nhac" data-job="${j.id}">${esc(j.title.startsWith("🧹") ? j.title : "Nhớ: " + j.title)} ›</button>`).join("")}${queue.map(card).join("")}${D.legacy.map(leg).join("")}</div>
      ${next.length || done.length ? `<details class="e-more" data-k="jobs2"><summary>Sắp tới ${next.length}, đã xong ${done.length}</summary><div class="jb-list">${next.map(card).join("")}${done.map(card).join("")}</div></details>` : ""}</details>
    ${closing ? `<button type="button" class="btn primary block hn-cta" data-go="report">Sắp tan ca ${esc(end)}: làm báo cáo cuối ca</button>` : ""}
    <div id="empCommit"></div>
    <section class="hn-card hn-navs">${nv && g.total ? navRow("td", "Thi đua của tôi", `${g.ok}/${g.total} môn dự kiến từ 100%`, `${g.giu.length + g.keo.length + g.xa.length} môn cần đẩy`) : ""}${rk ? navRow("score", "Xếp hạng", rk.up === null ? "Đang dẫn đầu nhóm" : `Thêm ${fmt(rk.up, 1)} điểm là lên hạng ${rk.pos - 1}`, `${rk.pos}/${rk.n}`) : ""}</section>
    <section class="hn-card"><div class="hn-h"><h2>Lịch ca 7 ngày</h2><button class="hn-link" type="button" data-team>Ca cả nhóm</button></div>
      ${D.shifts.length ? weekStrip(D.shifts, D.pend, today) : `<p class="hn-none">Chưa có lịch ca.</p>`}
      <div class="hn-foot"><button type="button" class="hn-link" data-fix>Ca chưa đúng hoặc vừa đổi ca? Gửi quản lý duyệt</button></div></section>
    <section id="empShot" hidden></section>
    <details class="hn-card hn-jobs" data-k="apps"><summary><span class="hn-t"><b>Mục khác</b><small>Lịch bận, vệ sinh, báo cáo, hướng dẫn</small></span><i aria-hidden="true">›</i></summary>${appsHtml()}</details></div>`;
  const navs = box.querySelector(".hn-navs"); if (!navs.children.length) navs.remove();
  commitCard($("#empCommit"));
  import("../dayshot.js").then((m) => m.mountDayShot($("#empShot"))).catch((e) => console.warn("Ảnh tổng kết:", e));   // D122: nạp riêng, lỗi chỉ ẩn thẻ
  drawPush();
  const det = box.querySelector('[data-k="jobs"]'); det.ontoggle = () => { if (det.open) markSeen(); };   // việc nằm trong mục gập: mở ra mới tính là đã xem
}
function markSeen() {
  const unseen = D.jobs.filter((j) => j.status === "todo" && !j.seen_at).map((j) => j.id);
  if (!unseen.length || S.me.viewAs || document.visibilityState !== "visible") return;
  D.jobs.forEach((j) => { j.seen_at ||= new Date().toISOString(); }); rpc("job_seen", { p_ids: unseen }).catch(() => {});
}

// ---------- 2. Doanh thu ----------
function drawRevenue(box) {
  const st = D.card?.data?.staff, nv = myChs().length === 1;
  const mine = () => `${myNumber(myDay(D.card, D.dc))}
    ${D.card ? `<section class="hn-card hn-navs">${st?.group_rank ? `<div class="hn-row"><div class="hn-t"><b>Hạng trong nhóm trên BI</b><small>Cập nhật ${upd(D.card.processed_at)}</small></div><div class="hn-n"><b>${st.group_rank}/${st.group_size ?? "?"}</b></div></div>` : ""}
      <button type="button" class="hn-row hn-nav" data-insight="${esc(S.me.staff_id)}"><span class="hn-t"><b>Phân tích chi tiết của tôi</b><small>Số bill, giá trị bill, điểm ERP, bán kèm</small></span><i aria-hidden="true">›</i></button></section>` : ""}`;
  const store = () => (D.bi?.total ? `<div class="hn-goals">${["TGD", "AAR"].map((c) => storeCard(c, D.bi, revGoal())).join("")}</div>` : `<div class="hn-card"><p class="hn-none">Chưa có số doanh thu siêu thị tháng này.</p></div>`);
  box.innerHTML = `<div class="hn">${nv ? seg("dt", T.dt, [["me", "Của tôi"], ["st", "Siêu thị"]]) : ""}${nv && T.dt === "me" ? mine() : store()}</div>`;
}

// ---------- 3. Thi đua ----------
function drawContest(box) {
  const today = vnToday(), yesterday = addDays(today, -1), nv = myChs().length === 1;
  const block = (title, note, l, row) => (l.length ? `<h4>${title}<small>${note}</small></h4>${l.map(row).join("")}` : "");
  const mine = () => {
    const g = myGroups(); if (!g.total) return `<div class="hn-card"><p class="hn-none">Chưa có số thi đua của bạn tháng này.</p></div>`;
    const has = new Map(myItems().map((x) => [x.name, x]));
    const row = (x) => { const it = has.get(x.name), p = it.pct, ok = x.g === "chac";
      return `<div class="hn-row"><div class="hn-t"><b>${esc(x.name)}</b><small>Đang ${pct(p)}, dự kiến ${pct(x.fc)}${it.target === null ? "" : `. Đã ${two(it.actual)} / ${two(it.target)}`}</small></div><div class="hn-n"><b>${ok ? pct(p) : it.target === null ? `${pct(Math.max(0, 100 - p))}` : two(Math.max(0.01, (it.target - it.actual) / Math.max(1, D.m.left)))}</b><small>${ok ? "đang có" : it.target === null ? "còn thiếu" : "mỗi ngày"}</small></div></div>`; };
    return `<section class="hn-card"><div class="hn-h"><h2>Môn của tôi</h2><span>${g.ok}/${g.total} môn dự kiến từ 100%</span></div>
      ${block("Giữ trên 100%", "Đang đủ nhịp, hôm nay không bán là rớt", g.giu, row)}${block("Kéo lên 100%", "Còn một chút là đủ nhịp", g.keo, row)}${block("Cần đẩy mạnh", "Dự kiến dưới 70%", g.xa, row)}${block("Đã đủ nhịp", "Bán thêm để bù cho môn khác", g.chac, row)}</section>`;
  };
  const store = () => ["TGD", "AAR"].sort((a, b) => Number(myChs().includes(b)) - Number(myChs().includes(a))).map((c) => { const m = monOf(D.bi, c, today); if (!m) return "";
    return `<section class="hn-card"><div class="hn-h"><h2>${CHN[c]}</h2><span${m.through < yesterday ? ' class="warn"' : ""}>${lateNote(m.through, yesterday)}</span></div>
      ${block("Giữ trên 100%", "Số tối thiểu hôm nay để mai không rớt", m.giu, monRow)}${block("Kéo lên 100%", "Dự kiến từ 70% tới 99%", m.keo, monRow)}${block("Để sau", "Dự kiến dưới 70%", m.xa, monRow)}${block("Đã chắc trên 100%", "", m.chac, monRow)}
      <p class="hn-note">${m.ok}/${m.total} môn dự kiến từ 100%</p></section>`; }).join("") || `<div class="hn-card"><p class="hn-none">Chưa có số thi đua siêu thị tháng này.</p></div>`;
  box.innerHTML = `<div class="hn">${nv ? seg("td", T.td, [["me", "Của tôi"], ["st", "Siêu thị"]]) : ""}${nv && T.td === "me" ? mine() : store()}</div>`;
}

export const home = { render: (view, _p, ctx = {}) => { const off = page(view, ctx, drawHome, "Hôm nay"); import("../guide-track.js").then((m) => { const el = document.createElement("div"); view.querySelector(".emp")?.after(el); m.todayBanner(el, ctx.go); }).catch(() => {}); return off; } };
export const revenue = { render: (view, _p, ctx = {}) => page(view, ctx, drawRevenue, "Doanh thu") };
export const contest = { render: (view, _p, ctx = {}) => page(view, ctx, drawContest, "Thi đua") };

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
    if (!opts.length) return toast("Không có việc nào đang chờ nộp ✅", 3500);
    let pick = opts[0];
    if (opts.length > 1) { await loadTypes(); const id = await modal(`<h3>📷 Chọn việc để nộp</h3><div class="jb-list">${opts.map((j) => (j._card ? comboCard(j, { today: vnToday() }).replace(`data-combo="${esc(j.key)}"`, `data-v="${esc(j.id)}"`) : jobCard(j, { today: vnToday() }).replace(`data-job="${j.id}"`, `data-v="${j.id}"`))).join("")}</div>`); pick = opts.find((j) => String(j.id) === String(id)); }
    if (pick && (await (pick._card ? openCombo(pick) : openSubmit(pick)))) { D = null; go(location.hash.slice(1).split("?")[0] || "today"); }
    return;
  }
  if (v.startsWith("cv:")) return openCv(go, v.slice(3));
  go(v);
}
