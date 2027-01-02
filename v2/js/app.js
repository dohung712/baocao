// Khởi động ứng dụng: đăng nhập, điều hướng, đồng bộ
import { $, esc, toast, modal, enableAutoSort } from "./ui.js";
import { initHelp, helpOn, setHelp } from "./help.js";
import { renderReminders } from "./reminders.js";
import { sb, S, rpc, loadStart, startRealtime, stopRealtime, onLive, onChange, isManager, roleLabel, errMsg, isNetErr, setting, SUPABASE_URL, SUPABASE_KEY, staffEmail, isHidden } from "./store.js";
import { wake, startWake, pageOpened } from "./wake.js";   // D149 mở lại tool thì tự lấy việc mới, bản mới
import { workBadge, startBadge } from "./work-badge.js";   // D149
import * as rankhub from "./pages/rankhub.js";
import * as guideTrack from "./guide-track.js";
import { roleName } from "./roles.js";
import { initGuard } from "./guard.js";
import { initSnap } from "./snap.js";
import { applyLayout, initLayoutBtn } from "./layout.js";
import { initLock, lockPage, lockText, myLock } from "./staff-lock.js";   // D154
import { initGate, owes, release } from "./media-gate.js";   // D167
import { initWork, workPage, workRelease } from "./work-gate.js";   // D169
import { initHide } from "./hidemode.js";
import { initAvatars } from "./avatar.js";
import { initTicker } from "./ticker.js";
applyLayout();   // D18: giao diện laptop trên điện thoại (nếu đã chọn)
import { registerSW } from "./push.js";
import { setViewAs } from "./viewas.js";
import { applyTheme, openThemes } from "./theme.js";
import { tabIcon } from "./icons.js";
import { enPage, enBadge } from "./en-rule.js";   // D139
import { initSearch } from "./search.js";   // D45 🔎 tìm kiếm
import { initTools, runTool, toolOn, pins, tile, editPins } from "./tools.js";   // D74 🧰
import { initQuick } from "./quick.js";
import { initNotif } from "./notif.js";   // D50 🔔 hộp thông báo   // D46 📥 dán nhanh · 💵 quỹ nhập nhanh

// D55: trang nào mở mới tải file của trang đó (mở tool nhanh hơn)
// D141: file của trang cũ tải xong muộn (đã bấm sang tab khác) thì thôi, không vẽ đè lên trang đang mở
const fresh = async (load, run) => { const t = navToken, m = await load; return t === navToken ? run(m) : null; };
const lazy = (load) => ({ render: (...a) => fresh(load(), (m) => m.render(...a)) });
const report = lazy(() => import("./pages/report.js"));
const historyPage = lazy(() => import("./pages/history.js"));
const store = lazy(() => import("./pages/store.js"));
const admin = lazy(() => import("./pages/admin.js"));
const cv = lazy(() => import("./pages/cv.js"));
const rules = lazy(() => import("./pages/rules.js"));
const stars = lazy(() => import("./pages/stars.js"));   // D159
const media = lazy(() => import("./pages/media.js"));   // D167
const months = lazy(() => import("./pages/months.js"));   // D165
const assistant = lazy(() => import("./pages/assistant.js"));
const todayMgr = lazy(() => import("./pages/today.js"));
// D69: nhân viên dùng bộ trang riêng "Ca của tôi" (pages/emp.js); quản lý giữ trang Hôm nay cũ
const empPage = (k) => lazy(() => import("./pages/emp.js").then((m) => m[k]));
const empHome = empPage("home");
// D74: Quản lý / Chủ quản mở đầu bằng 🏠 Điều hành; trang "Hôm nay" cũ của họ thành 🙋 Việc của tôi
const home = lazy(() => import("./pages/home.js"));
const allTools = lazy(() => import("./pages/all.js"));
const today = { render: (...a) => (isManager() ? qlHome : empHome).render(...a) };   // 08/12/2026: QL mở đầu bằng 🏠 Hôm nay (gộp Tổng quan + Nhắc việc + Chờ duyệt)
const jobs = lazy(() => import("./pages/jobs.js"));
const duyet = lazy(() => import("./pages/duyet.js"));
const advisor = lazy(() => import("./pages/advisor.js"));
const guide = lazy(() => import("./pages/guide.js"));
const english = lazy(() => import("./pages/english.js"));   // D139
const top1 = lazy(() => import("./pages/top1.js"));
const aiHub = lazy(() => import("./pages/ai.js"));
const qlwork = lazy(() => import("./pages/qlwork.js"));
const plan = lazy(() => import("./pages/plan.js"));
// 08/12/2026 gộp v3 vào v2 (1 link duy nhất): các trang quản lý làm ở v3 nạp từ thư mục v3/js/pages
const V3 = (f) => lazy(() => import("../../v3/js/pages/" + f));
const qlHome = lazy(() => import("./pages/qlhome.js")), qlDay = V3("qlday.js"), superApp = V3("super.js"), perf = V3("performance.js"), fanpage = V3("fanpage.js");
// D100 📋 Việc & Kế hoạch: 1 tab gom Việc của QL (plan) · Việc nhân viên (jobs) · Hiệu quả (performance)
const work = (seg) => ({ render: (v, p, c) => fresh(import("./pages/work.js"), (m) => m.render(v, p, c, seg, { plan, jobs, performance: perf })) });
// D128 (19/12/2026) Sức khỏe: Doanh thu + Thi đua + Xếp hạng trên 1 trang. Địa chỉ cũ (#dt #td #num #mon) mở đúng phần; #store = số BI đầy đủ
const health = (sec = "") => ({ render: (...a) => fresh(isManager() ? import("./pages/health.js").then((m) => m.make(sec)) : import("./pages/emp.js").then((m) => m.health(sec)), (m) => m.render(...a)) });
// D117 🗓️ Ca làm việc (chỉ QL): Lịch bận / OFF · Lịch ca · Xếp ca & sửa ca — NV vẫn đăng ký bận + xem ca ở 🏠 Hôm nay
const CA_SEGS = [["busy", "Lịch bận / OFF", "NV đăng ký bận (chọn ca) / OFF — hạn 12:00 thứ 5, mỗi siêu thị tối đa 2 người / ngày · QL duyệt OFF ngoài top"], ["lichca", "Lịch ca", "Lịch ca tuần NV đang thấy · nạp file Drive (tự động sáng T6–CN trước 9h) · trùng lịch bận"], ["xepca", "Xếp ca", "Tool xếp ca tự động → sửa từng ô → 🚀 Lưu & chạy ca lên HRM (NV thấy sau khi chạy)"]];
const caReset = (v) => { v.onclick = v.onchange = v.oninput = v.onkeydown = null; return v; };
const CA_MODS = {
  busy: { render: (v) => import("./pages/cv.js").then((m) => m.renderTab(caReset(v), "busy")) },
  lichca: { render: (v) => import("./pages/jobs.js").then((m) => m.shiftTab(caReset(v))) },
  xepca: { render: (v) => import("./pages/jobs-xepca.js").then((m) => m.xepTab(caReset(v), () => v.isConnected)) },
};
const caHub = (seg) => ({ render: (v, p, c) => fresh(import("./pages/hub.js"), (m) => m.render(v, p, c, { title: "Ca làm việc", key: "thidua-v2-ca", segs: CA_SEGS, mods: CA_MODS, seg })) });

