// D74 🧰 Danh mục công cụ của Quản lý / Chủ quản: dùng chung cho 🏠 Điều hành (ghim), ▦ Tất cả và ô 🔎 tìm nhanh
import { esc, modal } from "./ui.js";
import { S, isHidden, setting } from "./store.js";
import { tabIcon } from "./icons.js";

// D124 (19/12/2026) cất 12 công cụ ít dùng cho menu gọn; D183 (02/01/2027, chủ quản chốt): hiện lại hết.
// Muốn cất cái nào thì thêm id vào đây; bật lại từng cái ở ▦ Tất cả công cụ → "Đang cất" (cài đặt TOOLS_ON = [id]).
const OFF = new Set([]);
export const toolOn = (id) => { if (!OFF.has(id)) return true; const on = setting("TOOLS_ON", []); return Array.isArray(on) && on.includes(id); };

export const pendingCount = () => (S.pending.proposals || 0) + (S.pending.changes || 0) + (S.pending.hot || 0) + (S.pending.agent || 0);

export const GROUPS = ["Công việc", "Doanh số & thi đua", "Nhân sự & hiện trường", "Quỹ & quản trị", "Trợ lý & hỗ trợ", "Mục khác"];
const J = (jobs) => ({ page: "jobs", jobs });
const A = (tab, sub) => ({ page: "admin", tab, sub });
const P = (page) => ({ page });
// [id, biểu tượng, tên, nhóm, từ khoá, đích, chỉ chủ quản]
const LIST = [
  ["assign", "➕", "Giao việc", 0, "giao viec 1 lan phat sinh phan cong", J("assign")],
  ["duyet", "📥", "Duyệt", 0, "duyet cho xin doi han mien thuong nong ban them", P("duyet")],
  ["board", "📊", "Bảng hôm nay", 0, "bang viec hom nay qua han nhac ai nop", J("board")],
  ["overview", "🗂️", "Theo dõi việc", 0, "theo doi tong quan hang muc nhan vien", J("overview")],
  ["results", "🖼️", "Kết quả báo cáo", 0, "ket qua anh bao cao xem anh", J("results")],
  ["stats", "📈", "Thống kê việc", 0, "thong ke tre bo lo dung han", J("stats")],
  ["rt", "🔁", "Việc lặp lại", 0, "lap lai hang ngay trang tinh sheet", J("rt")],
  ["ticker", "📢", "Chữ chạy", 0, "chu chay thong bao dau trang", J("ticker")],
  ["paste", "📋", "Dán nhanh", 0, "dan nhanh copy trien khai tin nhan", { act: "paste" }],
  ["plan", "🗂️", "CV Quản lý · Kế hoạch triển khai", 0, "cv quan ly ke hoach trien khai deadline han cong viec viec nhanh ghi chu link file tai lieu bao cao sep vung 4 yeu to nhac viec", P("plan")],
  ["qlday", "🔔", "Nhắc việc (Kế hoạch + việc NV)", 0, "nhac viec hom nay qua han sap toi", P("qlday")],
  ["performance", "📈", "Hiệu quả công việc", 0, "hieu qua cong viec ty le dung han nhan vien", P("performance")],
  ["super", "⚡", "Điều hành chi tiết", 0, "dieu hanh chi tiet ai line fanpage bao cao", P("super")],
  ["board0", "🏠", "Bảng điều hành (cũ)", 0, "bang dieu hanh cu ghim", P("board0")],
  ["mine", "🙋", "Việc của tôi", 0, "viec cua toi ca nhan nop anh lich ca", P("mine")],
  ["dayrep", "📝", "Báo cáo ngày của từng nhân viên", 1, "bao cao cuoi ngay tong quan tung nhan vien cam ket giai trinh mon do tim khach viec", P("dayrep")],
  ["selfrev", "👥", "NV tự báo doanh thu (số tạm)", 1, "doanh thu nhan vien tu bao cuoi ngay so tam chua bao lech bi", P("selfrev")],
  ["live", "📸", "Agent Số liệu trực tiếp (úp ảnh BI)", 1, "agent so lieu truc tiep up anh bi doanh thu thi dua realtime ban tin nhanh chep gui nhom luot ai", P("today")],
  ["health", "💚", "Sức khỏe: doanh thu, thi đua, xếp hạng", 1, "suc khoe doanh thu nhan vien sieu thi thi dua xep hang top bottom", P("health")],
  ["mon", "🏁", "Môn thi đua cần chạy", 1, "mon thi dua can chay keo len giu tren 100 hom nay", P("mon")],
  ["store", "📊", "Số liệu BI: doanh thu & thi đua", 1, "doanh thu bi anh up sieu thi so lieu", P("store")],
  ["months", "📅", "Doanh thu theo tháng", 1, "doanh thu target theo thang tung nam so sanh bieu do 933 10341 cung ky", P("months")],   // D165
  ["commit", "🎯", "Cam kết", 1, "cam ket vong mon yeu mo vong yeu cau sua", P("commit")],
  ["race", "🏁", "Agent thi đua", 1, "agent thi dua nhac so sanh ky", P("race")],
  ["nvtrack", "👥", "Chi tiết NV", 1, "chi tiet nhan vien bang theo doi phieu ma tran mon thi dua", P("nvtrack")],
  ["score", "🏅", "Xếp hạng điểm", 1, "xep hang diem bxh", P("score")],
  ["ranking", "⭐", "BXH sao", 1, "bang xep hang sao", P("ranking")],
  ["targets", "📌", "Target tháng NV", 1, "target thang chi tieu giao mon so ngay lam", A("score", "targets"), true],
  ["minset", "🎚️", "Mức min nhân viên", 1, "muc min toi thieu nhan vien tung nguoi tung thang 115", P("minset")],
  ["goal", "🚩", "Mục tiêu siêu thị", 1, "muc tieu sieu thi chung 120 vuot dich", { act: "goal" }, true],
  ["revenue", "💹", "Doanh thu lũy kế", 1, "doanh thu quy doi luy ke dieu chinh", A("score", "revenue")],
  ["cum", "📶", "Lũy kế tuần", 1, "luy ke tuan thu 2", A("score", "cum")],
  ["bonus", "🏆", "Thưởng hạng", 1, "thuong hang thang top", A("score", "rank")],
  ["items", "✨", "Môn & sao", 1, "mon thi dua sao thuong phat x2 x3", A("items")],
  ["service", "💚", "Điểm phục vụ", 1, "phuc vu danh gia khach khieu nai", A("score", "service")],
  ["points", "⚠️", "Vi phạm trừ điểm", 1, "vi pham loi tru diem", A("score", "violations")],
  ["stars", "🌟", "Cộng / trừ sao", 1, "cong tru sao reset chuoi", A("score", "stars")],
  ["lock", "🔒", "Khoá sổ", 1, "khoa so chot ngay", A("lock")],
  ["staff", "👥", "Nhân sự", 2, "nhan su nhan vien ho so 360 them an", A("staff")],
  ["shift", "🗓️", "Lịch ca", 2, "lich ca phan ca pg tuan", P("lichca")],
  ["xep", "🤖", "Xếp ca tự động", 2, "xep ca tu dong rule hrm", P("xepca")],
  ["busy", "📅", "Lịch bận / OFF", 2, "lich ban off nghi dang ky", P("busy")],
  ["vio", "📄", "Biên bản", 2, "bien ban vi pham ky luat", J("cv:vio")],
  ["english", "🗣️", "Tiếng Anh Topzone", 2, "tieng anh hoc giao tiep khach nuoc ngoai topzone lo trinh 30 ngay tra cau", P("english")],
  ["report", "📝", "Báo cáo ngày", 2, "bao cao ngay nop ho sua pg", P("report")],
  ["history", "🕒", "Báo cáo đã nộp", 2, "lich su bao cao da nop", P("history")],
  ["tiktok", "🎬", "TikTok, livestream", 2, "tiktok link video nop live livestream", J("cv:tiktok")],   // D183: mở Truyền thông → Livestream (app.js oldMedia)
  ["rs", "🏃", "Roadshow", 2, "roadshow chay xe", J("cv:rs")],
  ["flyer", "📰", "Phát tờ rơi", 2, "to roi phat tuyen duong cho khu khach hang hieu qua tem ma", J("cv:flyer")],
  ["media", "📣", "Truyền thông hằng ngày", 2, "truyen thong mxh bai dang roadshow livestream bao cao anh vung 933", P("media")],   // D167
  ["mtk", "🏘️", "Truyền thông theo khu", 2, "truyen thong mtk marketing loa phuon mang xa hoi bao cao cum dan cu khu vuc", J("cv:mtk")],
  ["ks", "🗺️", "Khảo sát thực tế", 2, "khao sat tuyen duong cot den phuon khu vuc map", { act: "url", url: "khaosat.html" }],
  ["fanpage", "📣", "Fanpage", 2, "fanpage dang bai chia se nhom", P("fanpage")],
  ["clean", "🧹", "Vệ sinh", 2, "ve sinh khu vuc truc", J("cv:clean")],
  ["fund", "💵", "Quỹ thu chi", 3, "quy thu chi tien so du", J("cv:fund")],
  ["fundq", "💸", "Nhập quỹ nhanh", 3, "nhap quy nhanh khoan chi thu", { act: "fund" }],
  ["qlwork", "🔗", "Link & file QL", 3, "link file drive tai lieu cong viec quan ly", P("qlwork")],
  ["month", "📆", "Tổng quan tháng", 3, "tong quan thang lich quan ly kpi", A("home")],
  ["types", "🧩", "Hạng mục & điểm", 3, "hang muc nhom viec diem", J("types")],
  ["jobcfg", "🛠️", "Cài đặt giao việc", 3, "cai dat giao viec nhac", J("cfg")],
  ["telegram", "📲", "Telegram & LINE", 3, "telegram line tin nhan lich gui", A("telegram")],
  ["accounts", "🔑", "Tài khoản NV", 3, "tai khoan mat khau dang nhap", A("accounts"), true],
  ["members", "🛡️", "Phân quyền", 3, "phan quyen quan ly email truong ca", A("members"), true],
  ["settings", "⚙️", "Cài đặt tool", 3, "cai dat chung trong so gio chot an trang", A("settings"), true],
  ["audit", "🧾", "Nhật ký", 3, "nhat ky thao tac audit", A("audit"), true],
  ["advisor", "🧠", "Cố vấn AI", 4, "co van ai phan tich thi dua suc khoe", P("advisor")],
  ["ai", "✳️", "Trợ lý AI", 4, "tro ly ai hoi", P("ai")],
  ["assistant", "💬", "Trợ lý hỏi đáp", 4, "tro ly hoi dap", P("assistant")],
  ["top1", "🥇", "Trợ lý top 1", 4, "top 1 tong ket ngay", P("top1")],
  ["guide", "📖", "Hướng dẫn", 4, "huong dan cach dung nhap mon", P("guide")],
  ["stars", "⭐", "Sao và luật", 3, "sao tu dong nhom mon chu luc quan tam gan ve so luat thuong phat tru", P("stars")],   // D159
  ["rules", "📜", "Rule", 4, "rule luat quy dinh", P("rules")],
  ["theme", "🎨", "Đổi giao diện", 4, "giao dien mau tet noel hieu ung", { act: "theme" }],
  ["inpopup", "🏷️", "In Pop Up", 5, "in popup pop up gia tem bang gia san pham quet ma may in nhiet a4 a5 a6 a7 a8", { act: "url", url: "inpopup.html" }],   // D118
  ["va-emp", "👁️", "Xem như nhân viên", 4, "xem nhu nhan vien vai", { act: "viewas", who: "emp" }, true],
  ["va-mgr", "🕶️", "Xem như quản lý", 4, "xem nhu quan ly vai", { act: "viewas", who: "mgr" }, true],
];
const ALL = LIST.map(([id, ic, name, g, kw, go, owner]) => ({ id, ic, name, group: GROUPS[g], kw, go, owner: !!owner }));

