// D74 🏠 Điều hành (Quản lý / Chủ quản, chủ quản chọn mẫu 1): 3 số nóng · Doanh thu siêu thị · Thi đua · Cần xử lý ngay · Việc của tôi · Công cụ ghim
import { $, esc, fmt, toast, vnToday, addDays, dm, dow, dmy, shortName } from "../ui.js";
import { sb, S, rpc, callFn, onChange, isHidden, staffById, errMsg, loadPending } from "../store.js";
import { loadBi, dayHtml } from "../bi.js";
import { loadTypes, jobCard, openSubmit, openManage, stateOf, minsTxt } from "../jobs-common.js";
import { pushState, enablePush } from "../push.js";
import { pins, tile, runTool, editPins } from "../tools.js";
import { openSearch } from "../search.js";
import { goalCfg, goalOf, revGoal, gapTo, aim, editGoal } from "../goal.js";   // D75

let root, goFn, D = null, tok = 0, ctAll = false, biCard = null, pushSt = null;
let br = "TỔNG";
const money = (x) => (x === null || x === undefined ? "—" : fmt(x, x >= 100 ? 0 : 1));
const pctTxt = (x) => (x === null || x === undefined ? "—" : fmt(x, 0) + "%");
const tone = (p, g = 100) => (p >= g ? "ok" : p >= g * 0.85 ? "warn" : "bad");
const hhmm = (iso) => (iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", hourCycle: "h23" }).format(new Date(iso)).replace(",", "") : "—");

export async function render(view, _p, ctx = {}) {
  root = view; goFn = ctx.go || ((id) => { location.hash = id; }); D = null; ctAll = false; biCard = null; pushSt = null;
  try { br = localStorage.getItem("thidua-v2-home-br") || "TỔNG"; } catch { /* bỏ qua */ }
  view.innerHTML = `<div class="mh"><div class="page-h e-ph"><div><h1>🏠 Điều hành</h1></div></div>
    <p class="mh-sub" id="mhSub">${dow(vnToday())} ${dmy(vnToday())}</p>
    <button type="button" class="mh-find" data-find>🔎 <span>Tìm công cụ, nhân viên, số liệu…</span><kbd>Ctrl K</kbd></button>
    <div id="tdGuide"></div><div id="mhPlan"></div><div id="mhBody"><div class="empty">Đang tải…</div></div></div>`;
  import("../guide-track.js").then((m) => m.todayBanner($("#tdGuide"), goFn)).catch(() => {});
  import("./plan.js").then((m) => m.banner($("#mhPlan"), goFn)).catch((e) => console.warn(e));   // D81
  view.onclick = onClick;
  await load();
  let wait = 0;
  const off = onChange((w) => { if (["jobs", "agent", "pending", "proposals", "changes", "contest", "results", "cv", "wake"].includes(w) && $("#mhBody")) { clearTimeout(wait); wait = setTimeout(load, 800); } });
  const timer = setInterval(() => { if ($("#mhBody") && !document.hidden) load(); }, 120000);
  return () => { off(); clearInterval(timer); clearTimeout(wait); view.onclick = null; };
}

async function load() {
  const t = ++tok, today = vnToday(), me = S.me?.staff_id;
  const from = new Date(`${today}T00:00:00+07:00`).toISOString(), to = new Date(`${addDays(today, 1)}T00:00:00+07:00`).toISOString();
  const store = !isHidden("store");
  try {
    await loadTypes();
    const [jt, jo, sh, bi, ct, ag, hot, prop, chg, cm, mine, push] = await Promise.all([
      sb.from("jobs").select("*").gte("due_at", from).lt("due_at", to).limit(1000),
      sb.from("jobs").select("*").eq("status", "todo").lt("due_at", new Date().toISOString()).gte("due_at", new Date(Date.parse(from) - 2 * 864e5).toISOString()).order("due_at", { ascending: false }).limit(500),
      sb.from("shifts").select("staff_id,slots").eq("d", today),
      store ? loadBi(null, 35).catch(() => null) : null,
      store ? sb.from("store_contest").select("name,type,actual,target,rate_month,forecast,branch,updated_at") : { data: [] },
      sb.from("agent_items").select("id,kind,title,staff_id,needs_decision,urgent").eq("status", "open").eq("needs_decision", true).limit(100),
      sb.from("hot_bonuses").select("id").eq("status", "Chờ duyệt").limit(100),
      sb.from("extra_proposals").select("id").eq("status", "Chờ duyệt").limit(100),
      sb.from("change_requests").select("id").eq("status", "pending").limit(100),
      sb.from("commitments").select("*").not("req", "is", null).is("achieved_at", null).eq("status", "committed").order("req_at").limit(50),
      me ? sb.from("jobs").select("*").eq("staff_id", me).eq("status", "todo").gte("due_at", new Date(Date.now() - 3 * 864e5).toISOString()).lt("due_at", to).order("due_at").limit(20) : { data: [] },
      pushSt ?? pushState().catch(() => "unsupported"),
    ]);
    if (t !== tok || !$("#mhBody")) return;
    if (jt.error) throw jt.error;
    pushSt = push;
    const seen = (l) => (l || []).filter((j) => staffById(j.staff_id) && !j.excused);
    D = { day: seen(jt.data), over: seen(jo.data).filter((j) => stateOf(j) === "over"), shift: (sh.data || []).filter((x) => x.slots?.length && staffById(x.staff_id)).length,
      bi, ct: ct.data || [], agent: ag.data || [], ql: (hot.data?.length || 0) + (prop.data?.length || 0) + (chg.data?.length || 0), cm: (cm.data || []).filter((r) => staffById(r.staff_id)), mine: mine.data || [] };
    draw();
    const unseen = D.mine.filter((j) => !j.seen_at).map((j) => j.id);
    if (unseen.length && !S.me?.viewAs && document.visibilityState === "visible") rpc("job_seen", { p_ids: unseen }).catch(() => {});
  } catch (e) { if (t === tok && $("#mhBody") && !D) $("#mhBody").innerHTML = `<div class="banner bad"><div>${esc(errMsg(e))}</div></div>`; }
}

const head = (title, right = "") => `<div class="mh-h"><h2>${title}</h2>${right}</div>`;
const link = (label, tool) => `<button type="button" class="mh-link" data-tool="${tool}">${label} ›</button>`;

function kpiHtml() {
  const done = D.day.filter((j) => j.status === "done").length, wait = D.agent.length + D.ql + D.cm.length;
  const k = (n, label, cls, tool) => `<button type="button" class="mh-k ${cls}" data-tool="${tool}"><b>${n}</b><small>${label}</small></button>`;
  return `<div class="mh-kpi">${k(D.over.length, "việc quá hạn", D.over.length ? "bad" : "", "board")}${k(wait, "chờ duyệt", wait ? "warn" : "", "duyet")}${k(`${done}/${D.day.length}`, "việc xong hôm nay", "", "overview")}</div>`;
}

function revHtml() {
  if (isHidden("store")) return "";
  const bi = D.bi, col = (name, p) => {
    if (!p) return `<div class="mh-store"><div class="mh-line"><b>${name}</b></div><small>Chưa có số BI</small></div>`;
    const fc = p.fcPct ?? 0, g = revGoal(), gap = p.target ? gapTo(p.actual, p.target, g) : 0;
    return `<div class="mh-store"><div class="mh-line"><b>${name}</b><span class="mh-tag ${tone(fc, g)}">DK ${pctTxt(p.fcPct)}</span></div>
      <div class="mh-big"><b>${money(p.actual)}</b> <small>/ ${money(p.target)} tr</small></div>
      <div class="mh-bar ${tone(fc, g)}"><i style="width:${Math.min(100, ((p.pct ?? 0) * 100) / g)}%"></i></div>
      <small>${gap ? `Đạt ${pctTxt(p.pct)} · đích ${g}%: cần <b>${money(gap / Math.max(1, p.left || 1))} tr</b>/ngày` : p.target ? `✅ Đã về đích ${g}%` : "Chưa có target"}</small></div>`;
  };
  const T = bi?.total;
  return `${head("💰 Doanh thu siêu thị", `<span class="row" style="gap:14px"><button type="button" class="mh-link" data-bi>📤 Tải ảnh BI</button>${link("Chi tiết", "store")}</span>`)}
    ${bi ? dayHtml(bi) : ""}
    <div class="card mh-card">${bi?.total ? `<div class="mh-stores">${col("TGDĐ", bi.rev.TGD)}${col("Topzone", bi.rev.AAR)}</div>
      <div class="mh-line mh-total"><span>Toàn siêu thị <b>${money(T.actual)}</b> / ${money(T.target)} tr</span><span>dự kiến <b class="${(T.fcPct ?? 0) >= revGoal() ? "pos" : "neg"}">${pctTxt(T.fcPct)}</b>${revGoal() > 100 ? ` / đích ${revGoal()}%` : ""}</span></div>
      <small class="muted">Số tới hết ${bi.through ? dm(bi.through) : "?"} · cập nhật ${hhmm(bi.revAt)}${T.left !== null ? ` · còn ${T.left} ngày` : ""}</small>`
    : `<div class="empty small">Chưa có số doanh thu từ BI. Bấm “📤 Tải ảnh BI”.</div>`}</div>`;
}

function contestHtml() {
  if (isHidden("store")) return "";
  const branches = [["TỔNG", "Tổng"], ["TGD", "TGDĐ"], ["AAR", "Topzone"]].filter(([b]) => D.ct.some((r) => r.branch === b));
  if (!branches.length) return `${head("🏁 Thi đua", link("Xem", "store"))}<div class="card mh-card"><div class="empty small">Chưa có số liệu thi đua.</div></div>`;
  const cur = branches.some(([b]) => b === br) ? br : branches[0][0];
  const f = (r) => Number(r.forecast) || 0, rel = (r) => f(r) / goalOf(r.name), all = D.ct.filter((r) => r.branch === cur).sort((a, b) => rel(a) - rel(b));
  const done = all.filter((r) => f(r) >= 100).length, hit = all.filter((r) => f(r) >= goalOf(r.name)).length, G = goalCfg().pct;
  const left = D.bi?.days?.left || 1, list = ctAll ? all : all.slice(0, 4);
  const row = (r) => { const g = goalOf(r.name), gap = gapTo(r.actual, r.target, g), sl = r.type === "SỐ LƯỢNG";
    return `<div class="mh-ct"><span class="mh-ctn"><b>${esc(r.name)}</b><span class="mh-bar ${tone(f(r), g)}"><i style="width:${Math.max(2, Math.min(100, (f(r) * 100) / g))}%"></i></span></span>
      <b class="mh-ctp">${fmt(f(r), 0)}%</b><span class="mh-ctg">${gap ? `thiếu <b>${fmt(gap, sl ? 0 : 1)}</b><br>${fmt(gap / left, gap / left < 0.1 ? 2 : 1)}/ngày` : "🚩 về đích"}</span></div>`; };
  const at = all.map((r) => r.updated_at).filter(Boolean).sort().pop();
  return `${head(`🏁 Thi đua · về số ${done}/${all.length} môn`, link("Tất cả", "store"))}
    <div class="card mh-card">${branches.length > 1 ? `<div class="seg mh-seg">${branches.map(([b, l]) => `<button type="button" data-br="${b}" class="${b === cur ? "on" : ""}">${l}</button>`).join("")}</div>` : ""}
      <div class="mh-line"><span class="mh-goal">🚩 Mục tiêu chung <b>${G}%</b> · ${hit}/${all.length} môn tới đích</span>${S.me?.role === "owner" ? `<button type="button" class="mh-link" data-goal>Đổi ›</button>` : ""}</div>
      <small class="muted">Môn yếu xếp trước · % là dự báo cuối tháng · thiếu tính tới đích${at ? ` · cập nhật ${hhmm(at)}` : ""}</small>
      ${list.map(row).join("")}
      <div class="row" style="gap:8px">${all.length > 4 ? `<button type="button" class="btn small grow" data-ctall>${ctAll ? "Thu gọn" : `Xem đủ ${all.length} môn`}</button>` : ""}<button type="button" class="btn small primary grow" data-tool="commit">🎯 Mở cam kết cho môn yếu</button></div></div>`;
}

const item = (ic, title, sub, buttons, attr = "") => `<div class="mh-item" ${attr}><span class="mh-ic">${ic}</span><span class="mh-it"><b>${title}</b><small>${sub}</small></span><span class="mh-btns">${buttons}</span></div>`;

function overByStaff() {
  const m = new Map();
  for (const j of D.over) { if (!m.has(j.staff_id)) m.set(j.staff_id, []); m.get(j.staff_id).push(j); }
  return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
}

function actionHtml() {
  const rows = [], nm = (id) => esc(shortName(staffById(id)?.name || id));
  for (const r of D.cm.slice(0, 3)) rows.push(item("↔", `${nm(r.staff_id)} xin sửa cam kết`, `${esc(r.item)}: ${esc(r.target_pct)}% → ${esc(r.req.target)}% · ${esc(r.req.reason || "")}`,
    `<button type="button" class="btn small primary" data-cm="${r.id}" data-ok="1">Duyệt</button><button type="button" class="btn small" data-cm="${r.id}" data-ok="0" aria-label="Không duyệt">✕</button>`));
  const over = overByStaff();
  for (const [sid, l] of over.slice(0, 4)) {
    const old = l.reduce((a, j) => (j.due_at < a.due_at ? j : a)), late = Math.max(1, Math.round((Date.now() - Date.parse(old.due_at)) / 60000));
    rows.push(item("⏰", `${nm(sid)} · ${l.length > 1 ? `${l.length} việc quá hạn` : esc(l[0].title)}`, l.length > 1 ? esc(l.slice(0, 2).map((j) => j.title).join(" · ")) : `trễ ${esc(minsTxt(late))}`,
      `<button type="button" class="btn small" data-nudge="${esc(sid)}">🔔 Nhắc</button>`, `data-over="${esc(sid)}"`));
  }
  if (over.length > 4) rows.push(item("👥", `Còn ${over.length - 4} người khác có việc quá hạn`, "", `<button type="button" class="btn small" data-tool="board">Xem</button>`));
  if (D.agent.length) rows.push(item("📥", `${D.agent.length} mục Trợ lý chờ quyết`, esc(D.agent.slice(0, 2).map((a) => ((a.kind === "shift_fix" || a.kind === "busy_ok") && staffById(a.staff_id) ? shortName(staffById(a.staff_id).name) + ": " : "") + a.title).join(" · ")), `<button type="button" class="btn small" data-tool="duyet">Mở</button>`));
  if (D.ql) rows.push(item("⭐", `${D.ql} thưởng / sửa báo cáo chờ duyệt`, "thưởng nóng · bán thêm · sửa sau giờ chốt", `<button type="button" class="btn small" data-tool="duyet">Mở</button>`));
  const nudgeAll = over.length > 1 ? `<button type="button" class="btn small primary" data-nudge="*">🔔 Nhắc cả ${over.length}</button>` : link("Duyệt", "duyet");
  return `${head("⚡ Cần xử lý ngay", nudgeAll)}<div class="card mh-card">${rows.join("") || `<div class="empty small">✅ Không có việc quá hạn hay mục chờ duyệt.</div>`}</div>`;
}

function mineHtml() {
  if (!S.me?.staff_id) return "";
  const l = D.mine, today = vnToday();
  const show = [...l].sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at)).slice(0, 3);
  return `${head(`🙋 Việc của tôi${l.length ? ` · còn ${l.length}` : ""}`, link("Xem tất cả", "mine"))}
    <div class="jb-list">${show.length ? show.map((j) => jobCard(j, { today })).join("") : `<div class="empty small">✅ Bạn không còn việc cần nộp hôm nay.</div>`}</div>`;
}

