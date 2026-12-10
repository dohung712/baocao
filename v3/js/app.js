// Khởi động ứng dụng: đăng nhập, điều hướng, đồng bộ
import { $, esc, toast, modal, enableAutoSort, dmy, vnToday } from "../../v2/js/ui.js";
import { initHelp, helpOn, setHelp } from "../../v2/js/help.js";
import { renderReminders } from "../../v2/js/reminders.js";
import { sb, S, rpc, loadMe, loadAll, startRealtime, stopRealtime, onLive, onChange, isManager, roleLabel, errMsg, setting, SUPABASE_URL, staffEmail, isHidden } from "../../v2/js/store.js";
import * as rankhub from "../../v2/js/pages/rankhub.js";
import * as guideTrack from "../../v2/js/guide-track.js";
import { roleName } from "../../v2/js/roles.js";
import { initGuard } from "../../v2/js/guard.js";
import { initSnap } from "../../v2/js/snap.js";
import { applyLayout, initLayoutBtn } from "../../v2/js/layout.js";
import { initHide } from "../../v2/js/hidemode.js";
import { initAvatars } from "../../v2/js/avatar.js";
import { initTicker } from "../../v2/js/ticker.js";
applyLayout();   // D18: giao diện laptop trên điện thoại (nếu đã chọn)
import { registerSW, pushState, enablePush } from "../../v2/js/push.js";
import { setViewAs } from "../../v2/js/viewas.js";
import { initSearch } from "../../v2/js/search.js";   // D45 🔎 tìm kiếm
import { initQuick } from "../../v2/js/quick.js";
import { recordUse, byUsage, useCounts } from "./usage.js";
import { applyTheme, openThemes } from "../../v2/js/theme.js";   // 07/12/2026 dùng chung giao diện v2
import { initNotif } from "../../v2/js/notif.js";   // D50 🔔 hộp thông báo   // D46 📥 dán nhanh · 💵 quỹ nhập nhanh

// D55: trang nào mở mới tải file của trang đó (mở tool nhanh hơn)
const lazy = (load) => ({ render: async (...a) => (await load()).render(...a) });const report = lazy(() => import("../../v2/js/pages/report.js"));
const historyPage = lazy(() => import("../../v2/js/pages/history.js"));
const store = lazy(() => import("../../v2/js/pages/store.js"));
const admin = lazy(() => import("../../v2/js/pages/admin.js"));
const cv = lazy(() => import("../../v2/js/pages/cv.js"));
const rules = lazy(() => import("../../v2/js/pages/rules.js"));
const assistant = lazy(() => import("../../v2/js/pages/assistant.js"));
const today = lazy(() => import("../../v2/js/pages/today.js"));
const jobs = lazy(() => import("../../v2/js/pages/jobs.js"));
const duyet = lazy(() => import("../../v2/js/pages/duyet.js"));
const advisor = lazy(() => import("../../v2/js/pages/advisor.js"));
const guide = lazy(() => import("../../v2/js/pages/guide.js"));
const top1 = lazy(() => import("../../v2/js/pages/top1.js"));
const aiHub = lazy(() => import("../../v2/js/pages/ai.js"));
const qlwork = lazy(() => import("../../v2/js/pages/qlwork.js"));

