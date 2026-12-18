// D69 Giao diện NHÂN VIÊN trên điện thoại, bố cục D "Ca của tôi" (04/12, chủ quản chốt). Thứ tự: Việc → Doanh thu → Thi đua → Hạng & cam kết → mục khác.
//   today = 🏠 Ca của tôi · dt = 💰 Doanh thu (Của tôi | Siêu thị) · td = 🏁 Thi đua (Của tôi | Siêu thị) · quick = nút ➕ giữa thanh dưới.
//   Quản lý vẫn dùng pages/today.js như cũ.
import { $, esc, fmt, toast, modal, vnToday, addDays, dm, dow, dmy } from "../ui.js";
import { sb, S, rpc, rankFilter, onChange, isHidden, setting, staffById, errMsg } from "../store.js";
import { loadTypes, jobCard, openSubmit, stateOf, vnAt, openCv } from "../jobs-common.js";
import { slotText } from "../lib-shift.js";
import { pushState, enablePush, disablePush, isIOS } from "../push.js";
import { loadBi, biRevenueHtml } from "../bi.js";
import { keepTodo } from "../simplify.js";
import { openTeamShift } from "../team-shift.js";
import { openShiftFix, pendingFix, weekStrip } from "../shift-fix.js";   // D76
import { openStaffInsight } from "../staff-insight.js";
import { openThemes, greeting } from "../theme.js";
import { commitCard, needInfo, waiting } from "../commit-card.js";
import { goalOf, revGoal, aim, gapTo, gbar as bar, goalNote, goalRevLine } from "../goal.js";   // D75
import { splitCombo, comboCard, openCombo } from "../combo.js";   // D122 thẻ gộp