// Menu gọn (23/11/2026): chức năng chính trên menu, phần còn lại trong "☰ Thêm".
// tab: hiện ở thanh dưới (điện thoại) · more: chỉ nằm trong ☰ Thêm · nav: có liệt kê không (vẫn mở được bằng địa chỉ / nút)
// alias: trang con của trang khác (Xếp hạng gộp Điểm · Sao · Của tôi) · ok: điều kiện mở thay cho Ẩn trang theo id
const hubOk = rankhub.anyOpen;
const PAGES = [
  { id: "today", icon: "🏠", label: "Hôm nay", mod: today, tab: true },
  { id: "health", icon: "💚", label: "Sức khỏe", mod: health(), tab: true, ok: () => true, group: ["dt", "td", "rk", "num", "mon", "store", "qlrev", "months"] },   // D128
  { id: "media", icon: "📣", label: "Truyền thông", mod: media, tab: true, ok: () => true },   // D167 báo cáo MXH, roadshow, livestream bằng ảnh
  { id: "english", icon: "🗣️", label: "Tiếng Anh", mod: english, tab: true, ok: enPage },   // D139 NV Topzone học, QL theo dõi · D141 tab riêng cho cả hai
  { id: "dt", icon: "💰", label: "Doanh thu", mod: health("rev"), ok: () => true, alias: true },
  { id: "td", icon: "🏁", label: "Thi đua", mod: health("con"), ok: () => true, alias: true },
  { id: "rk", icon: "🏅", label: "Xếp hạng", mod: health("rk"), ok: () => true, alias: true },
  { id: "report", icon: "📝", label: "Báo cáo", mod: report },
  { id: "work", icon: "📋", label: "Việc & Kế hoạch", mod: work(null), manager: true, tab: true, ok: () => true, group: ["plan", "qlcv", "jobs", "performance"] },   // D100
  { id: "jobs", icon: "👥", label: "Việc nhân viên", mod: work("jobs"), manager: true, alias: true },
  { id: "plan", icon: "🗂️", label: "Việc của QL", mod: work("plan"), manager: true, alias: true, ok: () => true },   // D81 ke hoach trien khai cua QL
  { id: "ca", icon: "🗓️", label: "Ca làm việc", mod: caHub(null), manager: true, tab: true, ok: () => true, group: ["busy", "lichca", "xepca"] },   // D117
  { id: "busy", icon: "📅", label: "Lịch bận / OFF", mod: caHub("busy"), manager: true, ok: () => true, alias: true },
  { id: "lichca", icon: "🗓️", label: "Lịch ca", mod: caHub("lichca"), manager: true, ok: () => true, alias: true },
  { id: "xepca", icon: "🤖", label: "Xếp ca & sửa ca", mod: caHub("xepca"), manager: true, ok: () => true, alias: true },
  { id: "duyet", icon: "📥", label: "Duyệt", mod: duyet, manager: true, tab: true },
  { id: "advisor", icon: "🧠", label: "Cố vấn", mod: advisor, manager: true, tab: true },
  { id: "score", icon: "🏅", label: "Xếp hạng", mod: { render: rankhub.make("score") }, tab: true, ok: hubOk, group: ["dayrep", "ranking", "me", "commit", "race", "nvtrack", "selfrev", "minset"] },
  { id: "dayrep", icon: "📝", label: "Báo cáo ngày của nhân viên", mod: { render: rankhub.make("dayrep") }, manager: true, ok: () => true, alias: true },   // D157
  { id: "minset", icon: "🎚️", label: "Mức min", mod: { render: rankhub.make("minset") }, manager: true, ok: () => true, alias: true },   // D125
  { id: "num", icon: "🏁", label: "Thi đua", mod: health("con"), ok: () => true, alias: true },
  { id: "mon", icon: "🏁", label: "Môn cần chạy", mod: health("con"), ok: () => true, alias: true },
  { id: "store", icon: "🏢", label: "Số BI đầy đủ", mod: store },
  { id: "months", icon: "📅", label: "Doanh thu theo tháng", mod: months, manager: true, ok: () => true, alias: true },   // D165 chỉ QL, máy chủ cũng chặn
  { id: "selfrev", icon: "👥", label: "NV tự báo doanh thu", mod: { render: rankhub.make("selfrev") }, manager: true, ok: () => true, alias: true },
  { id: "admin", icon: "⚙️", label: "Quản lý", mod: admin, manager: true },
  { id: "cv", icon: "🗂️", label: "CV", mod: cv, more: true, nav: () => false },   // D46: bỏ khỏi menu (trùng) — QL dùng 📋 Giao việc → 🗂️ CV, NV dùng ô ở 🏠 Hôm nay
  { id: "history", icon: "🕒", label: "Báo cáo đã nộp", mod: historyPage, more: true, nav: () => isManager() },
  { id: "assistant", icon: "🤖", label: "Trợ lý", mod: assistant, more: true },
  { id: "commit", icon: "🎯", label: "Cam kết", mod: { render: rankhub.make("commit") }, ok: hubOk, alias: true },   // 30/11/2026: nằm trong 🏅 Xếp hạng
  { id: "race", icon: "🏁", label: "Agent Thi Đua", mod: { render: rankhub.make("race") }, ok: hubOk, alias: true },
  { id: "nvtrack", icon: "👥", label: "Chi tiết NV", mod: { render: rankhub.make("nvtrack") }, ok: hubOk, alias: true },   // D90   // D43: nằm trong 🏅 Xếp hạng
  { id: "qlwork", icon: "🗂️", label: "Công việc", mod: qlwork, manager: true, more: true, ok: () => true },   // D44: link + file của QL → Drive "Tool Báo Cáo / Công việc"
  { id: "ai", icon: "🤖", label: "Trợ lý AI", mod: aiHub, more: true, nav: () => toolOn("ai"), ok: () => true },
  { id: "top1", icon: "🏆", label: "Trợ Lý top 1", mod: top1, more: true, nav: () => toolOn("top1"), ok: () => true },
  { id: "inpopup", icon: "🏷️", label: "In Pop Up", mod: null, more: true, nav: () => false },   // D118 trang riêng inpopup.html: go() mở thẳng · có ở đây để tìm bằng 🔎 và ẩn được theo bộ phận
  { id: "guide", icon: "📖", label: "Hướng dẫn", mod: guide, more: true, ok: () => true },
  { id: "stars", icon: "⭐", label: "Sao và luật", mod: stars, more: true, ok: () => true },   // D159
  { id: "rules", icon: "📜", label: "Rule", mod: rules, more: true },
  { id: "mine", icon: "🙋", label: "Việc của tôi", mod: todayMgr, manager: true, ok: () => true, alias: true },
  { id: "all", icon: "▦", label: "Tất cả", mod: allTools, manager: true, ok: () => true, alias: true },
  { id: "ranking", icon: "⭐", label: "BXH sao", mod: { render: rankhub.make("ranking") }, ok: hubOk, alias: true },
  { id: "me", icon: "👤", label: "Của tôi", mod: { render: rankhub.make("me") }, ok: hubOk, alias: true },
  // 08/12/2026 trang quản lý chuyển từ v3 sang (mở từ ▦ Tất cả / 🔎 / lối tắt)
  { id: "qlday", icon: "🔔", label: "Nhắc việc", mod: qlDay, manager: true, ok: () => true, alias: true },
  { id: "qlcv", icon: "🗂️", label: "Việc của QL", mod: work("plan"), manager: true, ok: () => true, alias: true },   // D99 gộp vào plan
  { id: "qlrev", icon: "💰", label: "Doanh thu (QL)", mod: store, manager: true, ok: () => true, alias: true },
  { id: "super", icon: "⚡", label: "Điều hành chi tiết", mod: superApp, manager: true, ok: () => true, alias: true },
  { id: "performance", icon: "📈", label: "Hiệu quả công việc", mod: work("performance"), manager: true, ok: () => true, alias: true },
  { id: "fanpage", icon: "📣", label: "Fanpage", mod: fanpage, manager: true, ok: () => true, alias: true },
  { id: "board0", icon: "🏠", label: "Bảng điều hành (cũ)", mod: home, manager: true, ok: () => true, alias: true },
];
// D163: các trang số liệu dùng chung màu và khối của tab Sức khỏe (ql.css, .slieu)
const DATA_LOOK = new Set(["store", "qlrev", "score", "dayrep", "minset", "ranking", "me", "commit", "race", "nvtrack", "selfrev", "work", "jobs", "plan", "qlcv", "performance", "ca", "busy", "lichca", "xepca", "history", "duyet", "mine", "super", "board0", "qlday"]);
const allowed = () => PAGES.filter((p) => (!p.manager || isManager()) && (!p.emp || !isManager()) && (p.ok ? p.ok() : !isHidden(p.id)));
let current = null, cleanup = null, navToken = 0;