// Menu gọn (23/11/2026): chức năng chính trên menu, phần còn lại trong "☰ Thêm".
// tab: hiện ở thanh dưới (điện thoại) · more: chỉ nằm trong ☰ Thêm · nav: có liệt kê không (vẫn mở được bằng địa chỉ / nút)
// alias: trang con của trang khác (Xếp hạng gộp Điểm · Sao · Của tôi) · ok: điều kiện mở thay cho Ẩn trang theo id
const hubOk = rankhub.anyOpen;
const superApp = lazy(() => import("./pages/super.js"));
const fanpage = lazy(() => import("./pages/fanpage.js"));
const performance = lazy(() => import("./pages/performance.js"));
const qlHome = lazy(() => import("./pages/qlhome.js"));
const qlCv = lazy(() => import("./pages/qlcv.js"));
const qlDay = lazy(() => import("./pages/qlday.js"));
const qlRev = lazy(() => import("./pages/qlrevenue.js"));
const plan = lazy(() => import("../../v2/js/pages/plan.js"));   // 06/12/2026: 🎯 Kế hoạch + nhắc việc QL (dùng chung với v2)
const toolCatalog = lazy(() => import("./pages/tools.js"));
const TOOL_GROUP = {
  store: "Kinh doanh", qlwork: "Công việc",
  ai: "AI", assistant: "AI", advisor: "AI", top1: "AI",
  guide: "Tài liệu", rules: "Tài liệu",
};
const PAGES = [
  { id: "home", icon: "🏠", label: "Hôm nay", mod: qlHome, manager: true, tab: true, ok: () => true },   // 08/12/2026: gộp Tổng quan + Nhắc việc + Chờ duyệt
  { id: "qlday", icon: "🔔", label: "Nhắc việc", mod: qlDay, manager: true, ok: () => true, alias: true },   // nằm trong 🏠 Hôm nay; giữ đường dẫn cũ #qlday
  { id: "qlcv", icon: "🗂️", label: "CV Quản Lý", mod: qlCv, manager: true, tab: true, ok: () => true },
  { id: "qlrev", icon: "💰", label: "Doanh thu", mod: qlRev, manager: true, tab: true, ok: () => true },
  { id: "super", icon: "⚡", label: "Điều hành chi tiết", mod: superApp, manager: true, more: true, ok: () => true },
  { id: "plan", icon: "🎯", label: "Kế hoạch", mod: plan, manager: true, more: true, ok: () => true },
  { id: "today", icon: "🏠", label: "Hôm nay", mod: today, tab: () => !isManager() },
  { id: "report", icon: "📝", label: "Báo cáo", mod: report, tab: () => !isManager() },
  { id: "jobs", icon: "📋", label: "Giao việc", mod: jobs, manager: true, tab: true },
  { id: "performance", icon: "📈", label: "Hiệu quả công việc", mod: performance, manager: true, ok: () => true },
  { id: "fanpage", icon: "📣", label: "Fanpage", mod: fanpage, manager: true, ok: () => true },
  { id: "duyet", icon: "📥", label: "Duyệt", mod: duyet, manager: true },
  { id: "advisor", icon: "🧠", label: "Cố vấn", mod: advisor, manager: true, tab: false },
  { id: "score", icon: "🏅", label: "Xếp hạng", mod: { render: rankhub.make("score") }, tab: () => !isManager(), ok: hubOk, group: ["ranking", "me", "commit", "race"] },
  { id: "store", icon: "🏢", label: "Siêu thị", mod: store, tab: () => !isManager() },
  { id: "admin", icon: "⚙️", label: "Quản lý", mod: admin, manager: true },
  { id: "cv", icon: "🗂️", label: "CV", mod: cv, more: true, nav: () => false },   // D46: bỏ khỏi menu (trùng) — QL dùng 📋 Giao việc → 🗂️ CV, NV dùng ô ở 🏠 Hôm nay
  { id: "history", icon: "🕒", label: "Báo cáo đã nộp", mod: historyPage, more: true, nav: () => isManager() },
  { id: "assistant", icon: "💬", label: "Hỏi đáp với AI", mod: assistant, more: true },
  { id: "commit", icon: "🎯", label: "Cam kết", mod: { render: rankhub.make("commit") }, ok: hubOk, alias: true },   // 30/11/2026: nằm trong 🏅 Xếp hạng
  { id: "race", icon: "🏁", label: "Agent Thi Đua", mod: { render: rankhub.make("race") }, ok: hubOk, alias: true },   // D43: nằm trong 🏅 Xếp hạng
  { id: "qlwork", icon: "🗂️", label: "Tài liệu triển khai", mod: qlwork, manager: true, more: true, ok: () => true },
  { id: "ai", icon: "🤖", label: "Trung tâm AI", mod: aiHub, more: true, ok: () => true },
  { id: "top1", icon: "🏆", label: "Bản tin Top 1", mod: top1, more: true, ok: () => true },
  { id: "guide", icon: "📖", label: "Hướng dẫn", mod: guide, more: true, ok: () => true },
  { id: "rules", icon: "📜", label: "Quy định", mod: rules, more: true },
  { id: "tools", icon: "🧰", label: "Công cụ", mod: toolCatalog, ok: () => true },
  { id: "ranking", icon: "⭐", label: "BXH sao", mod: { render: rankhub.make("ranking") }, ok: hubOk, alias: true },
  { id: "me", icon: "👤", label: "Của tôi", mod: { render: rankhub.make("me") }, ok: hubOk, alias: true },
];
const eligible = () => PAGES.filter((p) => (!p.manager || isManager()) && (p.ok ? p.ok() : !isHidden(p.id)));
let toolRows = new Map();
const allowed = () => eligible().filter(p => toolRows.get(p.id)?.state !== "archived");
const listed = p => !p.alias && !TOOL_GROUP[p.id] && (!p.nav || p.nav() || p.id === current);
let current = null, cleanup = null, navToken = 0;