const APPS = [
  ["cv:busy", "🗓️", "Lịch bận / OFF"], ["cv:clean", "🧹", "Vệ sinh"], ["cv:tiktok", "🎬", "TikTok"], ["cv:flyer", "📄", "Tờ rơi"], ["cv:mtk", "📣", "Truyền thông"],
  ["cv:rs", "🏍️", "Roadshow"], ["cv:vio", "📋", "Biên bản"], ["cv:fund", "💵", "Quỹ"], ["report", "📝", "Báo cáo ngày"],
  ["theme", "🎨", "Giao diện"], ["store", "🏢", "Siêu thị"], ["history", "🕒", "Đã nộp"], ["ai", "🤖", "Trợ lý AI"], ["top1", "🏆", "Trợ lý top 1"], ["guide", "📖", "Hướng dẫn"], ["rules", "📜", "Rule"],
];
const appOk = (k) => (k.startsWith("cv:") ? !isHidden("cv") && !isHidden("cv." + k.slice(3)) : !isHidden(k));
const appsHtml = () => `<div class="td-apps">${APPS.filter(([k]) => appOk(k)).map(([k, i, l]) => `<button type="button" class="td-app" data-go="${k}"><span>${i}</span>${esc(l)}</button>`).join("")}</div>`;
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const upd = (iso) => { if (!iso) return ""; const d = new Date(Date.parse(iso) + 7 * 3600e3).toISOString(); return `${d.slice(11, 16)} ${d.slice(8, 10)}/${d.slice(5, 7)}`; };
const money = (x) => (x === null || x === undefined || isNaN(x) ? "—" : fmt(x, x >= 100 ? 0 : 1));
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
    const [jr, sr, td, fl, bi, ct, full, board, mt, rounds, card, pend] = await Promise.all([

      sb.from("jobs").select("*").eq("staff_id", me).gte("due_at", new Date(Date.now() - 3 * 864e5).toISOString()).lte("due_at", new Date(Date.now() + 8 * 864e5).toISOString()).order("due_at"),
      sb.from("shifts").select("d,slots,hours,ranges,fixed_at").eq("staff_id", me).gte("d", today).lte("d", addDays(today, 6)).order("d"),
      rpc("todo_list", { p_staff: me, p_date: today }).catch(() => []),
      rpc("flyer_todo", { p_staff: me, p_date: today }).catch(() => []),
      showStore ? loadBi(null, 35).catch(() => null) : null,
      showStore ? sb.from("store_contest").select("name,type,actual,target,rate_month,forecast,branch,updated_at") : { data: [] },
      showScore ? rpc("score_board", { p_from: monthFrom(), p_to: today, p_full: true }).catch(() => []) : [],   // target CẢ THÁNG của mình
      showScore ? rpc("score_board", { p_from: monthFrom(), p_to: today, p_full: false }).then(rankFilter).catch(() => []) : [],   // hạng (so tiến độ)
      sb.from("monthly_targets").select("work_days,month").eq("staff_id", me).order("month", { ascending: false }).limit(3),
      sb.from("commit_rounds").select("id,deadline,report_at,next_date").gte("round_date", addDays(today, -5)).order("round_date", { ascending: false }).limit(2),
      showStore ? sb.from("bi_files").select("data,data_through,processed_at").eq("kind", "staff_card").eq("status", "ok").eq("staff_id", me).eq("month", today.slice(0, 7)).order("data_through", { ascending: false }).limit(1) : { data: [] },
      pendingFix(me),
    ]);
    if (jr.error) throw jr.error;
    const rd = (rounds?.data || []).find((r) => Date.now() < Date.parse(r.report_at) + 6 * 3600e3);
    const cm = rd ? (await sb.from("commitments").select("item,status,target_pct,pct_now,cur_pct,base,base_sl,achieved_at").eq("round_id", rd.id).eq("staff_id", me)).data || [] : [];
    const mine = (Array.isArray(full) ? full : []).find((r) => r.staff_id === me) || null;
    const wd = (mt?.data || []).find((r) => String(r.month).slice(0, 7) === today.slice(0, 7))?.work_days;
    D = { jobs: jr.data || [], shifts: sr.data || [], legacy: keepTodo((Array.isArray(td) ? td : []).filter((x) => !["cv:rs", "cv:flyer"].includes(x.go))), flyer: fl,
      bi, ct: ct?.data || [], pend, mine, board: Array.isArray(board) ? board : [], m: month(wd), rd, cm, card: card?.data?.[0] || null };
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
  const paint = () => { if (!alive() || !D) return; const op = [...box.querySelectorAll("details")].map((d) => d.open); draw(box); box.querySelectorAll("details").forEach((d, i) => { d.open = !!op[i]; }); };   // vẽ lại mỗi phút: giữ mục đang mở
  const refresh = () => load().then(paint).catch((e) => { if (alive() && !D) box.innerHTML = `<div class="banner bad"><div>${esc(errMsg(e))}</div></div>`; else if (alive()) toast(errMsg(e), 4000); });
  paint(); refresh();
  view.onclick = (e) => onClick(e, go, paint, refresh);
  const off = onChange((w) => { if (["jobs", "cv", "contest", "score", "results"].includes(w) && alive()) refresh(); });
  const timer = setInterval(paint, 60000);
  return () => { off(); clearInterval(timer); };
}
const seg = (key, cur, list) => `<div class="seg eseg">${list.map(([v, l]) => `<button type="button" data-seg="${key}|${v}" class="${v === cur ? "on" : ""}">${l}</button>`).join("")}</div>`;
const T = { dt: "me", td: "me", br: null };   // nút gạt Của tôi | Siêu thị đang chọn