const fontNow = () => window.v2Font?.();   // D180: chữ Be Vietnam Pro tải sau khi trang đầu đã hiện, khỏi giành mạng và dàn trang 2 lần
function show(id) { if (id === "login") fontNow(); for (const x of ["boot", "login", "app"]) $("#" + x).hidden = x !== id; }

function pendingCount() { return (S.pending.proposals || 0) + (S.pending.changes || 0) + (S.pending.hot || 0) + (S.pending.agent || 0); }
const isTab = (p) => (typeof p.tab === "function" ? p.tab() : !!p.tab);
function renderNav() {
  const pages = allowed().filter((p) => !p.alias && (!p.nav || p.nav() || p.id === current));
  const on = (p) => current === p.id || (p.group || []).includes(current);
  const badgeOf = (p) => (p.id === "today" && !isManager() ? workBadge() : p.id === "english" && !isManager() ? enBadge() : p.id === "duyet" && pendingCount() ? `<b class="badge">${pendingCount()}</b>` : "");   // D14b: mọi mục chờ duyệt gom về 📥 Duyệt
  const main = pages.filter((p) => !p.more), extra = pages.filter((p) => p.more);
  const tabs = main.filter(isTab), sheet = [...main.filter((p) => !isTab(p)), ...extra];
  // Máy tính: chức năng chính + ☰ Thêm · Điện thoại: thanh dưới + ☰ Thêm (phần còn lại)
  $("#nav").innerHTML = main.map((p) => `<button type="button" data-page="${p.id}" class="${on(p) ? "on" : ""}"><span>${p.icon}</span> ${p.id === "today" ? EMP_TABS[0][2] : p.label}${badgeOf(p)}</button>`).join("")
    + (extra.length ? `<button type="button" class="nav-more ${extra.some(on) ? "on" : ""}" data-more="1"><span>☰</span> Thêm</button>` : "");
  const moreBadge = pendingCount() && sheet.some((p) => p.id === "duyet") ? `<b class="badge">${pendingCount()}</b>` : "";
  $("#tabbar").innerHTML = tabs.map((p) => `<button type="button" data-page="${p.id}" class="${on(p) ? "on" : ""}"><span>${p.icon}</span>${p.label}${badgeOf(p)}</button>`).join("")
    + (sheet.length ? `<button type="button" id="btnMore" data-more="2" class="${sheet.some(on) ? "on" : ""}"><span>☰</span>Thêm${moreBadge}</button>` : "");
  const openSheet = async (list) => {
    const v = await modal(`<h3>Chức năng khác</h3><div class="sheet">${list.map((p) => `<button type="button" data-v="${p.id}"><span>${p.icon}</span>${p.label}${badgeOf(p) ? " " + badgeOf(p) : ""}</button>`).join("")}</div>`);
    if (v) go(v);
  };
  if (!isManager()) empTabbar(pages, on); else mgrNav();
  document.documentElement.classList.toggle("mgr-ui", isManager());
  $("#nav").querySelector("[data-more]")?.addEventListener("click", () => openSheet(extra));
  $("#btnMore")?.addEventListener("click", () => openSheet(sheet));
}