function show(id) { for (const x of ["boot", "login", "app"]) $("#" + x).hidden = x !== id; }

async function refreshTools() {
  const rows = await rpc("v3_tools_list");
  if (!Array.isArray(rows) || !rows.length) throw new Error("Chưa tải được danh mục công cụ.");
  toolRows = new Map(rows.map(row => [row.tool_id, row]));
  if (S.me) renderNav();
  return toolRows;
}

function pendingCount() { return (S.pending.proposals || 0) + (S.pending.changes || 0) + (S.pending.hot || 0) + (S.pending.agent || 0); }
const MGR_LABEL = {};   // QL: thanh dưới = Tổng quan · Nhắc việc · Giao việc · Doanh thu · Thi đua
const lbl = (p) => (isManager() && MGR_LABEL[p.id]) || p.label;
const who = () => S.me?.email || "";
const isTab = (p) => (typeof p.tab === "function" ? p.tab() : !!p.tab);
function renderNav() {
  const pages = allowed().filter(listed);
  const on = (p) => current === p.id || (p.group || []).includes(current);
  const reviewCount = isManager() ? eligible().filter(p => toolRows.get(p.id)?.needs_review).length : 0;
  const badgeOf = (p) => {
    const count = p.id === "duyet" ? pendingCount() : p.id === "tools" ? reviewCount : 0;
    return count ? `<b class="badge">${count}</b>` : "";
  };
  // 07/12/2026: QL máy tính chỉ hiện việc chính (thanh dưới + Duyệt), còn lại vào ☰ Thêm (tự sắp theo mức dùng)
  const mgrMain = (p) => !p.more && (isTab(p) || p.id === "duyet");
  const main = pages.filter((p) => (isManager() ? mgrMain(p) : !p.more)), extra = pages.filter((p) => !main.includes(p));
  const tabs = main.filter(isTab), sheet = byUsage([...main.filter((p) => !isTab(p)), ...extra], who());
  // Máy tính: chức năng chính + ☰ Thêm · Điện thoại: thanh dưới + ☰ Thêm (phần còn lại)
  $("#nav").innerHTML = main.map((p) => `<button type="button" data-page="${p.id}" class="${on(p) ? "on" : ""}"${on(p) ? ' aria-current="page"' : ""}><span aria-hidden="true">${p.icon}</span> ${lbl(p)}${badgeOf(p)}</button>`).join("")
    + (extra.length ? `<button type="button" class="nav-more ${extra.some(on) ? "on" : ""}" data-more="1"><span>☰</span> Thêm</button>` : "");
  const moreBadge = pendingCount() && sheet.some((p) => p.id === "duyet") ? `<b class="badge">${pendingCount()}</b>` : "";
  $("#tabbar").innerHTML = tabs.map((p) => `<button type="button" data-page="${p.id}" class="${on(p) ? "on" : ""}"><span>${p.icon}</span>${lbl(p)}${badgeOf(p)}</button>`).join("")
    + (sheet.length ? `<button type="button" id="btnMore" data-more="2" class="${sheet.some(on) ? "on" : ""}"><span>☰</span>Thêm${moreBadge}</button>` : "");
  // 10/12/2026: ☰ Thêm của quản lý chia theo nhóm việc (trong nhóm vẫn xếp theo mức dùng); nhân viên giữ danh sách phẳng
  const MENU_GROUPS = [
    ["🧭 Điều hành", ["duyet", "super", "plan", "performance", "qlwork", "history"]],
    ["🤖 Phân tích & AI", ["advisor", "ai", "assistant", "top1", "fanpage"]],
    ["⚙️ Cấu hình & hướng dẫn", ["admin", "tools", "guide", "rules"]],
  ];
  const sheetBtn = (p) => `<button type="button" data-v="${p.id}"><span>${p.icon}</span>${lbl(p)}${badgeOf(p) ? " " + badgeOf(p) : ""}</button>`;
  const sheetHtml = (list) => {
    if (!isManager()) return `<div class="sheet">${list.map(sheetBtn).join("")}</div>`;
    const used = new Set(), part = (title, ids) => { const l = list.filter((p) => ids ? ids.includes(p.id) : !used.has(p.id)); l.forEach((p) => used.add(p.id)); return l.length ? `<div class="small muted" style="margin:12px 2px 4px"><b>${title}</b></div><div class="sheet">${l.map(sheetBtn).join("")}</div>` : ""; };
    return MENU_GROUPS.map(([t, ids]) => part(t, ids)).join("") + part("Khác", null);
  };
  const openSheet = async (list) => {
    const v = await modal(`<h3>Chức năng khác</h3>${sheetHtml(list)}`);
    if (v) go(v);
  };
  $("#nav").querySelector("[data-more]")?.addEventListener("click", () => openSheet(byUsage(extra, who())));
  $("#btnMore")?.addEventListener("click", () => openSheet(sheet));
}