async function onClick(e, go, paint, refresh) {
  const cb = e.target.closest("[data-combo]");
  if (cb) { const c = splitCombo(D?.jobs || []).cards.find((x) => x.key === cb.dataset.combo); if (c && (await openCombo(c))) refresh(); return; }
  const j = e.target.closest("[data-job]");
  if (j) { const job = D?.jobs.find((x) => String(x.id) === j.dataset.job); if (job && (await openSubmit(job))) refresh(); return; }
  const s = e.target.closest("[data-seg]"); if (s) { const [k, v] = s.dataset.seg.split("|"); T[k] = v; return paint(); }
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
const needOf = (x) => (x.target === null ? null : gapTo(x.actual, x.target, goalOf(x.name)) / D.m.left);   // D75: tính tới mục tiêu siêu thị
const qty = (v) => (v >= 10 ? fmt(Math.ceil(v), 0) : fmt(Math.ceil(v * 10) / 10, 1));
function myRevenue() {
  const r = D.mine;
  if (r && Number(r.revenue_target) > 0) return { actual: Number(r.revenue) || 0, target: Number(r.revenue_target) };
  const s = D.card?.data?.staff;
  return s && Number(s.revenue_target) > 0 ? { actual: Number(s.revenue_qd) || 0, target: Number(s.revenue_target) } : null;
}
function rankInfo() {
  const me = S.me.staff_id, mine = D.board.find((r) => r.staff_id === me); if (!mine) return null;
  const list = D.board.filter((r) => r.dept === mine.dept).sort((a, b) => a.rank - b.rank), i = list.findIndex((r) => r.staff_id === me);
  return { pos: i + 1, n: list.length, dept: mine.dept, total: Number(mine.total) || 0, up: i > 0 ? Math.max(0.1, (Number(list[i - 1].total) || 0) - (Number(mine.total) || 0)) : null };
}

// ---------- 1. 🏠 Ca của tôi ----------
function drawHome(box) {
  const today = vnToday(), now = Date.now(), staff = staffById(S.me.staff_id), slots = setting("SHIFT_SLOTS", []), sh = D.shifts.find((x) => x.d === today);
  const sp = splitCombo(D.jobs);   // D122: dòng của thẻ gộp → 1 thẻ / loại / ngày
  const jobs = [...sp.rest, ...sp.cards].map((j) => ({ ...j, _st: stateOf(j, now), _d: vnAt(j.due_at).date }));
  const byDue = (a, b) => Date.parse(a.due_at) - Date.parse(b.due_at);
  const over = jobs.filter((j) => j._st === "over").sort(byDue);
  const open = jobs.filter((j) => j._d === today && j.status === "todo" && j._st !== "over").sort(byDue);
  const next = jobs.filter((j) => j._d > today && j.status === "todo").sort(byDue);
  const done = jobs.filter((j) => j.status !== "todo" && j._d >= addDays(today, -1) && j._d <= today).sort((a, b) => Date.parse(b.done_at || b.due_at) - Date.parse(a.done_at || a.due_at));
  const queue = [...over, ...open], first = queue.find((j) => !j.start_at || Date.parse(j.start_at) <= now) || queue[0], rest = queue.filter((j) => j !== first);
  const card = (j) => (j._card ? comboCard(j, { today }) : jobCard(j, { today }));
  const mins = first ? Math.round((Date.parse(first.due_at) - now) / 60000) : 0, span = (m) => (m >= 1440 ? `${Math.floor(m / 1440)} ngày` : m >= 60 ? `${Math.floor(m / 60)}g${String(m % 60).padStart(2, "0")}` : `${m} phút`);
  const leg = (x) => `<button type="button" class="jb-card leg lv-${esc(x.lv || "info")}" data-go="${esc(x.go || "")}"><span class="jb-ic">${esc(x.icon || "📌")}</span><span class="jb-main"><b>${esc(x.t)}</b>${x.d ? `<span class="jb-meta">${esc(x.d)}</span>` : ""}</span><span class="pill ${x.lv === "bad" ? "bad" : x.lv === "warn" ? "warn" : "info"}">Mở ›</span></button>`;
  // giờ tan ca hôm nay → 2 giờ cuối hiện nút báo cáo
  const ends = sh?.ranges?.length ? sh.ranges.map((r) => r[1]) : (sh?.slots || []).map((i) => String(slots[i - 1] || "").split("-")[1]).filter(Boolean);
  const end = ends.sort().pop(), endAt = end ? Date.parse(`${today}T${end.padStart(5, "0")}:00+07:00`) : null;
  const closing = endAt && now >= endAt - 2 * 3600e3 && !isHidden("report");

  const rev = myRevenue(), items = myItems(), rk = rankInfo(), m = D.m;
  const rg = revGoal(), revGap = rev ? gapTo(rev.actual, rev.target, rg) : 0, rel = (x) => x.pct / goalOf(x.name);
  const weak = items.filter((x) => x.pct < goalOf(x.name) && x.target !== null).sort((a, b) => rel(a) - rel(b)).slice(0, rev ? 2 : 3);
  const tiles = [...(revGap ? [["Doanh thu", money(revGap / m.left), "triệu"]] : []), ...weak.map((x) => { const n = needOf(x); return n >= 1 ? [x.name, qty(n), "cần thêm"] : [x.name, "1", `mỗi ${Math.max(1, Math.floor(1 / n))} ngày`]; })];   // dưới 1/ngày: nói theo "1 mỗi N ngày"
  const total = D.bi?.total, nDone = items.filter((x) => x.pct >= 100).length, nGoal = items.filter((x) => x.pct >= goalOf(x.name)).length, nLate = items.filter((x) => x.pct < Math.min(100, (m.pace * goalOf(x.name)) / 100)).length;
  const stPush = D.ct.filter((r) => r.branch === "TỔNG" && Number(r.forecast) >= 0.7 * goalOf(r.name) && Number(r.forecast) < goalOf(r.name)).length;

  box.innerHTML = `<div id="empPush"></div>
    <section class="e-hero"><div class="e-hero-top"><span class="e-ava" aria-hidden="true">${esc(String(staff?.name || "?").trim().split(/\s+/).slice(-1)[0].slice(0, 2).toUpperCase())}</span>
        <div><small>${esc(greeting())} · ${dow(today)} ${dm(today)}</small><b>${esc(staff?.name || "")}</b><span>🕑 ${sh ? (sh.slots?.length || sh.ranges?.length ? esc(slotText(sh.slots, slots, sh.ranges)) : "OFF hôm nay") : "Chưa có lịch ca"}</span></div></div>
      <div class="e-hero-stats"><button type="button" data-go="today"><b>${queue.length}</b><small>việc cần làm</small></button>
        <button type="button" data-go="dt"><b>${rev ? fmt((rev.actual * 100) / rev.target, 0) + "%" : "—"}</b><small>doanh thu tháng</small></button>
        <button type="button" data-go="score"><b>${rk ? `${rk.pos}/${rk.n}` : "—"}</b><small>xếp hạng</small></button></div></section>
    ${first ? `<div class="e-next ${first._st === "over" ? "bad" : ""}"><div class="row e-between"><span class="tiny muted">VIỆC TIẾP THEO · còn ${queue.length} việc</span><span class="pill ${mins < 0 ? "bad" : mins <= 120 ? "warn" : "info"}">${mins < 0 ? "trễ " + span(-mins) : "còn " + span(mins)}</span></div>
        <b class="e-title">${esc(first.title)}${first._card ? ` · ${first.nDone}/${first.n} mục` : ""}</b>${first._card ? `<button type="button" class="btn primary block e-go" data-combo="${esc(first.key)}">☑️ Mở thẻ · tick các mục</button>` : `<button type="button" class="btn primary block e-go" data-job="${first.id}">${first.info ? "👍 Xem thông báo" : "📷 Làm ngay · nộp"}</button>`}</div>`
      : `<div class="e-next ok"><b class="e-title">✅ Đã xong hết việc hôm nay</b>${next.length ? `<span class="small muted">Việc kế: ${esc(next[0].title)} · ${dm(next[0]._d)}</span>` : ""}</div>`}
    ${sp.notes.map((j) => `<button type="button" class="btn block e-nhac" data-job="${j.id}">${esc(j.title.startsWith("🧹") ? j.title : "🔔 " + j.title)} ›</button>`).join("")}
    <div id="empCommit"></div>
    <section id="empShot" hidden></section>
    ${closing ? `<button type="button" class="btn block e-report" data-go="report">📝 Sắp tan ca (${esc(end)}) — làm báo cáo cuối ca</button>` : ""}
    ${rest.length ? `<div class="jb-list">${rest.map(card).join("")}</div>` : ""}
    ${D.legacy.length ? `<div class="jb-list">${D.legacy.map(leg).join("")}</div>` : ""}
    ${next.length || done.length ? `<details class="e-more"><summary>📅 Sắp tới ${next.length} · ✅ Đã xong ${done.length}</summary><div class="jb-list">${next.map(card).join("")}${done.map(card).join("")}</div></details>` : ""}

    ${goalNote()}
    ${tiles.length ? `<h3 class="e-h">🎯 Hôm nay bạn cần bán</h3><div class="e-tiles">${tiles.map(([l, v, u]) => `<button type="button" data-go="${l === "Doanh thu" ? "dt" : "td"}"><span>${esc(l)}</span><b>${v}</b><small>${u}</small></button>`).join("")}</div>
      <p class="tiny muted e-note">Phần còn thiếu để về mục tiêu siêu thị, chia cho ${m.left} ${m.byShift ? "ngày làm còn lại" : "ngày còn lại"}.</p>` : ""}

    <h3 class="e-h">💰 Doanh thu</h3>
    <button type="button" class="card e-card" data-go="dt">${rev ? `<span class="row e-between"><span>Của tôi · ${money(rev.actual)} / ${money(rev.target)} tr</span><b>${fmt((rev.actual * 100) / rev.target, 0)}%</b></span>${bar((rev.actual * 100) / rev.target, m.pace, rg)}${rg > 100 ? `<span class="tiny muted">🚩 Đích ${rg}%: ${money(aim(rev.target, rg))} tr</span>` : ""}` : `<span class="muted small">Chưa có target doanh thu của bạn.</span>`}
      ${total ? `<span class="row e-between e-gap"><span>Siêu thị · ${money(total.actual)} / ${money(total.target)} tr</span><b>${total.pct === null ? "—" : fmt(total.pct, 0) + "%"}</b></span>${bar(total.pct, total.el && total.tot ? Math.round((total.el * 100) / total.tot) : m.pace, rg)}` : ""}
      <span class="tiny muted">Vạch đậm = tiến độ chuẩn · vạch xanh = đạt 100% · hết thanh = đích siêu thị ›</span></button>

    <h3 class="e-h">🏁 Thi đua</h3>
    <button type="button" class="card e-card" data-go="td"><span class="row e-between"><span>Của tôi</span><span>${items.length ? `<span class="pill bad">chậm ${nLate}</span> <span class="pill ok">đạt ${nDone}/${items.length}</span> <span class="pill info">🚩 ${nGoal}</span>` : `<span class="muted small">chưa có số</span>`}</span></span>
      <span class="row e-between e-gap"><span>Siêu thị</span><span class="pill warn">${stPush} môn sát đích</span></span></button>

    <h3 class="e-h">🏅 Xếp hạng</h3>
    ${rk ? `<button type="button" class="card e-card" data-go="score"><span class="row e-between"><b>Hạng ${rk.pos}/${rk.n} · ${esc(rk.dept)}</b><b class="star">${fmt(rk.total, 1)} điểm</b></span><span class="small muted">${rk.up === null ? "🥇 Đang dẫn đầu, giữ vững nhé" : `Thêm ${fmt(rk.up, 1)} điểm là lên hạng ${rk.pos - 1}`} ›</span></button>` : ""}

    <div class="td-h3row"><h3 class="e-h">🗓️ Lịch ca 7 ngày</h3><button class="btn small" type="button" data-team>👥 Ca cả nhóm</button></div>
    ${D.shifts.length ? weekStrip(D.shifts, D.pend, today) : `<p class="small muted">Chưa có lịch ca.</p>`}
    <button type="button" class="btn block sf-btn" data-fix>✏️ Ca chưa đúng / vừa đổi ca? Sửa & gửi QL duyệt</button>
    <h3 class="e-h">▦ Mục khác</h3>${appsHtml()}`;
  commitCard($("#empCommit"));
  import("../dayshot.js").then((m) => m.mountDayShot($("#empShot"))).catch((e) => console.warn("Ảnh tổng kết:", e));   // D122: nạp riêng, lỗi chỉ ẩn thẻ
  drawPush();
  const unseen = D.jobs.filter((j) => j.status === "todo" && !j.seen_at).map((j) => j.id);
  if (unseen.length && !S.me.viewAs && document.visibilityState === "visible") { D.jobs.forEach((j) => { j.seen_at ||= new Date().toISOString(); }); rpc("job_seen", { p_ids: unseen }).catch(() => {}); }
}

// ---------- 2. 💰 Doanh thu ----------
function drawRevenue(box) {
  const m = D.m, rev = myRevenue(), st = D.card?.data?.staff, rg = revGoal(), gap = rev ? gapTo(rev.actual, rev.target, rg) : 0;
  // một bộ số duy nhất (cùng nguồn với bảng xếp hạng); thẻ BI chỉ thêm hạng nhóm + giờ cập nhật, chi tiết ở "Xem phân tích"
  const mine = () => `${rev ? `<div class="card"><span class="small muted">Doanh thu quy đổi tháng này (triệu)</span><div class="bi-big"><b>${money(rev.actual)}</b><span class="muted"> / ${money(rev.target)}</span> <b class="small">${fmt((rev.actual * 100) / rev.target, 0)}%</b></div>${bar((rev.actual * 100) / rev.target, m.pace, rg)}
      ${rg > 100 ? `<p class="goal-line">🚩 Đích siêu thị <b>${rg}%</b> = ${money(aim(rev.target, rg))} tr · ${rev.actual < rev.target ? `đạt 100% còn ${money(rev.target - rev.actual)}` : "✅ đã đạt 100%"}</p>` : ""}
      <div class="td-kv"><span><small>Còn thiếu tới đích</small><b>${gap ? money(gap) : "✅"}</b></span><span><small>Cần/ngày · ${m.left}n</small><b class="star">${gap ? money(gap / m.left) : "—"}</b></span><span><small>Tiến độ cần</small><b>${fmt((m.pace * rg) / 100, 0)}%</b></span></div></div>` : `<div class="empty small">Chưa có target doanh thu của bạn.</div>`}
    ${D.card ? `<div class="card"><span class="small">Thẻ BI: số tới hết <b>${D.card.data_through ? dm(D.card.data_through) : "?"}</b> · cập nhật ${upd(D.card.processed_at)}${st?.group_rank ? ` · hạng nhóm ${st.group_rank}/${st.group_size ?? "?"}` : ""}</span></div>
      <button type="button" class="btn block" data-insight="${esc(S.me.staff_id)}">📊 Xem phân tích của tôi</button>` : ""}
    <button type="button" class="btn block" data-go="cum">📈 Cập nhật lũy kế của tôi</button>`;
  const store = () => `${D.bi ? biRevenueHtml(D.bi) : ""}${D.bi?.total ? "" : `<div class="empty small">Chưa có số doanh thu siêu thị.</div>`}`;
  box.innerHTML = `${goalNote()}${seg("dt", T.dt, [["me", "👤 Của tôi"], ["st", "🏢 Siêu thị"]])}${T.dt === "me" ? mine() : store()}`;
}

// ---------- 3. 🏁 Thi đua ----------
function drawContest(box) {
  const m = D.m;
  const mine = () => {
    const items = myItems(); if (!items.length) return `<div class="empty small">Chưa có số thi đua của bạn tháng này.</div>`;
    const cm = new Map(D.cm.map((c) => [norm(c.item), c]));
    const row = (x) => { const c = cm.get(norm(x.name)), need = needOf(x), wait = c && waiting(c), g = goalOf(x.name), pc = (m.pace * g) / 100;
      return `<div class="card e-item ${x.pct <= 0 ? "bad" : ""}"><div class="row e-between"><b>${esc(x.name)}</b>${x.pct <= 0 ? `<span class="pill bad">chưa bán</span>` : `<b>${fmt(x.pct, 0)}%</b>`}</div>${bar(x.pct, m.pace, g)}
        <div class="row e-between"><span class="tiny muted">${x.pct >= g ? (g > 100 ? `🚩 Đã về đích ${g}%` : "✅ Đã đạt") : (x.pct >= 100 ? "✅ Đạt 100% · " : "") + (x.target === null ? (x.pct < pc ? `thiếu ${fmt(pc - x.pct, 0)}% để kịp đích ${g}%` : `đang kịp đích ${g}%`) : `${fmt(x.actual, 2)} / ${fmt(x.target, 2)}${g > 100 ? ` · đích <b>${fmt(aim(x.target, g), 2)}</b>` : ""} · cần <b class="star">${qty(need)}</b>/ngày`)}</span>
          ${wait ? `<button type="button" class="btn small primary" data-go="commit">🎯 Cam kết ngay</button>` : c ? (c.achieved_at ? `<span class="pill ok">🏆 hoàn tất cam kết</span>` : `<span class="pill info">cam kết ${c.target_pct}% · còn ${needInfo(c, D.rd).gapTxt}</span>`) : ""}</div></div>`; };
    const pc = (x) => Math.min(100, (m.pace * goalOf(x.name)) / 100), asc = [...items].sort((a, b) => a.pct - b.pct);
    const late = asc.filter((x) => x.pct < pc(x) && x.pct < goalOf(x.name)), ok = asc.filter((x) => x.pct >= pc(x) && x.pct < 100), over = asc.filter((x) => x.pct >= 100 && x.pct < goalOf(x.name)), done = asc.filter((x) => x.pct >= goalOf(x.name));
    return `<div class="td-stats"><span class="neg"><b>${late.length}</b>cần đẩy</span><span class="star"><b>${ok.length}</b>kịp tiến độ</span><span class="pos"><b>${over.length + done.length}</b>đạt 100%</span><span><b>${done.length}</b>🚩 về đích</span></div>
      <div id="empCommit"></div>
      ${late.length ? `<h3 class="e-h">⚠️ Cần đẩy · ${late.length}</h3>${late.map(row).join("")}` : ""}
      ${ok.length ? `<h3 class="e-h">👍 Kịp tiến độ · ${ok.length}</h3>${ok.map(row).join("")}` : ""}
      ${over.length ? `<h3 class="e-h">🚀 Đã đạt 100% · đẩy tiếp tới đích · ${over.length}</h3>${over.map(row).join("")}` : ""}
      ${done.length ? `<details class="e-more"><summary>🏆 Đã về đích siêu thị · ${done.length}</summary>${done.map(row).join("")}</details>` : ""}`;
  };
  const store = () => {
    const brs = [...new Set(D.ct.map((r) => r.branch))].sort((a, b) => (a === "TỔNG" ? -1 : b === "TỔNG" ? 1 : a.localeCompare(b)));
    if (!brs.length) return `<div class="empty small">Chưa có số thi đua siêu thị.</div>`;
    if (!brs.includes(T.br)) T.br = brs[0];
    const list = D.ct.filter((r) => r.branch === T.br), left = Math.max(1, D.bi?.days?.left ?? m.dim - m.day + 1), f = (r) => Number(r.forecast) || 0;
    const row = (r) => { const g = goalOf(r.name), gap = gapTo(r.actual, r.target, g), rate = Number(r.rate_month) || 0;
      return `<div class="card e-item ${f(r) <= 0 ? "bad" : ""}"><div class="row e-between"><b>${esc(r.name)}</b><b>${fmt(rate, 0)}%</b></div>${bar(rate, m.pace, g)}
        <div class="row e-between"><span class="tiny muted">${fmt(r.actual, 2)} / ${fmt(r.target, 2)}${g > 100 ? ` · đích <b>${fmt(aim(r.target, g), 2)}</b>` : ""}${gap ? ` · cần <b class="star">${qty(gap / left)}</b>/ngày` : " · ✅"}</span><span class="tiny ${f(r) >= g ? "pos" : f(r) >= 100 ? "star" : "neg"}">dự báo ${fmt(f(r), 0)}%</span></div></div>`; };
    const push = list.filter((r) => f(r) < goalOf(r.name)).sort((a, b) => f(b) - f(a)), done = list.filter((r) => f(r) >= goalOf(r.name)).sort((a, b) => f(b) - f(a));
    const at = list.map((r) => r.updated_at).filter(Boolean).sort().pop();
    const name = { "TỔNG": "Tổng", TGD: "TGDĐ", AAR: "Topzone" };
    return `${brs.length > 1 ? seg("br", T.br, brs.map((b) => [b, esc(name[b] || b)])) : ""}<p class="tiny muted">🕒 Cập nhật ${upd(at) || "—"} · còn ${left} ngày</p>
      ${push.length ? `<h3 class="e-h">🎯 Cần đẩy · ${push.length} (sát nút ở trên)</h3>${push.map(row).join("")}` : ""}
      ${done.length ? `<details class="e-more"><summary>🏆 Dự báo về đích siêu thị · ${done.length}</summary>${done.map(row).join("")}</details>` : ""}`;
  };
  box.innerHTML = `${goalNote()}${seg("td", T.td, [["me", "👤 Của tôi"], ["st", "🏢 Siêu thị"]])}${T.td === "me" ? mine() : store()}`;
  if (T.td === "me") commitCard($("#empCommit"));
}

export const home = { render: (view, _p, ctx = {}) => { import("../guide-track.js").then((m) => { const el = document.createElement("div"); view.querySelector(".emp")?.before(el); m.todayBanner(el, ctx.go); }).catch(() => {}); return page(view, ctx, drawHome, "🏠 Ca của tôi"); } };
export const revenue = { render: (view, _p, ctx = {}) => page(view, ctx, drawRevenue, "💰 Doanh thu") };
export const contest = { render: (view, _p, ctx = {}) => page(view, ctx, drawContest, "🏁 Thi đua") };

// ---------- ➕ Làm nhanh ----------
export async function quick(go) {
  const list = [["job", "📷", "Nộp ảnh công việc"], ["report", "📝", "Báo cáo cuối ca · bán thêm"], ["cv:tiktok", "🎬", "Nộp link TikTok"], ["cv:busy", "🗓️", "Đăng ký bận / OFF"], ["fix", "✏️", "Sửa ca / đổi ca"], ["team", "👥", "Ca cả nhóm"]]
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