// D124 (19/12/2026): QL còn 5 tab, máy tính và điện thoại giống nhau; Duyệt nằm trong Hôm nay, công cụ khác ở nút ▦ đầu trang
const MGR = { today: "Hôm nay", health: "Sức khỏe", score: "Nhân viên", work: "Việc", ca: "Ca", media: "Tr.thông", english: "Tiếng Anh" };   // D141 thêm Tiếng Anh
const IN_TODAY = ["duyet", "mine", "qlday"];
function mgrNav() {
  const ok = new Set(allowed().map((p) => p.id)), main = Object.keys(MGR).filter((id) => ok.has(id));
  const cur = PAGES.find((p) => p.id === current), at = main.includes(current) ? current : main.find((id) => PAGES.find((p) => p.id === id)?.group?.includes(current)) || (IN_TODAY.includes(current) ? "today" : "");
  const btn = (id) => { const n = id === "today" ? pendingCount() : 0; return `<button type="button" data-page="${id}" class="${at === id ? "on" : ""}"><span>${tabIcon("ql-" + id) || tabIcon(id)}</span>${MGR[id]}${n ? `<b class="badge" title="Chờ duyệt">${n}</b>` : ""}</button>`; };
  $("#tabbar").innerHTML = main.map(btn).join(""); $("#nav").innerHTML = $("#tabbar").innerHTML.replace("Tr.thông", "Truyền thông");
  const more = $("#btnMgr"); if (more) { more.hidden = false; more.onclick = moreSheet; }
  document.body.dataset.title = (current === at && at !== "media" && MGR[at]) || cur?.label || MGR[at] || "";
}
// ▦ Thêm: tạo nhanh + công cụ ghim + chụp ảnh trang + tất cả công cụ
async function moreSheet() {
  const list = [["assign", "➕", "Giao việc"], ["paste", "📋", "Dán nhanh tin nhắn / triển khai"], ["fundq", "💸", "Nhập quỹ nhanh"], ["commit", "🎯", "Mở vòng cam kết"], ["ticker", "📢", "Đăng chữ chạy thông báo"], ["report", "📝", "Báo cáo ngày"]];
  const made = new Set(list.map(([id]) => id)), pin = pins().filter((t) => !made.has(t.id) && t.id !== "inpopup");
  const v = await modal(`<h3>Tạo nhanh</h3><div class="e-quick">${list.map(([id, i, l]) => `<button type="button" data-v="${id}"><span>${i}</span>${l}</button>`).join("")}</div>
    ${pin.length ? `<h3 class="hn-sheet-h">Công cụ ghim <button type="button" class="hn-link" data-v="_pin">Sửa</button></h3><div class="mg-grid">${pin.map((t) => tile(t).replace("data-tool=", "data-v=")).join("")}</div>` : ""}
    <h3 class="hn-sheet-h">Mục khác</h3><div class="mg-grid"><button type="button" class="mg-app" data-v="inpopup"><span>🏷️</span><b>In Pop Up</b></button></div>
    <div class="modal-actions hn-sheet-a">${$("#snapBtn") ? `<button type="button" class="btn" data-v="_snap">Chụp ảnh trang này</button>` : ""}<button type="button" class="btn primary" data-v="_all">Tất cả công cụ</button></div>`);
  if (!v || typeof v !== "string" || v === "cancel") return;
  if (v === "_pin") return editPins(moreSheet);
  if (v === "_all") return go("all");
  if (v === "_snap") return setTimeout(() => $("#snapBtn")?.click(), 250);
  runTool(v, go);
}