function renderEmployeeActions(page) {
  const bar = $("#v3EmployeeActions");
  const canReport = allowed().some(({ id }) => id === "report");
  bar.hidden = isManager() || page !== "today" || !canReport;
  if (bar.hidden) return;
  bar.innerHTML = `<div><span>${dmy(vnToday())}</span><h2>Báo cáo cuối ca</h2><p>Nhập doanh thu, thi đua và truyền thông trong ngày.</p></div>
    <button class="btn" type="button" data-page="report">Mở báo cáo <span aria-hidden="true">→</span></button>`;
}

async function go(id, params = {}) {
  if (toolRows.get(id)?.state === "archived") {
    toast("Công cụ đang được gỡ khỏi V3.");
    id = "tools";
  }
  const page = allowed().find((p) => p.id === id) || allowed()[0] || PAGES[0];
  if (cleanup) { try { cleanup(); } catch { /* bỏ qua */ } cleanup = null; }
  current = page.id;
  if (isManager() && page.id !== "home") recordUse(who(), page.id);
  if (location.hash.slice(1).split("?")[0] !== page.id) history_replace(page.id);
  renderNav();
  renderEmployeeActions(page.id);
  const view = $("#view");
  view.dataset.v3Page = page.id;
  view.onclick = view.onchange = view.oninput = view.onsubmit = null;
  view.innerHTML = `<div class="empty"><div class="spinner" style="margin:0 auto 8px"></div>Đang tải…</div>`;
  const token = ++navToken;
  try {
    const ctx = { go, refreshTools, shortcuts: (n = 8) => { const c = useCounts(who()); return byUsage(allowed().filter((p) => !p.alias && p.id !== "home" && !TOOL_GROUP[p.id] && p.id !== "tools"), who()).slice(0, n).map((p) => ({ id: p.id, icon: p.icon, label: lbl(p), used: c[p.id] || 0 })); }, toolEntries: () => eligible().filter(p => TOOL_GROUP[p.id])
      .map(p => ({ id: p.id, icon: p.icon, label: p.label, group: TOOL_GROUP[p.id], ...toolRows.get(p.id) })) };
    const c = (await page.mod.render(view, params, ctx)) || null;
    if (token !== navToken) { try { c?.(); } catch { /* bỏ qua */ } return; } // đã chuyển trang khác trong lúc tải
    cleanup = c;
    if (TOOL_GROUP[page.id]) rpc("v3_tool_open", { p_tool: page.id }).then(() => {
      if (toolRows.get(page.id)?.needs_review) return refreshTools();
    }).catch(() => {});
    guideTrack.visit(page.id);   // D16: bước nhập môn "mở trang …"
  } catch (e) {
    if (token !== navToken) return;
    console.error(e);
    // vừa có bản mới (file cũ / mới lệch nhau) → tự tải lại trang 1 lần
    if (/dynamically imported module|Importing a module script|does not provide an export/i.test(String(e?.message))) {
      let last = 0; try { last = Number(sessionStorage.getItem("v2-reload")) || 0; } catch { /* bỏ qua */ }
      if (navigator.onLine !== false && Date.now() - last > 60000) { try { sessionStorage.setItem("v2-reload", String(Date.now())); } catch { /* bỏ qua */ } return location.reload(); }
    }
    view.innerHTML = `<div class="banner bad"><div><b>Không tải được trang</b>${esc(errMsg(e))}</div></div>`;
  }
  window.scrollTo(0, 0);
}
function history_replace(id) { try { history.replaceState(null, "", "#" + id); } catch { location.hash = id; } }

