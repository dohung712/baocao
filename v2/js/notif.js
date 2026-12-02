// D50 🔔 Hộp thông báo: xem lại mọi thông báo đã gửi tới mình (30 ngày) — đơn giản, dễ nhìn.
//  • Chuông trên thanh đầu + chấm đỏ số chưa đọc · bấm mở danh sách theo ngày (Hôm nay / Hôm qua / …)
//  • Lọc: Tất cả · Chưa đọc · Việc · Nhắc / quá hạn · Quản lý · bấm 1 thông báo: xem đủ nội dung + nút "Mở" đúng trang, tự đánh dấu đã đọc
//  • Bấm thông báo trên điện thoại (sw.js thêm ?nid=) → tool mở lại đúng thông báo đó
import { $, esc, toast, modal, vnToday, addDays } from "./ui.js";
import { sb, S, rpc, errMsg } from "./store.js";

const KIND = {
  new: ["📌", "Việc mới", "job"], soon: ["⏰", "Sắp tới hạn", "nag"], near: ["⏰", "Sắp hết hạn", "nag"], over: ["⚠️", "Quá hạn", "nag"], nag: ["⚠️", "Nhắc lại", "nag"],
  shift: ["🕑", "Vào ca", "job"], manual: ["🔔", "QL nhắc", "ql"], escalate: ["🚨", "Cần xử lý", "ql"], slotend: ["🔚", "Hết ca", "ql"], agent: ["📥", "Trợ lý vận hành", "ql"],
  advisor: ["📊", "Cố vấn", "ql"], event: ["📣", "Sự kiện", "job"], other: ["🔔", "Thông báo", "job"],
};
const FIL = [["all", "Tất cả"], ["unread", "Chưa đọc"], ["job", "📌 Việc"], ["nag", "⏰ Nhắc / quá hạn"], ["ql", "🛂 Quản lý"]];
const kindOf = (k) => KIND[k] || KIND.other;
const myId = () => S.realMe?.staff_id || S.me?.staff_id || null;
const vnAt = (iso) => { const d = new Date(Date.parse(iso) + 7 * 36e5).toISOString(); return { date: d.slice(0, 10), hm: d.slice(11, 16) }; };
const DOW = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const dayLabel = (d) => { const t = vnToday(); if (d === t) return "Hôm nay"; if (d === addDays(t, -1)) return "Hôm qua"; return `${DOW[new Date(d + "T00:00:00Z").getUTCDay()]} ${d.slice(8, 10)}/${d.slice(5, 7)}`; };
const goHash = (url) => { try { const u = new URL(url, location.href); return u.hash || ""; } catch { return ""; } };

let list = [], unread = 0, fil = "all", timer = null;

async function load() {
  const sid = myId(); if (!sid) { list = []; unread = 0; return; }
  const from = new Date(Date.now() - 30 * 864e5).toISOString();
  const { data, error } = await sb.from("push_log").select("id,at,kind,title,body,url,read_at").eq("staff_id", sid).gte("at", from).order("at", { ascending: false }).limit(300);
  if (error) throw error;
  list = data || []; unread = list.filter((x) => !x.read_at).length;
}
function badge() {
  const b = $("#btnNotif"); if (!b) return;
  b.innerHTML = `🔔${unread ? `<span class="nt-dot">${unread > 99 ? "99+" : unread}</span>` : ""}`;
  b.title = unread ? `${unread} thông báo chưa đọc` : "Thông báo";
}
export async function refreshNotif() { try { await load(); badge(); } catch { /* bỏ qua */ } }

async function markRead(ids) {
  const now = new Date().toISOString();
  list.forEach((x) => { if (!x.read_at && (!ids || ids.includes(x.id))) x.read_at = now; });
  unread = list.filter((x) => !x.read_at).length; badge();
  try { await rpc("notif_read", { p_ids: ids || null }); } catch (e) { toast(errMsg(e)); }
}