// D128: thanh dưới của NV còn Hôm nay · ➕ Làm nhanh · Sức khỏe (doanh thu, thi đua, xếp hạng chung 1 trang)
// D139: Topzone thêm tab Tiếng Anh (siêu thị khác không có trang này nên thanh dưới giữ 3 nút)
const EMP_TABS = [["today", "🏠", "Việc hôm nay"], ["media", "📣", "Truyền thông"], null, ["english", "🗣️", "Tiếng Anh"], ["health", "💚", "Sức khỏe"]];
function empTabbar(pages, on) {
  $("#tabbar").innerHTML = EMP_TABS.map((t) => { if (!t) return `<button type="button" class="e-fab" id="btnQuick" aria-label="Làm nhanh">＋</button>`;
    const p = pages.find((x) => x.id === t[0]); return p ? `<button type="button" data-page="${p.id}" class="${on(p) ? "on" : ""}"><span>${tabIcon(p.id) || t[1]}</span>${t[2]}${p.id === "english" ? enBadge() : p.id === "today" ? workBadge() : ""}</button>` : ""; }).join("");
  $("#btnQuick").onclick = () => import("./pages/emp.js").then((m) => m.quick(go)).catch((e) => toast(errMsg(e), 4000));
}

function oldMedia(id) {
  try { const k = id === "cv" ? "thidua-v2-cv" : "thidua-v2-jobs", t = { rs: "rs", flyer: "fl", tiktok: "live", "cv:rs": "rs", "cv:flyer": "fl", "cv:tiktok": "live" }[localStorage.getItem(k)] || "";   // D183 TikTok → Livestream
    if (t) localStorage.removeItem(k); return t; } catch { return ""; }
}
async function go(id, params = {}) {
  const moved = id === "cv" || id === "jobs" ? oldMedia(id) : "";   // D168: Roadshow, Tờ rơi cũ của CV nay nằm trong 📣 Truyền thông
  if (moved) { id = "media"; params = { tab: moved }; }
  if (owes()) id = "media";   // D167 còn nợ báo cáo truyền thông
  else if (workPage() && id !== workPage()) { id = workPage(); params = {}; }   // D169 đang khoá, chỉ mở trang nộp báo cáo
  const page = allowed().find((p) => p.id === id) || allowed()[0] || PAGES[0];
  if (page.id === "inpopup") { history_replace(current || "today"); location.href = "inpopup.html"; return; }   // D118: trả địa chỉ cũ trước khi đi, để nút Back về đúng trang
  if (cleanup) { try { cleanup(); } catch { /* bỏ qua */ } cleanup = null; }
  current = page.id;
  if (location.hash.slice(1).split("?")[0] !== page.id) history_replace(page.id);
  if (pageOpened()) return;   // D149: có bản mới → mở lại tool ngay ở trang vừa chọn
  renderNav();
  const view = $("#view");
  document.body.classList.toggle("slieu", DATA_LOOK.has(page.id));   // D163
  view.dataset.v3Page = page.id === "today" && isManager() ? "home" : page.id;   // CSS của trang QL (v3/super.css)
  view.innerHTML = `<div class="empty"><div class="spinner" style="margin:0 auto 8px"></div>Đang tải…</div>`;
  const token = ++navToken;
  if (lockPage(page.id, view)) return;   // D154: phần đang bị quản lý khoá
  try {
    const c = (await page.mod.render(view, params, { go })) || null;
    if (token !== navToken) { try { c?.(); } catch { /* bỏ qua */ } return; } // đã chuyển trang khác trong lúc tải
    cleanup = c; setTimeout(fontNow, 400);
    guideTrack.visit(page.id);   // D16: bước nhập môn "mở trang …"
  } catch (e) {
    if (token !== navToken) return;
    if (owes()) release();   // D167: không mở được chỗ nộp thì không giữ lại
    workRelease();   // D169
    console.error(e);
    // vừa có bản mới (file cũ / mới lệch nhau) → tự tải lại trang 1 lần
    if (/dynamically imported module|Importing a module script|does not provide an export/i.test(String(e?.message))) {
      let last = 0; try { last = Number(sessionStorage.getItem("v2-reload")) || 0; } catch { /* bỏ qua */ }
      if (navigator.onLine !== false && Date.now() - last > 60000) {
        try { sessionStorage.setItem("v2-reload", String(Date.now())); } catch { /* bỏ qua */ }
        // file code trong lưu đệm máy (sw.js) cũ lệch file mới → xoá lưu đệm code rồi tải lại: lần này lấy đủ file mới từ mạng (không còn trắng trang cho tới khi tự khỏi)
        try { for (const k of await caches.keys()) if (k.startsWith("v2-app-")) await caches.delete(k); } catch { /* bỏ qua */ }
        return location.reload();
      }
    }
    view.innerHTML = `<div class="banner bad"><div><b>Không tải được trang</b>${esc(errMsg(e))}</div></div>`;
  }
  window.scrollTo(0, 0);
}
function history_replace(id) { try { history.replaceState(null, "", "#" + id); } catch { location.hash = id; } }