function pushHtml() {
  if (!["off", "denied", "ios-install"].includes(pushSt) || S.me?.viewAs) return "";
  try { if (localStorage.getItem("thidua-v2-push-hide") === vnToday()) return ""; } catch { /* bỏ qua */ }
  return `<div class="banner info"><div class="grow"><b>🔔 Bật thông báo trên máy này</b><br><span class="small">${pushSt === "off" ? "Nhận yêu cầu duyệt, cảnh báo trễ trên màn hình khoá." : pushSt === "denied" ? "Trình duyệt đang chặn: vào cài đặt trình duyệt → Thông báo → cho phép." : "iPhone: Chia sẻ → Thêm vào MH chính, rồi mở từ biểu tượng mới."}</span></div>
    <div class="row">${pushSt === "off" ? `<button type="button" class="btn primary small" data-push="on">Bật</button>` : ""}<button type="button" class="btn ghost small" data-push="hide">Để sau</button></div></div>`;
}

function draw() {
  const body = $("#mhBody"); if (!body || !D) return;
  $("#mhSub").textContent = `${dow(vnToday())} ${dmy(vnToday())}${D.shift ? ` · ${D.shift} người có ca hôm nay` : ""}`;
  body.innerHTML = `${pushHtml()}${kpiHtml()}
    <div class="mh-cols"><div class="mh-col">${revHtml()}${contestHtml()}</div>
    <div class="mh-col">${actionHtml()}${mineHtml()}
      ${head("📌 Công cụ ghim", `<button type="button" class="mh-link" data-pins>Sửa ›</button>`)}
      <div class="mg-grid">${pins().map(tile).join("")}</div></div></div>
    ${isHidden("store") ? "" : `<div id="mhBi"></div>`}`;
  const slot = $("#mhBi");
  if (slot) {   // D53: giữ nguyên thẻ tải ảnh BI khi trang vẽ lại
    if (!biCard) { biCard = document.createElement("div"); import("../bi-quick.js").then((m) => m.biQuickCard(biCard, () => load())).catch(() => {}); }
    slot.replaceWith(biCard); biCard.id = "mhBi";
  }
}