export const plain = (s) => String(s || "").replace(/[Đđ]/g, "d").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const ok = (t, pages, off = false) => {
  if (toolOn(t.id) === off) return false;
  if (t.owner && S.me?.role !== "owner") return false;
  if (t.go.jobs?.startsWith("cv:") && (isHidden("cv") || isHidden("cv." + t.go.jobs.slice(3)))) return false;
  if (t.go.page && pages && !pages.has(t.go.page)) return false;
  return true;
};
let pagesNow = () => null, goNow = () => {};
export function initTools(pages, go) { pagesNow = () => new Set(pages().map((p) => p.id)); goNow = go; }
export const tools = () => { const p = pagesNow(); return ALL.filter((t) => ok(t, p)); };
export const toolsOff = () => ALL.filter((t) => ok(t, null, true));   // đang cất
export function matchTools(q, list = tools()) {
  const words = plain(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const score = (t) => (plain(t.name).startsWith(words[0]) ? 0 : plain(t.name).includes(words.join(" ")) ? 1 : 2);
  return list.filter((t) => { const hay = " " + plain(t.name + " " + t.kw); return words.every((w) => hay.includes(" " + w)); }).sort((a, b) => score(a) - score(b));
}
const LS = { get(k) { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return Array.isArray(v) ? v : null; } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* bỏ qua */ } } };
const byIds = (ids) => { const l = tools(); return ids.map((id) => l.find((t) => t.id === id)).filter(Boolean); };
export const recent = () => byIds(LS.get("thidua-v2-recent") || []);
const PIN_DEFAULT = ["assign", "duyet", "commit", "inpopup", "shift", "fund", "staff"], PIN_MAX = 11;   // D183: 7 (hoặc 11) + ô Tất cả = vừa 2 (3) hàng điện thoại
export const pins = () => byIds(LS.get("thidua-v2-pins") || PIN_DEFAULT);