// Nhắc việc theo lịch đăng ký (vệ sinh) — gắn sự kiện 1 lần
let remBound = false;
function remind() {
  const rem = () => renderReminders(go).catch(() => {});
  rem(); if (remBound) return; remBound = true;
  onChange((w) => { if (w === "cv") rem(); }); document.addEventListener("remind:refresh", rem);
}

// 07/12/2026: 🔔 Bật thông báo trên máy này (V3 chưa có nút → máy cài Super 351 không đăng ký nhận thông báo được)
const PUSH_HIDE = "v3-push-hide";
async function renderPushBanner() {
  const box = $("#v3Push"); if (!box) return;
  let st = "unsupported";
  try { st = await pushState(); } catch { /* bỏ qua */ }
  let hidden = false; try { hidden = localStorage.getItem(PUSH_HIDE) === vnToday(); } catch { /* bỏ qua */ }
  if (!["off", "denied", "ios-install"].includes(st) || S.me?.viewAs || hidden) { box.hidden = true; box.innerHTML = ""; return; }
  const msg = st === "off" ? "Nhận việc mới, nhắc hạn, yêu cầu duyệt ngay trên màn hình khoá."
    : st === "denied" ? "Máy đang chặn: vào Cài đặt → Ứng dụng → Super 351 (hoặc Chrome) → Thông báo → Cho phép, rồi mở lại app."
    : "iPhone: bấm Chia sẻ → Thêm vào MH chính, mở từ biểu tượng mới rồi bật thông báo.";
  box.innerHTML = `<div class="banner info"><div class="grow"><b>🔔 Bật thông báo trên máy này</b><br><span class="small">${msg}</span></div>
    <div class="row">${st === "off" ? `<button type="button" class="btn primary small" data-push="on">Bật</button>` : ""}<button type="button" class="btn ghost small" data-push="hide">Để sau</button></div></div>`;
  box.hidden = false;
  box.onclick = async (e) => {
    const b = e.target.closest("[data-push]"); if (!b) return;
    if (b.dataset.push === "hide") { try { localStorage.setItem(PUSH_HIDE, vnToday()); } catch { /* bỏ qua */ } box.hidden = true; return; }
    b.disabled = true;
    try { await enablePush(); toast("Đã bật thông báo — có thông báo thử gửi tới máy này", 4000); box.hidden = true; }
    catch (x) { toast(errMsg(x), 6000); b.disabled = false; }
  };
}

async function enterApp() {
  show("boot");
  try {
    const me = await loadMe();
    if (!me) {
      show("login");
      $("#loginMsg").className = "msg err";
      $("#loginMsg").innerHTML = `Tài khoản <b>${esc(S.user?.email || "")}</b> chưa được cấp quyền. Nhờ chủ quản thêm email này trong <i>Quản lý → Phân quyền</i>. <a href="#" id="lnkOut">Đăng xuất</a>`;
      $("#lnkOut").onclick = (e) => { e.preventDefault(); sb.auth.signOut().then(() => location.reload()); };
      return;
    }
    await loadAll();
    await refreshTools().catch(() => {});
  } catch (e) { show("login"); $("#loginMsg").className = "msg err"; $("#loginMsg").textContent = errMsg(e); return; }
  $("#storeName").textContent = setting("STORE_NAME", "");
  applyTheme();
  $("#btnMe").textContent = S.me.viewAs ? `👁️ ${roleLabel(S.me.role)} · ${S.me.role === "employee" ? (S.allStaff || []).find((s) => s.id === S.me.staff_id)?.name || S.me.staff_id : (S.me.stores || []).join(", ")}` : `👤 ${S.me.email.split("@")[0]} · ${roleName(S.me)}`;
  show("app");
  initSearch(() => allowed().filter(p => listed(p) || (TOOL_GROUP[p.id] && toolRows.get(p.id)?.state !== "hidden")), go);
  initQuick(go);   // D46
  initNotif();   // D50 🔔
  seenPing();   // D56 💤
  renderViewAs();
  initGuard(); initSnap(); initLayoutBtn();   // D18: bảo mật NV · 📸 chụp trang (QL/Admin) · 📱/💻
  initHide(PAGES.filter(p => p.id !== "tools" && !TOOL_GROUP[p.id]).map((p) => ({ id: p.id, label: p.label })));
  initAvatars();   // D21: 🙂 avatar cạnh tên NV
  initTicker();   // D23: 📢 chữ chạy đầu trang   // D20: 🙈 chế độ ẩn (Admin) · NV: tab / mục bị ẩn biến mất
  startRealtime();
  registerSW();   // nhận thông báo đẩy (sw.js) — không lưu đệm trang
  renderPushBanner();   // 🔔 nút bật thông báo (cũng tự ghi lại máy đã đăng ký khi đổi tài khoản)
  if (S.user?.user_metadata?.must_change) setTimeout(() => setPassword(false, true), 300);
  const id = location.hash.slice(1).split("?")[0] || (isManager() ? "home" : "today");
  go(id);
  remind();
  setTimeout(() => guideTrack.start(go), 1500);   // D16: 🆕 Có gì mới (hiện lại tới khi bấm Đã hiểu)
}

