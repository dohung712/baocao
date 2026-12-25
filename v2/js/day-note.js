// D157 Phần NV ghi thêm trong báo cáo cuối ngày: giải trình môn từ 3 ngày chưa về số + việc tìm khách hàng.
// st do pages/report.js giữ: st.miss (ngày liền chưa về trước hôm nay của từng môn; null = không đọc được, ẩn cả phần này), st.leads, st.why
import { $, $$, esc, toast } from "./ui.js";
import { rpc, errMsg, isManager } from "./store.js";
import { RED_DAYS, REASONS, whyBad } from "./lib-day.js";

export async function loadNote(st) {
  st.miss = null; st.leads = { n: "", hen: "", note: "" }; st.why = {};
  try {
    const r = await rpc("day_note_get", { p_staff: st.staffId, p_date: st.date }), l = r?.note?.leads;
    st.miss = r?.miss || {}; if (l) st.leads = { n: String(l.n ?? 0), hen: String(l.hen ?? 0), note: l.note || "" };
    for (const w of r?.note?.why || []) st.why[w.n] = w.t;
  } catch (e) { console.warn("Giải trình, tìm khách:", e); }
}
// Số ngày liền chưa về, tính cả ngày đang báo cáo. Nhập đủ target thì về 0.
export const daysOf = (st, it) => (!st.miss || Number(st.inputs[it.name] || 0) >= Number(it.target) ? 0 : (st.miss[it.name] || 0) + 1);
const reds = (st) => (st.form?.items || []).map((it) => ({ it, d: daysOf(st, it) })).filter((x) => x.d >= RED_DAYS).sort((a, b) => (a.it.noPen ? 1 : 0) - (b.it.noPen ? 1 : 0) || b.d - a.d);

export const noteHtml = () => `<div id="whyCard"></div>`;
export const leadHtml = (st) => (!st.miss ? "" : `<div class="card ld" id="leadCard" style="margin-top:12px"><div class="card-h"><h3>Tìm khách hàng hôm nay <span class="req">* bắt buộc</span></h3><span class="tiny muted">không có ghi 0</span></div>
  <div class="ld-n"><label>Khách đã gọi, nhắn, gặp<input type="number" min="0" max="999" step="1" inputmode="numeric" data-ld="n" value="${esc(st.leads.n)}" placeholder="0"></label>
    <label>Khách hẹn tới hoặc đã chốt<input type="number" min="0" max="999" step="1" inputmode="numeric" data-ld="hen" value="${esc(st.leads.hen)}" placeholder="0"></label></div>
  <label class="ld-t">Tìm khách bằng cách nào<textarea rows="2" maxlength="600" data-ld="note" placeholder="VD: gọi khách cũ hết hạn trả góp, đăng nhóm Zalo chung cư">${esc(st.leads.note)}</textarea></label></div>`);

// Tô đỏ dòng môn + vẽ lại khung giải trình khi danh sách môn đỏ đổi (không vẽ lại khi đang gõ lời giải trình)
export function paintRed(st) {
  if (!st.miss) return; const l = reds(st), by = new Map(l.map((x) => [x.it.name, x.d]));
  $$("#rRows tr[data-row]").forEach((tr) => { const d = by.get(tr.dataset.row), nm = tr.querySelector("td.item"); tr.classList.toggle("red", !!d); let t = nm.querySelector(".red-t"); if (!d) return t?.remove(); if (!t) { t = document.createElement("span"); t.className = "red-t"; nm.append(t); } t.textContent = `${d} ngày liền chưa về số`; });
  const el = $("#whyCard"), key = l.map((x) => x.it.name).join("|"); if (!el || el.dataset.key === key) return; el.dataset.key = key;
  el.innerHTML = !l.length ? "" : `<div class="card why" style="margin-top:12px"><div class="card-h"><h3>Giải trình ${l.length} môn từ ${RED_DAYS} ngày chưa về số</h3><span class="tiny muted">vì sao, và mai làm gì</span></div>
    ${l.map(({ it, d }, i) => `<div class="why-i" data-wi="${i}"><div class="why-h"><b>${esc(it.name)}</b><span>${d} ngày${it.noPen ? ", không bắt buộc" : ""}</span></div>
      <div class="chips">${REASONS.map((r) => `<button type="button" class="chip" data-wr="${esc(r)}">${esc(r)}</button>`).join("")}</div>
      <textarea rows="2" maxlength="300" aria-label="Giải trình ${esc(it.name)}" placeholder="Lý do, mai làm gì">${esc(st.why[it.name] || "")}</textarea><small class="why-e" hidden></small></div>`).join("")}</div>`;
  el.oninput = (e) => { const b = e.target.closest("[data-wi]"); if (!b) return; st.why[l[b.dataset.wi].it.name] = e.target.value; b.querySelector(".why-e").hidden = true; };
  el.onclick = (e) => { const c = e.target.closest("[data-wr]"); if (!c) return; const b = c.closest("[data-wi]"), t = b.querySelector("textarea"), old = t.value.replace(/^[^,]*, mai ?/, ""); t.value = `${c.dataset.wr}, mai ${REASONS.some((r) => old.startsWith(r)) ? "" : old}`; st.why[l[b.dataset.wi].it.name] = t.value; t.focus(); t.setSelectionRange(t.value.length, t.value.length); b.querySelector(".why-e").hidden = true; };
}
export function bindLead(st) { $("#leadCard")?.addEventListener("input", (e) => { const k = e.target.dataset.ld; if (k) { st.leads[k] = e.target.value; $("#leadCard").classList.remove("miss"); } }); }