function rowHtml(x, open) {
  const [ic, lb] = kindOf(x.kind), t = vnAt(x.at), href = goHash(x.url || "");
  return `<div class="nt-row${x.read_at ? "" : " unread"}${open ? " open" : ""}" data-nid="${x.id}">
    <div class="nt-ic">${ic}</div>
    <div class="nt-b"><div class="nt-t">${esc(x.title || lb)}</div>
      ${x.body ? `<div class="nt-m${open ? "" : " clip"}">${esc(x.body)}</div>` : ""}
      <div class="nt-f"><span class="nt-k">${esc(lb)}</span> · ${t.hm}${open && href ? ` <button type="button" class="btn small" data-v="go:${x.id}">Mở ›</button>` : ""}</div></div>
    ${x.read_at ? "" : `<span class="nt-new" title="Chưa đọc"></span>`}</div>`;
}
function bodyHtml(focus) {
  const show = list.filter((x) => fil === "all" ? true : fil === "unread" ? !x.read_at : kindOf(x.kind)[2] === fil);
  const days = new Map(); for (const x of show) { const d = vnAt(x.at).date; days.set(d, [...(days.get(d) || []), x]); }
  return `<div class="nt-chips">${FIL.map(([k, l]) => `<button type="button" class="chip${fil === k ? " on" : ""}" data-f="${k}">${l}${k === "unread" && unread ? ` (${unread})` : ""}</button>`).join("")}</div>
    ${show.length ? [...days.entries()].map(([d, l]) => `<div class="nt-day">${dayLabel(d)} · ${l.length}</div>${l.map((x) => rowHtml(x, x.id === focus)).join("")}`).join("")
      : `<div class="empty" style="padding:28px 8px">${fil === "unread" ? "🎉 Đã đọc hết thông báo." : "Chưa có thông báo nào trong 30 ngày qua."}</div>`}
    <p class="tiny muted" style="margin:10px 2px 0">Lưu 30 ngày · thông báo trước 02/12/2026 chỉ có tiêu đề.</p>`;
}

export async function openNotif(focus = null) {
  try { await load(); } catch (e) { toast(errMsg(e)); return; }
  if (focus && !list.some((x) => x.id === focus)) focus = null;
  let open = focus;
  const v = await modal(`<div class="nt-wrap"><div class="nt-h"><h2>🔔 Thông báo</h2><span class="grow"></span>
      <button type="button" class="btn small ghost" data-act="all" ${unread ? "" : "disabled"}>✓ Đọc hết</button><button type="button" class="btn small ghost" data-v="cancel" aria-label="Đóng">✕</button></div>
    <div id="ntBody">${bodyHtml(open)}</div></div>`, { onOpen: () => {} });
  if (typeof v === "string" && v.startsWith("go:")) {
    const x = list.find((y) => y.id === Number(v.slice(3))); const h = goHash(x?.url || "");
    if (h) { if (location.hash === h) window.dispatchEvent(new HashChangeEvent("hashchange")); else location.hash = h; }
  }
  badge();
}
// gắn sự kiện (modal dùng data-v để đóng; nút trong hộp thông báo dùng data-f / data-act / data-nid)
function bindBox() {
  const m = $("#modal"); if (!m || m.dataset.ntBound) return; m.dataset.ntBound = "1";
  m.addEventListener("click", async (e) => {
    const box = e.target.closest(".nt-wrap"); if (!box || e.target.closest("[data-v]")) return;
    const f = e.target.closest("[data-f]"); if (f) { fil = f.dataset.f; $("#ntBody").innerHTML = bodyHtml(null); return; }
    if (e.target.closest("[data-act=all]")) { await markRead(null); $("#ntBody").innerHTML = bodyHtml(null); box.querySelector("[data-act=all]").disabled = true; return; }
    const r = e.target.closest("[data-nid]"); if (!r) return;
    const id = Number(r.dataset.nid), x = list.find((y) => y.id === id); if (!x) return;
    const wasOpen = r.classList.contains("open");
    box.querySelectorAll(".nt-row.open").forEach((o) => { const y = list.find((z) => z.id === Number(o.dataset.nid)); if (y) o.outerHTML = rowHtml(y, false); });
    if (!x.read_at) await markRead([id]);
    const cur = box.querySelector(`[data-nid="${id}"]`); if (cur) cur.outerHTML = rowHtml(x, !wasOpen);
    const all = box.querySelector("[data-act=all]"); if (all) all.disabled = !unread;
  });
}

export function initNotif() {
  const b = $("#btnNotif"); if (!b) return;
  bindBox();
  if (!b.dataset.bound) { b.dataset.bound = "1"; b.onclick = () => openNotif(); }
  refreshNotif();
  clearInterval(timer); timer = setInterval(refreshNotif, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshNotif(); });
  // bấm thông báo trên điện thoại → ?nid= → mở lại đúng thông báo
  const p = new URLSearchParams(location.search), nid = Number(p.get("nid"));
  if (nid) {
    p.delete("nid"); history.replaceState(null, "", location.pathname + (p.toString() ? "?" + p : "") + location.hash);
    setTimeout(async () => { await rpc("notif_read", { p_ids: [nid] }).catch(() => {}); openNotif(nid); }, 600);
  }
}