// D153: chưa đăng ký lịch vệ sinh → màn hình cảnh báo, tạm khoá chức năng khác (tải riêng: lỗi thì tool vẫn chạy, máy chủ vẫn chặn)
let cgBound = false;
function cleanGate() {
  const chk = () => import("./clean-gate.js").then((m) => m.checkCleanGate()).catch(() => {});
  chk(); if (cgBound) return; cgBound = true;
  onChange((w) => { if (w === "cv" && $("#cleanGate")) chk(); }); document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("#app").hidden) chk(); });
}
// D184: chưa đăng ký chạy roadshow tuần tới → màn hình đăng ký che các chức năng khác (tải riêng, lỗi thì tool vẫn chạy)
let rwBound = false;
function rsWeek() { if (isManager()) return; import("./rs-week.js").then((m) => { if (rwBound) return m.checkRsWeek(); rwBound = true; m.initRsWeek(); }).catch(() => {}); }
// Nhắc việc theo lịch đăng ký (vệ sinh) — gắn sự kiện 1 lần
let remBound = false;
function remind() {
  const rem = () => renderReminders(go).catch(() => {});
  rem(); if (remBound) return; remBound = true;
  onChange((w) => { if (w === "cv") rem(); }); document.addEventListener("remind:refresh", rem);
}