const badge = (t) => { const n = t.id === "duyet" ? pendingCount() : 0; return n ? `<i class="badge">${n}</i>` : ""; };
export const tile = (t) => `<button type="button" class="mg-app" data-tool="${t.id}"><span>${t.ic}</span><b>${esc(t.name)}</b>${badge(t)}</button>`;
// D183: 1 ô của bảng công cụ ở trang đầu, NV (emp.js) và QL (qlhome.js) dùng chung
export const cell = (id, ic, name, attr, n = 0) => `<button type="button" class="tb-i" ${attr}><span>${tabIcon("t-" + id) || ic}</span><b>${esc(name)}</b>${n ? `<i class="badge">${n}</i>` : ""}</button>`;
// Tên dài thì rút gọn cho vừa ô (tên đủ vẫn ở ▦ Tất cả công cụ)
const SHORT = { dayrep: "Báo cáo của NV", plan: "CV Quản lý", qlday: "Nhắc việc", live: "Số trực tiếp", health: "Sức khỏe", mon: "Môn cần chạy", store: "Số liệu BI", selfrev: "NV tự báo", mtk: "Truyền thông khu", performance: "Hiệu quả việc", media: "Truyền thông", tiktok: "TikTok", board0: "Điều hành cũ", super: "Điều hành" };
export const pinBoard = () => `<div class="hn-h"><h2>Công cụ</h2><button type="button" class="hn-link" data-act="pins">Chọn công cụ</button></div><div class="tb-g">${pins().map((t) => cell(t.id, t.ic, SHORT[t.id] || t.name, `data-tool="${t.id}"`, t.id === "duyet" ? pendingCount() : 0)).join("")}${cell("all", "▦", "Tất cả", 'data-page="all"')}</div>`;
export const line = (t) => `<button type="button" class="mg-line" data-tool="${t.id}"><span>${t.ic}</span><span><b>${esc(t.name)}</b><small>${esc(t.group)}</small></span><i>›</i></button>`;