// ---------- Đăng nhập ----------
function loginMsg(text, ok = false) { const m = $("#loginMsg"); m.className = "msg " + (ok ? "ok" : "err"); m.textContent = text; }
$("#fPass").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.submitter; btn.disabled = true; loginMsg("");
  const id = $("#lEmail").value.trim().toLowerCase(), isCode = !id.includes("@");
  const { error } = await sb.auth.signInWithPassword({ email: isCode ? staffEmail(id) : id, password: $("#lPass").value });
  btn.disabled = false;
  if (error) return loginMsg(/Invalid login/i.test(error.message) ? (isCode ? "Sai mã nhân viên hoặc mật khẩu. Quên mật khẩu: nhờ chủ quản đặt lại (Quản lý → Tài khoản NV)." : "Sai email hoặc mật khẩu. Nếu quên mật khẩu, dùng mục bên dưới.") : errMsg(error));
  enterApp();
});
$("#btnOtp").onclick = async () => {
  const email = $("#lEmail").value.trim().toLowerCase();
  if (!email) return loginMsg("Nhập email ở ô phía trên trước.");
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: new URL("../v2/", location.href).href } });
  if (error) return loginMsg(errMsg(error));
  loginMsg("Đã gửi email. Mở email, copy link (hoặc mã) và dán vào ô bên dưới.", true);
};
$("#btnVerify").onclick = async () => {
  const raw = $("#lLink").value.trim(), email = $("#lEmail").value.trim().toLowerCase();
  if (!raw) return loginMsg("Dán link hoặc mã trong email vào ô.");
  let error;
  if (/^\d{6,10}$/.test(raw)) {
    if (!email) return loginMsg("Nhập email ở ô phía trên.");
    ({ error } = await sb.auth.verifyOtp({ email, token: raw, type: "email" }));
  } else {
    let u; try { u = new URL(raw); } catch { return loginMsg("Link không hợp lệ."); }
    const hash = new URLSearchParams(u.hash.slice(1));
    if (hash.get("access_token")) {
      ({ error } = await sb.auth.setSession({ access_token: hash.get("access_token"), refresh_token: hash.get("refresh_token") }));
    } else {
      const th = u.searchParams.get("token_hash") || u.searchParams.get("token");
      const type = u.searchParams.get("type") || "magiclink";
      if (!th) return loginMsg("Không tìm thấy mã trong link.");
      ({ error } = await sb.auth.verifyOtp({ token_hash: th, type: type === "signup" ? "signup" : type === "recovery" ? "recovery" : "email" }));
      if (error && type === "magiclink") ({ error } = await sb.auth.verifyOtp({ token_hash: th, type: "magiclink" }));
    }
  }
  if (error) return loginMsg(/expired|invalid/i.test(error.message) ? "Link/mã đã hết hạn hoặc đã dùng. Gửi email mới." : errMsg(error));
  await enterApp();
  setTimeout(() => setPassword(true), 400);
};