const stopAt = (el, msg) => { el?.scrollIntoView({ block: "center", behavior: "smooth" }); el?.querySelector?.("textarea,input")?.focus({ preventScroll: true }); toast(msg, 4500); return false; };
// Kiểm trước khi gửi: NV phải ghi đủ, QL nộp hộ thì không bắt buộc
export function checkNote(st) {
  if (!st.miss) return true; const n = Number(st.leads.n || 0), h = Number(st.leads.hen || 0), mg = isManager();
  if (![n, h].every((v) => Number.isInteger(v) && v >= 0 && v <= 999)) return stopAt($("#leadCard"), "Số khách phải là số nguyên từ 0 tới 999");
  if (h > n) return stopAt($("#leadCard"), "Khách hẹn không thể nhiều hơn khách đã liên hệ");
  if (mg) return true;
  const l = reds(st);
  for (let i = 0; i < l.length; i++) { if (l[i].it.noPen) continue; const bad = whyBad(st.why[l[i].it.name]); if (bad) { const b = $(`#whyCard [data-wi="${i}"]`), e = b?.querySelector(".why-e"); if (e) { e.textContent = bad; e.hidden = false; } return stopAt(b, `${l[i].it.name}: ${bad.toLowerCase()}`); } }
  if (st.leads.n === "") { $("#leadCard")?.classList.add("miss"); return stopAt($("#leadCard"), "Ghi số khách đã liên hệ hôm nay, không có ghi 0"); }
  if (n > 0 && st.leads.note.trim().length < 10) { $("#leadCard")?.classList.add("miss"); return stopAt($("#leadCard .ld-t"), "Ghi rõ tìm khách bằng cách nào"); }
  return true;
}
export async function saveNote(st) {
  if (!st.miss) return; const red = new Set(reds(st).map((x) => x.it.name)), why = Object.entries(st.why).filter(([n, t]) => red.has(n) && t.trim()).map(([n, t]) => ({ n, t: t.trim() }));
  if (isManager() && st.leads.n === "" && !why.length) return;   // QL nộp hộ, không ghi gì
  try { await rpc("day_note_save", { p_staff: st.staffId, p_date: st.date, p_leads: { n: Number(st.leads.n || 0), hen: Number(st.leads.hen || 0), note: st.leads.note.trim() }, p_why: why }); }
  catch (e) { throw new Error("Giải trình, tìm khách chưa lưu được: " + errMsg(e)); }
}
export const noteText = (st) => { if (!st.miss) return []; const l = reds(st).filter((x) => st.why[x.it.name]?.trim()); return [...(st.leads.n !== "" ? [`Tìm khách: ${Number(st.leads.n)} đã liên hệ, ${Number(st.leads.hen || 0)} hẹn${st.leads.note.trim() ? ` (${st.leads.note.trim()})` : ""}`] : []), ...l.map((x) => `Giải trình ${x.it.name} (${x.d} ngày chưa về): ${st.why[x.it.name].trim()}`)]; };