async function nudge(btn, sid) {
  const groups = overByStaff().filter(([id]) => sid === "*" || id === sid);
  if (!groups.length) return;
  btn.disabled = true;
  let ok = 0, last = "";
  for (const [id, l] of groups) {
    try { const r = await callFn("push", { mode: "send", ids: [id], title: `⚠️ ${l.length} việc quá hạn`, body: l.slice(0, 4).map((j) => "• " + j.title).join("\n") + "\nMở tool để nộp ảnh", tag: "jobs-over", jobs: l.map((j) => j.id) }); ok++; last = r.message; }
    catch (x) { last = errMsg(x); }
  }
  toast(groups.length > 1 ? `Đã gửi nhắc ${ok}/${groups.length} người` : last, 4500);
  if (ok) btn.textContent = "✓ Đã nhắc"; else btn.disabled = false;
}

async function onClick(e) {
  if (e.target.closest("[data-find]")) return openSearch();
  if (e.target.closest("[data-pins]")) return editPins(draw);
  if (e.target.closest("[data-goal]")) { if (await editGoal()) draw(); return; }
  if (e.target.closest("[data-bi]")) return $("#mhBi")?.scrollIntoView({ behavior: "smooth", block: "start" });
  const t = e.target.closest("[data-tool]"); if (t) return runTool(t.dataset.tool, goFn);
  const b = e.target.closest("[data-br]");
  if (b) { br = b.dataset.br; try { localStorage.setItem("thidua-v2-home-br", br); } catch { /* bỏ qua */ } return draw(); }
  if (e.target.closest("[data-ctall]")) { ctAll = !ctAll; return draw(); }
  const n = e.target.closest("[data-nudge]"); if (n) return nudge(n, n.dataset.nudge);
  const c = e.target.closest("[data-cm]");
  if (c) {
    const yes = c.dataset.ok === "1"; c.disabled = true;
    try { const r = await rpc("commit_request_decide", { p_id: Number(c.dataset.cm), p_ok: yes, p_note: "" }); toast("✅ " + r.message, 4000); loadPending(); load(); }
    catch (x) { toast(errMsg(x), 6000); c.disabled = false; }
    return;
  }
  const j = e.target.closest("[data-job]");
  if (j) { const job = D?.mine.find((x) => String(x.id) === j.dataset.job); if (job && (await openSubmit(job))) load(); return; }
  const o = e.target.closest("[data-over]");
  if (o) { const l = overByStaff().find(([id]) => id === o.dataset.over)?.[1]; if (!l) return; if (l.length > 1) return runTool("board", goFn); if (await openManage(l[0])) load(); return; }
  const p = e.target.closest("[data-push]");
  if (p) {
    if (p.dataset.push === "hide") { try { localStorage.setItem("thidua-v2-push-hide", vnToday()); } catch { /* bỏ qua */ } return draw(); }
    p.disabled = true;
    try { await enablePush(); pushSt = "on"; toast("Đã bật thông báo — có thông báo thử gửi tới máy này", 4000); draw(); } catch (x) { toast(errMsg(x), 6000); p.disabled = false; }
  }
}