export async function runTool(id, go = goNow) {
  const t = ALL.find((x) => x.id === id);
  if (!t) return;
  LS.set("thidua-v2-recent", [id, ...(LS.get("thidua-v2-recent") || []).filter((x) => x !== id)].slice(0, 8));
  const g = t.go;
  if (g.act === "paste") { const m = await import("./quick.js"); let s = ""; try { s = await navigator.clipboard.readText(); } catch { /* không cho đọc clipboard */ } return m.openPaste(s || ""); }
  if (g.act === "fund") return (await import("./quick.js")).openFundQuick();
  if (g.act === "goal") { if (await (await import("./goal.js")).editGoal()) go(location.hash.slice(1).split("?")[0] || "today"); return; }
  if (g.act === "url") { location.href = g.url; return; }
  if (g.act === "theme") return (await import("./theme.js")).openThemes();
  if (g.act === "viewas") return document.dispatchEvent(new CustomEvent("viewas", { detail: g.who }));
  if (g.jobs) { try { localStorage.setItem("thidua-v2-jobs", g.jobs); } catch { /* bỏ qua */ } }
  if (g.tab) (await import("./pages/admin.js")).goto(g);
  return go(g.page);
}

export async function editPins(done) {
  const cur = new Set(pins().map((t) => t.id)), list = tools();
  const v = await modal(`<h3>📌 Chọn công cụ ghim</h3><p class="small muted">Tối đa ${PIN_MAX} công cụ, hiện ở đầu trang Hôm nay, lưu trên máy này.</p><form><div class="mg-pinlist">${list.map((t) => `<label><input type="checkbox" name="p_${t.id}" ${cur.has(t.id) ? "checked" : ""}> ${t.ic} ${esc(t.name)}</label>`).join("")}</div></form>
    <div class="modal-actions"><button class="btn" data-v="cancel">Huỷ</button><button class="btn primary" data-v="submit">Lưu</button></div>`);
  if (!v) return;
  const ids = list.filter((t) => v["p_" + t.id]).map((t) => t.id);
  LS.set("thidua-v2-pins", [...[...cur].filter((x) => ids.includes(x)), ...ids.filter((x) => !cur.has(x))].slice(0, PIN_MAX));
  done?.();
}