async function setPassword(afterLink = false, forced = false) {
  const v = await modal(`<h3>${forced ? "Đổi mật khẩu lần đầu" : afterLink ? "Đặt mật khẩu để lần sau đăng nhập nhanh" : "Đổi mật khẩu"}</h3>${forced ? `<p class="muted small">Bạn đang dùng mật khẩu ban đầu do quản lý cấp. Hãy đặt mật khẩu riêng.</p>` : ""}
    <form class="stack"><label>Mật khẩu mới (ít nhất 8 ký tự)<input name="p1" type="password" minlength="8" required autocomplete="new-password"></label>
    <label>Nhập lại<input name="p2" type="password" minlength="8" required autocomplete="new-password"></label></form>
    <div class="modal-actions"><button class="btn" data-v="cancel">${afterLink ? "Để sau" : "Huỷ"}</button><button class="btn primary" data-v="submit">Lưu mật khẩu</button></div>`);
  if (!v) { if (forced) toast("Nhớ đổi mật khẩu sớm nhé (bấm tên ở góc trên → Đổi mật khẩu)", 4000); return; }
  if (v.p1 !== v.p2) { toast("Hai lần nhập không khớp"); return setPassword(afterLink, forced); }
  const { error } = await sb.auth.updateUser({ password: v.p1, data: { must_change: false } });
  toast(error ? errMsg(error) : "Đã lưu mật khẩu mới");
}

// ---------- 👁️ Xem như (chủ quản xem thử giao diện NV / QL) ----------
function renderViewAs() {
  let el = $("#viewas");
  const va = S.me?.viewAs;
  if (!va) { el?.remove(); return; }
  if (!el) { el = document.createElement("div"); el.id = "viewas"; el.className = "viewas"; $("#remind").before(el); }
  const name = (S.allStaff || []).find((s) => s.id === S.me.staff_id)?.name || S.me.staff_id;
  el.innerHTML = `<span class="grow">👁️ Đang xem như <b>${va.role === "employee" ? "NHÂN VIÊN " + esc(name) : "QUẢN LÝ " + esc((S.me.stores || []).join(", ") || "(chưa chọn bộ phận)")}</b> · nộp ảnh, báo cáo vẫn ghi thật</span>
    <button class="btn small" type="button" data-va="${va.role === "employee" ? "emp" : "mgr"}">Đổi</button><button class="btn small" type="button" data-va="${va.role === "employee" ? "mgr" : "emp"}">${va.role === "employee" ? "Xem như QL" : "Xem như NV"}</button><button class="btn small primary" type="button" data-va="off">Thoát</button>`;
  el.onclick = (e) => { const b = e.target.closest("[data-va]"); if (b) viewAsAction(b.dataset.va); };
}
async function viewAsAction(kind) {
  const all = (S.allStaff || S.staff).filter((s) => !s.hidden);
  if (kind === "off") { setViewAs(null); location.hash = "today"; return location.reload(); }
  if (kind === "emp") {
    const cur = S.me.viewAs?.role === "employee" ? S.me.staff_id : S.realMe?.staff_id;
    const own = S.realMe?.staff_id, ownOk = all.some((s) => s.id === own);
    const v = await modal(`<h3>👁️ Xem như nhân viên</h3><p class="muted small">Menu, trang 🏠 Hôm nay, CV… hiện đúng như NV đó thấy. Nộp ảnh / báo cáo vẫn ghi thật cho NV đang xem${ownOk ? ` — nên thử bằng mã của chính bạn (${esc(own)})` : own ? `. Mã của bạn (${esc(own)}) đang ẩn trong Nhân sự nên không nhận việc được: muốn thử nộp ảnh thì giao 1 việc thử cho 1 NV rồi xoá sau (xoá việc hoàn sao, ảnh vẫn nằm trong thư mục Drive của NV đó)` : ""}.</p>
      <form class="stack"><label>Nhân viên<select name="staff">${all.map((s) => `<option value="${esc(s.id)}" ${s.id === cur ? "selected" : ""}>${esc(s.name)} · ${esc(s.dept)} · ${esc(s.id)}</option>`).join("")}</select></label></form>
      <div class="modal-actions"><button class="btn" data-v="cancel">Huỷ</button><button class="btn primary" data-v="submit">Xem như NV này</button></div>`);
    if (!v?.staff) return;
    setViewAs({ role: "employee", staff_id: v.staff }); location.hash = "today"; return location.reload();
  }
  if (kind === "mgr") {
    const ds = [...new Set(all.map((s) => s.dept).filter(Boolean))].sort();
    const cur = S.me.viewAs?.role === "manager" ? S.me.stores || [] : ds;
    const v = await modal(`<h3>👁️ Xem như quản lý</h3><p class="muted small">Quản lý chỉ thấy nhân sự và số liệu của bộ phận được giao, không có các mục chỉ dành cho chủ quản (Cài đặt, Tài khoản NV, Phân quyền…).</p>
      <form class="stack"><div class="chips">${ds.map((d, i) => `<label class="chip"><input type="checkbox" name="d${i}" value="${esc(d)}" ${cur.includes(d) ? "checked" : ""}> ${esc(d)}</label>`).join("")}</div></form>
      <div class="modal-actions"><button class="btn" data-v="cancel">Huỷ</button><button class="btn primary" data-v="submit">Xem như QL</button></div>`);
    if (!v) return;
    const stores = Object.values(v).filter(Boolean);
    if (!stores.length) return toast("Chọn ít nhất 1 bộ phận");
    setViewAs({ role: "manager", stores }); location.hash = "today"; return location.reload();
  }
}