// ---------- D149 mở tool lúc mạng yếu: phiên đăng nhập vẫn còn trên máy → chờ mạng rồi tự vào, không đưa ra màn đăng nhập ----------
let bootN = 0, bootT = null;
const hasSession = () => { try { return !!(S.user || localStorage.getItem("thidua-v2-auth")); } catch { return !!S.user; } };
function boot(text = "") {
  clearTimeout(bootT); show("boot");
  $("#boot").innerHTML = text ? `<div class="spinner"></div><p>${esc(text)}<br>Tool tự mở lại khi có mạng.</p><button type="button" class="btn primary" id="btnRetry">Thử lại</button>` : `<div class="spinner"></div><p>Đang tải…</p>`;
  if (text) { $("#btnRetry").onclick = () => start(); bootT = setTimeout(start, 5000); }
  else bootT = setTimeout(() => { if (!$("#boot").hidden) $("#boot p").textContent = "Mạng đang chậm, tool vẫn đang tải…"; }, 8000);
}
async function start() {
  boot(); const n = ++bootN, { data, error } = await sb.auth.getSession().catch((e) => ({ data: {}, error: e })); if (n !== bootN) return;
  if (data?.session) return enterApp();
  if (error && hasSession() && (error.name === "AuthRetryableFetchError" || isNetErr(error))) return boot(errMsg({ message: "Failed to fetch" }));
  show("login");
}
addEventListener("online", () => { if ($("#btnRetry") && !$("#boot").hidden) start(); });

