// D50 🔔 Hộp thông báo (kiểu app ngân hàng): xem lại mọi thông báo đã gửi tới mình (30 ngày).
//  • Chuông trên thanh đầu + chấm đỏ số chưa đọc
//  • 2 tab: 🔵 Chưa đọc · ✓ Đã xem — bấm 1 thông báo → màn CHI TIẾT (đủ nội dung, giờ, loại, nút "Mở trang liên quan"),
//    tự đánh dấu đã xem → quay lại thì thông báo đó đã chuyển sang tab Đã xem
//  • Lọc loại (Việc · Nhắc / quá hạn · Quản lý) · ✓ Đọc hết · bấm thông báo trên điện thoại (sw.js ?nid=) → mở thẳng màn chi tiết
import { $, esc, toast, modal, vnToday, addDays } from "./ui.js";
import { sb, S, rpc, errMsg } from "./store.js";

const KIND = {
  new: ["📌", "Việc mới", "job", "#2563eb"], soon: ["⏰", "Sắp tới hạn", "nag", "#d97706"], near: ["⏰", "Sắp hết hạn", "nag", "#d97706"],
  over: ["⚠️", "Quá hạn", "nag", "#dc2626"], nag: ["⚠️", "Nhắc lại", "nag", "#dc2626"], shift: ["🕑", "Vào ca", "job", "#0891b2"],
  manual: ["🔔", "Quản lý nhắc", "ql", "#7c3aed"], escalate: ["🚨", "Cần xử lý", "ql", "#dc2626"], slotend: ["🔚", "Hết ca", "ql", "#475569"],
  agent: ["📥", "Trợ lý vận hành", "ql", "#0f766e"], advisor: ["📊", "Cố vấn", "ql", "#0f766e"], event: ["📣", "Sự kiện", "job", "#db2777"], other: ["🔔", "Thông báo", "job", "#475569"],
};
const CAT = [["all", "Tất cả"], ["job", "📌 Việc"], ["nag", "⏰ Nhắc / quá hạn"], ["ql", "🛂 Quản lý"]];
const kindOf = (k) => KIND[k] || KIND.other;
const myId = () => (S.me?.viewAs?.role === "employee" ? S.me.staff_id : S.realMe?.staff_id || S.me?.staff_id) || null;   // D72: xem như NV → hộp thông báo của NV đó
const vnAt = (iso) => { const d = new Date(Date.parse(iso) + 7 * 36e5).toISOString(); return { date: d.slice(0, 10), hm: d.slice(11, 16) }; };
const DOW = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
const dm = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const dayLabel = (d) => { const t = vnToday(); if (d === t) return "Hôm nay"; if (d === addDays(t, -1)) return "Hôm qua"; return `${DOW[new Date(d + "T00:00:00Z").getUTCDay()]}, ${dm(d)}`; };
const ago = (iso) => { const m = Math.floor((Date.now() - Date.parse(iso)) / 60000); if (m < 1) return "Vừa xong"; if (m < 60) return `${m} phút trước`; return vnAt(iso).hm; };
const DEFPAGE = { new: "#today", soon: "#today", near: "#today", over: "#today", nag: "#today", shift: "#today", manual: "#today", escalate: "#duyet", agent: "#duyet", slotend: "#jobs", advisor: "#advisor" };
const goHash = (url, kind) => { let h = ""; try { h = url ? new URL(url, location.href).hash || "" : ""; } catch { /* bỏ qua */ } return h || DEFPAGE[kind] || ""; };
// biểu tượng đã có ở ô màu bên trái → bỏ emoji đầu tiêu đề cho gọn
const clean = (s) => String(s || "").replace(/^(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|\uFE0F|\u200D|\s)+/u, "").trim();
const ST = { todo: ["Chưa nộp", "warn"], done: ["Đã nộp", "ok"], missed: ["Bỏ lỡ", "bad"] };
const jobCache = new Map();
const PAGE = { "#today": "🏠 Hôm nay", "#jobs": "📋 Giao việc", "#duyet": "📥 Duyệt", "#report": "📝 Báo cáo", "#advisor": "📊 Cố vấn", "#qlwork": "🗂️ Công việc", "#plan": "🎯 Kế hoạch", "#store": "🏪 Siêu thị", "#ranking": "🏆 Xếp hạng" };
// nội dung: link bấm được, giờ / ngày / tiền nổi bật, dòng "• …" thành danh sách
function richBody(s) {
  const URL_RE = /(https?:\/\/[^\s<>"']+)/g;
  return String(s || "").split("\n").map((ln) => {
    const t = ln.trim(); if (!t) return `<div class="nd-sp"></div>`;
    let h = "", last = 0;
    for (const m of t.matchAll(URL_RE)) { h += esc(t.slice(last, m.index)); const u = m[0].replace(/[.,;)]+$/, ""); h += `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https?:\/\//, "").slice(0, 48))}${u.length > 56 ? "…" : ""}</a>`; last = m.index + u.length; }
    h += esc(t.slice(last));
    h = h.replace(/(\b\d{1,2}:\d{2}\b|\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b)/g, "<b>$1</b>").replace(/([+−-]?\d[\d.,]*\s?⭐)/g, '<b class="nd-star">$1</b>');
    return /^[•\-–]\s*/.test(t) ? `<div class="nd-li">${h.replace(/^[•\-–]\s*/, "")}</div>` : `<div>${h}</div>`;
  }).join("");
}

let list = [], unread = 0, tab = "unread", cat = "all", timer = null, view = null;

async function load() {
  const sid = myId(); if (!sid) { list = []; unread = 0; return; }
  const from = new Date(Date.now() - 30 * 864e5).toISOString();
  const { data, error } = await sb.from("push_log").select("id,at,kind,title,body,url,read_at,job_ids").eq("staff_id", sid).gte("at", from).order("at", { ascending: false }).limit(300);
  if (error) throw error;
  list = data || []; unread = list.filter((x) => !x.read_at).length;
}
function badge() {
  const b = $("#btnNotif"); if (!b) return;
  b.innerHTML = `🔔${unread ? `<span class="nt-dot">${unread > 99 ? "99+" : unread}</span>` : ""}`;
  b.title = unread ? `${unread} thông báo chưa đọc` : "Thông báo";
}
// D57: mỗi phút chỉ hỏi SỐ chưa đọc (không tải cả danh sách); danh sách tải khi mở chuông
export async function refreshNotif() {
  const sid = myId(); if (!sid || document.hidden) return;
  const { count, error } = await sb.from("push_log").select("id", { count: "exact", head: true }).eq("staff_id", sid).is("read_at", null).gte("at", new Date(Date.now() - 30 * 864e5).toISOString());
  if (!error) { unread = count || 0; badge(); }
}

async function markRead(ids) {
  if (S.me?.viewAs) return;   // D72: xem thử không đánh dấu đã đọc thay
  const now = new Date().toISOString();
  list.forEach((x) => { if (!x.read_at && (!ids || ids.includes(x.id))) x.read_at = now; });
  unread = list.filter((x) => !x.read_at).length; badge();
  try { await rpc("notif_read", { p_ids: ids || null }); } catch (e) { toast(errMsg(e)); }
}

// ---------- danh sách ----------
function rowHtml(x) {
  const [ic, lb, , col] = kindOf(x.kind);
  return `<button type="button" class="nt-row${x.read_at ? "" : " unread"}" data-nid="${x.id}">
    <span class="nt-ic" style="--c:${col}">${ic}</span>
    <span class="nt-b"><span class="nt-top"><span class="nt-k" style="color:${col}">${esc(lb)}</span><span class="nt-time">${esc(ago(x.at))}</span></span>
      <span class="nt-t">${esc(clean(x.title) || lb)}</span>
      ${x.body ? `<span class="nt-m">${esc(String(x.body).replace(/\s*\n\s*/g, " · "))}</span>` : ""}</span>
    <span class="nt-chev">›</span></button>`;
}
function listHtml() {
  const seen = list.filter((x) => x.read_at).length;
  const show = list.filter((x) => (tab === "unread" ? !x.read_at : !!x.read_at) && (cat === "all" || kindOf(x.kind)[2] === cat));
  const days = new Map(); for (const x of show) { const d = vnAt(x.at).date; days.set(d, [...(days.get(d) || []), x]); }
  return `<div class="nt-head"><h2>Thông báo</h2><span class="grow"></span>
      ${unread ? `<button type="button" class="nt-link" data-act="all">Đọc hết</button>` : ""}<button type="button" class="nt-x" data-v="cancel" aria-label="Đóng">✕</button></div>
    <div class="nt-tabs"><button type="button" class="${tab === "unread" ? "on" : ""}" data-tab="unread">Chưa đọc${unread ? ` <span class="nt-cnt">${unread}</span>` : ""}</button>
      <button type="button" class="${tab === "seen" ? "on" : ""}" data-tab="seen">Đã xem${seen ? ` <span class="nt-cnt mute">${seen}</span>` : ""}</button></div>
    <div class="nt-cats">${CAT.map(([k, l]) => `<button type="button" class="${cat === k ? "on" : ""}" data-cat="${k}">${l}</button>`).join("")}</div>
    <div class="nt-scroll">${show.length ? [...days.entries()].map(([d, l]) => `<div class="nt-day">${dayLabel(d)}</div><div class="nt-group">${l.map(rowHtml).join("")}</div>`).join("")
      : `<div class="nt-empty"><div class="nt-empty-ic">${tab === "unread" ? "✅" : "📭"}</div><b>${tab === "unread" ? "Bạn đã xem hết thông báo" : "Chưa có thông báo đã xem"}</b><span>${tab === "unread" ? "Thông báo mới sẽ hiện ở đây." : "Thông báo đã mở sẽ chuyển sang đây (lưu 30 ngày)."}</span></div>`}</div>`;
}

// ---------- chi tiết ----------
function detailHtml(x) {
  const [ic, lb, , col] = kindOf(x.kind), t = vnAt(x.at), h = goHash(x.url, x.kind), pg = PAGE[h] || "trang liên quan", jobs = jobCache.get(x.id);
  return `<div class="nt-head"><button type="button" class="nt-back" data-act="back" aria-label="Quay lại">‹</button><h2>Chi tiết thông báo</h2><span class="grow"></span><button type="button" class="nt-x" data-v="cancel" aria-label="Đóng">✕</button></div>
    <div class="nt-scroll"><div class="nd-card">
      <div class="nd-hero" style="--c:${col}"><span class="nd-ic">${ic}</span><span class="nd-kind">${esc(lb)}</span></div>
      <h3 class="nd-title">${esc(clean(x.title) || lb)}</h3>
      <div class="nd-time">🕑 ${t.hm} · ${dayLabel(t.date)}${t.date !== vnToday() && dayLabel(t.date).indexOf("/") < 0 ? ` (${dm(t.date)})` : ""}</div>
      ${x.body ? `<div class="nd-body">${richBody(x.body)}</div>` : ""}
      ${jobs?.length ? `<div class="nd-sec">Việc liên quan · ${jobs.length}</div><div class="nd-jobs">${jobs.map((j) => { const s = ST[j.status] || [j.status, "mute"], d = vnAt(j.due_at); return `<div class="nd-job"><span class="nd-jt">${esc(j.title)}</span><span class="nd-jm">Hạn ${d.hm} ${dm(d.date)} · <span class="pill ${s[1]}">${esc(s[0])}</span></span></div>`; }).join("")}</div>` : ""}
      ${!x.body && !jobs?.length ? `<div class="nd-body"><span class="muted">${(x.job_ids || []).length ? "Đang tải việc liên quan…" : "Thông báo này chỉ có tiêu đề (gửi trước khi tool lưu nội dung)."}</span></div>` : ""}
      ${h ? `<button type="button" class="btn nd-go" data-v="go:${x.id}">Mở ${esc(pg)} ›</button>` : ""}
    </div>
    <div class="nd-nav">${navBtn(x, -1)}${navBtn(x, 1)}</div></div>`;
}
function navBtn(x, d) {
  const i = list.indexOf(x), y = list[i + d];
  return y ? `<button type="button" class="nt-link" data-open="${y.id}">${d < 0 ? "‹ Mới hơn" : "Cũ hơn ›"}</button>` : `<span></span>`;
}

function paint() { const w = $("#ntWrap"); if (!w) return; const x = view ? list.find((y) => y.id === view) : null; w.className = "nt-wrap" + (x ? " detail" : ""); w.innerHTML = x ? detailHtml(x) : listHtml(); w.scrollTop = 0; }
async function loadJobs(x) {
  const ids = (x.job_ids || []).slice(0, 30); if (!ids.length || jobCache.has(x.id)) return;
  const { data } = await sb.from("jobs").select("id,title,due_at,status").in("id", ids).order("due_at");
  jobCache.set(x.id, data || []); if (view === x.id) paint();
}
async function openDetail(id) { const x = list.find((y) => y.id === id); if (!x) return; view = id; paint(); loadJobs(x); if (!x.read_at) await markRead([id]); }

export async function openNotif(focus = null) {
  try { await load(); } catch (e) { toast(errMsg(e)); return; }
  view = focus && list.some((x) => x.id === focus) ? focus : null;
  if (!view && !unread && tab === "unread" && list.length) tab = "seen";
  const v = await modal(`<div id="ntWrap" class="nt-wrap"></div>`, { onOpen: () => {} });
  view = null; tab = unread ? "unread" : tab;
  if (typeof v === "string" && v.startsWith("go:")) {
    const x = list.find((y) => y.id === Number(v.slice(3))); const h = goHash(x?.url, x?.kind);
    if (h) { if (location.hash === h) window.dispatchEvent(new HashChangeEvent("hashchange")); else location.hash = h; }
  }
  badge();
}
function bindBox() {
  const m = $("#modal"); if (!m || m.dataset.ntBound) return; m.dataset.ntBound = "1";
  // modal() điền nội dung rồi mới hiện → vẽ ngay khi thấy #ntWrap rỗng
  new MutationObserver(() => { const w = $("#ntWrap"); if (w && !w.childElementCount) { paint(); if (view) { const x = list.find((y) => y.id === view); if (x) { loadJobs(x); if (!x.read_at) markRead([view]); } } } }).observe($("#modalBody"), { childList: true });
  m.addEventListener("click", async (e) => {
    const box = e.target.closest("#ntWrap"); if (!box || e.target.closest("[data-v]")) return;
    const g = (s) => e.target.closest(s);
    if (g("[data-tab]")) { tab = g("[data-tab]").dataset.tab; paint(); return; }
    if (g("[data-cat]")) { cat = g("[data-cat]").dataset.cat; paint(); return; }
    if (g("[data-act=all]")) { await markRead(null); paint(); toast("Đã đánh dấu đọc hết"); return; }
    if (g("[data-act=back]")) { view = null; paint(); return; }
    const o = g("[data-open]") || g("[data-nid]"); if (o) { await openDetail(Number(o.dataset.open || o.dataset.nid)); }
  });
}

export function initNotif() {
  const b = $("#btnNotif"); if (!b) return;
  bindBox();
  if (!b.dataset.bound) { b.dataset.bound = "1"; b.onclick = () => openNotif(); }
  refreshNotif();
  clearInterval(timer); timer = setInterval(refreshNotif, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshNotif(); });
  // bấm thông báo trên điện thoại → ?nid= → mở thẳng màn chi tiết
  const p = new URLSearchParams(location.search), nid = Number(p.get("nid"));
  if (nid) {
    p.delete("nid"); history.replaceState(null, "", location.pathname + (p.toString() ? "?" + p : "") + location.hash);
    setTimeout(() => openNotif(nid), 600);
  }
}

// xem thử giao diện với dữ liệu mẫu (kiểm tra, không ghi gì)
export function _ntPreview(rows, id = null) { list = rows; unread = rows.filter((x) => !x.read_at).length; view = id; bindBox(); modal(`<div id="ntWrap" class="nt-wrap"></div>`); }