document.addEventListener("viewas", (e) => viewAsAction(e.detail));   // nút "Xem thử giao diện" ở trang 🏠 Hôm nay

$("#btnMe").onclick = async () => {
  const real = S.realMe || S.me, ownerTools = real?.role === "owner";
  const v = await modal(`<h3>${esc(S.me.email)}</h3><p class="muted">${roleLabel(real.role)}${S.me.viewAs ? ` · đang xem như <b>${roleLabel(S.me.role)}</b>` : ""}${real.staff_id ? " · Mã NV " + esc(real.staff_id) : ""}${S.me.stores?.length ? " · " + esc(S.me.stores.join(", ")) : ""}</p>
    <div class="stack">${ownerTools ? `<div class="row" style="gap:6px"><button class="btn grow" data-v="va-emp">👁️ Xem như nhân viên</button><button class="btn grow" data-v="va-mgr">👁️ Xem như quản lý</button></div>${S.me.viewAs ? `<button class="btn primary" data-v="va-off">↩️ Về giao diện chủ quản</button>` : ""}` : ""}
    <button class="btn" data-v="theme">🎨 Đổi giao diện</button><button class="btn" data-v="pass">🔑 Đổi mật khẩu</button><button class="btn" data-v="help">💡 Gợi ý tự hiện: ${helpOn() ? "Đang bật — bấm để tắt" : "Đang tắt — bấm để bật"}</button><button class="btn" data-v="old">📱 Mở trang nhân viên</button><button class="btn danger" data-v="out">Đăng xuất</button></div>`);
  if (v && v.startsWith?.("va-")) return viewAsAction(v.slice(3));
  if (v === "theme") openThemes();
  if (v === "pass") setPassword();
  if (v === "help") { setHelp(!helpOn()); toast(helpOn() ? `Đã bật: rê chuột lên một mục ${setting("HELP_DELAY_S", 15)} giây (điện thoại: nhấn giữ) để xem gợi ý` : "Đã tắt gợi ý tự hiện"); }
  if (v === "old") location.href = "../v2/";
  if (v === "out") { stopRealtime(); await sb.auth.signOut(); location.reload(); }
};

// ---------- Điều hướng & đồng bộ ----------
document.addEventListener("click", (e) => { const b = e.target.closest("[data-page]"); if (b) go(b.dataset.page); });
window.addEventListener("hashchange", () => { const id = location.hash.slice(1).split("?")[0]; if (id && id !== current) go(id); });
onLive((ok) => { $("#live").classList.toggle("off", !ok); $("#live em").textContent = ok ? "Trực tuyến" : "Mất kết nối"; });
onChange((what) => { if (what === "pending") renderNav(); if (what === "settings") { applyTheme(); $("#storeName").textContent = setting("STORE_NAME", ""); renderNav(); } });
sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT") { stopRealtime(); show("login"); } });
// D55: quay lại màn hình sau khi rời ≥ 30 giây mới tải lại (chuyển app qua lại nhanh thì thôi)
let hidAt = 0;
// D56 ghi lần mở tool gần nhất (≤ 10 phút / lần) để biết tài khoản nào lâu không dùng
let seenAt = 0;
function seenPing() { if (Date.now() - seenAt < 6e5) return; seenAt = Date.now(); rpc("seen_ping").catch(() => {}); }
document.addEventListener("visibilitychange", () => { if (!document.hidden && S.me) seenPing(); });
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { hidAt = Date.now(); return; }
  if (S.me && hidAt && Date.now() - hidAt >= 30000) {
    loadAll().catch(() => {});
    refreshTools().catch(() => {});
  }
});

enableAutoSort();
initHelp();
(async () => {
  const { data: { session } } = await sb.auth.getSession();
  if (session) enterApp(); else show("login");
  console.info("Thi đua v2 ·", SUPABASE_URL);
})();