async function enterApp() {
  boot(); const n = ++bootN;
  try {
    const pg0 = location.hash.slice(1).split("?")[0]; if (!pg0 || pg0 === "today") import("./pages/today.js").catch(() => {});   // D57 tải sẵn trang đầu
    const me = await loadStart(); if (n !== bootN) return;
    if (!me) {
      show("login");
      $("#loginMsg").className = "msg err";
      $("#loginMsg").innerHTML = `Tài khoản <b>${esc(S.user?.email || "")}</b> chưa được cấp quyền. Nhờ chủ quản thêm email này trong <i>Quản lý → Phân quyền</i>. <a href="#" id="lnkOut">Đăng xuất</a>`;
      const bye = (e) => { e.preventDefault(); sb.auth.signOut().then(() => location.reload()); };
      $("#lnkOut").onclick = bye;
      myLock().then((l) => { if (!l || n !== bootN || !$("#lnkOut")) return; $("#loginMsg").innerHTML = `${esc(lockText(l))} <a href="#" id="lnkOut">Đăng xuất</a>`; $("#lnkOut").onclick = bye; });   // D154
      return;
    }
  } catch (e) {
    if (n !== bootN) return;
    if (isNetErr(e) && hasSession()) return boot(errMsg(e));
    show("login"); $("#loginMsg").className = "msg err"; $("#loginMsg").textContent = errMsg(e); return;
  }
  clearTimeout(bootT);
  $("#storeName").textContent = setting("STORE_NAME", "");
  applyTheme();   // D72 🎨
  try { localStorage.setItem("v2-vai", isManager() ? "ql" : "nv"); } catch { /* bỏ qua */ }   // D180
  $("#btnMe").textContent = S.me.viewAs ? `👁️ ${roleLabel(S.me.role)} · ${S.me.role === "employee" ? (S.allStaff || []).find((s) => s.id === S.me.staff_id)?.name || S.me.staff_id : (S.me.stores || []).join(", ")}` : `👤 ${S.me.email.split("@")[0]} · ${roleName(S.me)}`;
  show("app");
  initSearch(() => allowed().filter((p) => !p.alias), go);   // D45 🔎 tìm kiếm (phân quyền ở máy chủ)
  initTools(allowed, go);   // D74
  initQuick(go);   // D46
  initNotif();   // D50 🔔
  seenPing();   // D56 💤
  renderViewAs();
  initGuard(); initSnap(); initLayoutBtn();   // D18: bảo mật NV · 📸 chụp trang (QL/Admin) · 📱/💻
  initHide(PAGES.map((p) => ({ id: p.id, label: p.label })));
  setTimeout(() => initAvatars(), 700);   // D57 sau khi hiện trang   // D21: 🙂 avatar cạnh tên NV
  initTicker();   // D23: 📢 chữ chạy đầu trang   // D20: 🙈 chế độ ẩn (Admin) · NV: tab / mục bị ẩn biến mất
  startRealtime(); startBadge(() => current === "today");
  registerSW();   // nhận thông báo đẩy (sw.js) · lưu đệm code theo bản (D57)
  if (S.user?.user_metadata?.must_change) setTimeout(() => setPassword(false, true), 300);
  const id = location.hash.slice(1).split("?")[0] || "today";
  go(id);
  remind(); cleanGate(); rsWeek(); initWork(go); initGate((p) => (p ? go(p) : renderNav())); initLock(() => go(current || "today"));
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
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname } });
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
// D72: đang xem như thì máy chủ chỉ trả đúng phần vai đó thấy → muốn đổi người phải hỏi danh sách bằng quyền thật (không kèm header)
async function realStaff() {
  if (!S.me?.viewAs) return S.allStaff || S.staff;
  try {
    const { data: { session } } = await sb.auth.getSession();
    const r = await fetch(SUPABASE_URL + "/rest/v1/staff_stars?select=*&order=sort,name", { headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + session.access_token } });
    if (r.ok) return await r.json();
  } catch { /* dùng danh sách đang có */ }
  return S.allStaff || S.staff;
}
function renderViewAs() {
  let el = $("#viewas");
  const va = S.me?.viewAs;
  if (!va) { el?.remove(); return; }
  if (!el) { el = document.createElement("div"); el.id = "viewas"; el.className = "viewas"; $("#remind").before(el); }
  const name = (S.allStaff || []).find((s) => s.id === S.me.staff_id)?.name || S.me.staff_id;
  if (va.auto) {   // 06/12/2026: link v2 hiện như NV cho QL; chức năng quản lý ở trang riêng
    el.innerHTML = `<span class="grow">🙋 Giao diện nhân viên · việc quản lý ở trang riêng</span><a class="btn small primary" href="../v3/#plan">🧭 Mở trang Quản lý</a>`;
    el.onclick = null; return;
  }
  el.innerHTML = `<span class="grow">👁️ Đang xem như <b>${va.role === "employee" ? "NHÂN VIÊN " + esc(name) : "QUẢN LÝ " + esc((S.me.stores || []).join(", ") || "(chưa chọn bộ phận)")}</b> · quyền đúng như vai này · nộp ảnh, báo cáo vẫn ghi thật</span>
    <button class="btn small" type="button" data-va="${va.role === "employee" ? "emp" : "mgr"}">Đổi</button><button class="btn small" type="button" data-va="${va.role === "employee" ? "mgr" : "emp"}">${va.role === "employee" ? "Xem như QL" : "Xem như NV"}</button><button class="btn small primary" type="button" data-va="off">Thoát</button>`;
  el.onclick = (e) => { const b = e.target.closest("[data-va]"); if (b) viewAsAction(b.dataset.va); };
}
async function viewAsAction(kind) {
  if (kind === "off") { setViewAs(null); location.hash = "today"; return location.reload(); }
  const all = (await realStaff()).filter((s) => !s.hidden);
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
    <button class="btn" data-v="theme">🎨 Đổi giao diện</button><button class="btn" data-v="pass">🔑 Đổi mật khẩu</button><button class="btn" data-v="help">💡 Gợi ý tự hiện: ${helpOn() ? "Đang bật — bấm để tắt" : "Đang tắt — bấm để bật"}</button><button class="btn" data-v="old">↩️ Mở bản cũ</button><button class="btn danger" data-v="out">Đăng xuất</button></div>`);
  if (v && v.startsWith?.("va-")) return viewAsAction(v.slice(3));
  if (v === "theme") openThemes();
  if (v === "pass") setPassword();
  if (v === "help") { setHelp(!helpOn()); toast(helpOn() ? `Đã bật: rê chuột lên một mục ${setting("HELP_DELAY_S", 15)} giây (điện thoại: nhấn giữ) để xem gợi ý` : "Đã tắt gợi ý tự hiện"); }
  if (v === "old") location.href = "../";
  if (v === "out") { stopRealtime(); await sb.auth.signOut(); location.reload(); }
};

// ---------- Điều hướng & đồng bộ ----------
document.addEventListener("click", (e) => { const b = e.target.closest("[data-page]"); if (b) go(b.dataset.page); });
// D158: bấm tên môn thi đua ở bất kỳ đâu → trang của môn; trong trang đó bấm tên bạn → trang của bạn
document.addEventListener("click", async (e) => {
  const m = e.target.closest("[data-mon]"), p = m ? null : e.target.closest(".mon [data-insight]"); if (!m && !p) return; e.preventDefault();
  try { if (m) await (await import("./item-sheet.js")).openItem(m.dataset.mon); else await (await import("./staff-insight.js")).openStaffInsight(p.dataset.insight); } catch (x) { console.error(x); toast("Chưa mở được, tải lại trang rồi bấm lại", 4000); }
});
window.addEventListener("hashchange", () => { const id = location.hash.slice(1).split("?")[0]; if (id && id !== current) go(id); else if (id === "today") wake("tap"); });   // bấm thông báo khi đang ở đúng trang: lấy việc mới
onLive((ok, again) => { if (again) wake("rejoin"); $("#live").classList.toggle("off", !ok); $("#live em").textContent = ok ? "Trực tuyến" : "Mất kết nối"; });
onChange((what) => { if (what === "pending") renderNav(); if (what === "settings") { applyTheme(); $("#storeName").textContent = setting("STORE_NAME", ""); renderNav(); } });
sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT") { bootN++; clearTimeout(bootT); stopRealtime(); show("login"); } });
startWake(() => { if (current) go(current); });   // D149 (thay phần D55): quay lại màn hình, có mạng lại → tải lại dữ liệu và trang đang mở; sang ngày mới → mở lại trang
// D56 ghi lần mở tool gần nhất (≤ 10 phút / lần) để biết tài khoản nào lâu không dùng
let seenAt = 0;
function seenPing() { if (S.me?.viewAs || Date.now() - seenAt < 6e5) return; seenAt = Date.now(); rpc("seen_ping").catch(() => {}); }
document.addEventListener("visibilitychange", () => { if (!document.hidden && S.me) seenPing(); });

enableAutoSort();
initHelp();
start(); console.info("Thi đua v2 ·", SUPABASE_URL);
