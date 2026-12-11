// 11/12/2026 Theo dõi cam kết dạng BẢNG GỌN để chụp gửi LINE: hàng = NV, cột = môn thi đua.
//  Ô = đang % → cam kết %, kèm hành động (🏃 chạy RS · 🎬 quay video · ⏰ tăng ca…) ✅ xong / ⏳ chưa. Môn CHƯA hoàn tất tô ĐẬM + nền cam; môn đã đạt chữ thường nền xanh.
//  NV xem ảnh trên LINE rồi trả lời cam kết ngay trong nhóm.
import { esc, dm, dow, toast } from "./ui.js";
import { shareOrDownload } from "./report-image.js";

const LIB = "https://cdn.jsdelivr.net/npm/html-to-image@1.11.11/dist/html-to-image.js";
let libP = null;
const loadLib = () => (libP ||= new Promise((res, rej) => {
  if (window.htmlToImage) return res(window.htmlToImage);
  const s = document.createElement("script"); s.src = LIB; s.async = true;
  s.onload = () => (window.htmlToImage ? res(window.htmlToImage) : rej(new Error("Không tải được công cụ chụp")));
  s.onerror = () => { libP = null; rej(new Error("Không tải được công cụ chụp (kiểm tra mạng)")); };
  document.head.appendChild(s);
}));

const isCm = (r) => r.status === "committed" || r.status === "reported";
const acts = (r, jobs) => (jobs || []).filter((j) => (r.job_ids || []).includes(j.id) && !/^🎯 Báo cáo/.test(j.title));
const jobMark = (j) => (j.status === "done" ? "✅" : j.status === "missed" ? "❌" : Date.parse(j.due_at) < Date.now() ? "⚠️" : "⏳");

// 3 mức hoàn thành cam kết (nhìn màu là biết):
//  done = 🟢 Hoàn thành (BI đã đạt mức cam kết) · near = 🟡 Gần hoàn thành (DỰ KIẾN tới hạn còn thiếu ≤ 30 điểm % hoặc ≥ 75% mức cam kết) · far = 🔴 Còn xa (hoặc chưa cam kết)
const LV = {
  done: { bg: "#d9f2e0", bd: "#2e9e4f", fg: "#14672f", ic: "🟢", name: "Hoàn thành" },
  near: { bg: "#fff4bf", bd: "#e0a800", fg: "#7a5600", ic: "🟡", name: "Gần hoàn thành" },
  far: { bg: "#ffd9d3", bd: "#d93a2b", fg: "#a3170b", ic: "🔴", name: "Còn xa" },
};
// Dự kiến tới hạn cam kết: số đang có + tốc độ TB/ngày từ đầu tháng × số ngày còn lại tới hết ngày trước hạn
export function projOf(r, rd) {
  const cur = Number(r.cur_pct ?? r.pct_now);
  if (!isFinite(cur)) return null;
  const thr = r.cur_through || null, e = thr ? Number(String(thr).slice(8, 10)) : null;
  if (!e || !rd?.next_date) return cur;
  const left = Math.max(0, Math.round((Date.parse(rd.next_date) - Date.parse(thr)) / 864e5) - 1);
  return Math.round((cur + (cur / e) * left) * 10) / 10;
}
// near: dự kiến còn thiếu ≤ 30 điểm % so với cam kết, hoặc dự kiến đã được ≥ 75% mức cam kết
export function levelOf(r, rd) {
  const tg = Number(r.target_pct), pj = projOf(r, rd);
  if (r.achieved_at) return "done";
  if (!isCm(r) || !isFinite(tg) || pj === null) return "far";
  if (Number(r.cur_pct ?? r.pct_now) >= tg) return "done";
  return tg - pj <= 30 || pj / tg >= 0.75 ? "near" : "far";
}
function cell(r, jobs, rd) {
  if (!r) return `<td style="${TD};color:#bbb">·</td>`;
  const lv = levelOf(r, rd), pj = projOf(r, rd), L = LV[lv], cur = r.cur_pct ?? r.pct_now ?? r.pct_new, tg = r.target_pct, as = acts(r, jobs);
  const aTxt = as.map((j) => `${esc([...j.title][0] || "•")}${jobMark(j)}`).join(" ");
  const cm = isCm(r), gap = cm && pj !== null && isFinite(tg - pj) ? Math.max(0, Math.round((tg - pj) * 10) / 10) : null;
  const main = lv === "done" ? `${esc(String(cur ?? ""))}%` : `${esc(String(cur ?? "?"))}% → ${cm ? esc(String(tg ?? "?")) + "%" : "?"}`;
  const tag = lv === "done" ? "Hoàn thành" : !cm ? "Chưa cam kết" : `${lv === "near" ? "Gần xong" : "Còn xa"} · dự kiến ${pj}%${gap ? ` (thiếu ${gap}%)` : " (kịp)"}`;
  return `<td style="${TD};background:${L.bg};border:2px solid ${L.bd};color:${L.fg};${lv === "done" ? "" : "font-weight:800"}">${L.ic} ${main}<br><span style="font-size:11px;font-weight:700">${tag}</span>${aTxt ? `<br><span style="font-size:11px;font-weight:600">${aTxt}</span>` : ""}</td>`;
}
const TD = "border:1px solid #d9dde5;padding:5px 6px;text-align:center;font-size:13px;vertical-align:middle;min-width:84px";
const TH = "border:1px solid #c9cfda;padding:6px 6px;background:#f1f4f9;font-size:12px;text-align:center;vertical-align:middle";

export function tableHtml(rows, rd, jobs, nameOf) {
  const list = rows || [];
  if (!list.length) return `<p class="small muted">Vòng này chưa có dòng nào.</p>`;
  const cnt = new Map(); for (const r of list) cnt.set(r.item, (cnt.get(r.item) || 0) + 1);
  const items = [...cnt.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi")).map(([k]) => k);
  const by = new Map(); for (const r of list) by.set(r.staff_id, [...(by.get(r.staff_id) || []), r]);
  const incomplete = (l) => l.filter((r) => levelOf(r, rd) !== "done").length;
  const farN = (l) => l.filter((r) => levelOf(r, rd) === "far").length;
  const staff = [...by.entries()].sort((a, b) => farN(b[1]) - farN(a[1]) || incomplete(b[1]) - incomplete(a[1]) || String(nameOf(a[0])).localeCompare(String(nameOf(b[0])), "vi"));
  const modeOf = (l) => { const m = new Map(); for (const r of l) if (r.pct_expected != null) m.set(r.pct_expected, (m.get(r.pct_expected) || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]; };
  const through = list.map((r) => r.cur_through).filter(Boolean).sort().pop();
  const rowsHtml = staff.map(([sid, l]) => {
    const ex = modeOf(l);
    return `<tr><td style="${TD};text-align:left;font-weight:700;background:#fafbfd;min-width:110px">${esc(nameOf(sid))}${ex != null ? `<br><span style="font-size:11px;font-weight:400;color:#666">tiến độ ${esc(String(ex))}%</span>` : ""}</td>
      ${items.map((it) => cell(l.find((r) => r.item === it), jobs, rd)).join("")}
      <td style="${TD};text-align:left;font-size:12px;white-space:nowrap">${["done", "near", "far"].map((k) => { const c = l.filter((r) => levelOf(r, rd) === k).length; return c ? `<div style="${k === "done" ? "" : "font-weight:800;"}color:${LV[k].fg}">${LV[k].ic} ${c} ${LV[k].name.toLowerCase()}</div>` : ""; }).join("")}</td></tr>`;
  }).join("");
  const total = list.length, cn = { done: 0, near: 0, far: 0 }; for (const r of list) cn[levelOf(r, rd)]++;
  return `<div id="cmTbl" style="background:#fff;color:#111;padding:10px;display:inline-block;min-width:100%;box-sizing:border-box">
    <div style="font-size:15px;font-weight:800;margin-bottom:2px">📋 THEO DÕI CAM KẾT · ${esc(dow(rd.round_date))} ${esc(dm(rd.round_date))} → hạn ${esc(dm(rd.next_date))}</div>
    <div style="font-size:12px;color:#444;margin-bottom:6px">${through ? `Số BI tới hết ${esc(dm(through))} · ` : ""}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:6px;font-size:13px">${["done", "near", "far"].map((k) => `<span style="background:${LV[k].bg};border:2px solid ${LV[k].bd};color:${LV[k].fg};border-radius:8px;padding:3px 10px;font-weight:800">${LV[k].ic} ${LV[k].name}: ${cn[k]}/${total}</span>`).join("")}</div>
    <table style="border-collapse:collapse;width:100%"><thead><tr><th style="${TH};text-align:left">Nhân viên</th>${items.map((it) => `<th style="${TH}">${esc(it)}</th>`).join("")}<th style="${TH}">Tổng</th></tr></thead><tbody>${rowsHtml}</tbody></table>
    <div style="font-size:11px;color:#555;margin-top:6px">🟢 Hoàn thành = đã đạt mức cam kết · 🟡 Gần hoàn thành = dự kiến tới hạn còn thiếu ≤ 30 điểm % (hoặc đạt ≥ 75% cam kết) · 🔴 Còn xa = thiếu nhiều hoặc chưa cam kết. Ô: <b>đang % → cam kết %</b> · 🏃 Chạy RS · 🎬 Quay video · ⏰ Tăng ca · ✅ xong · ⏳ chưa làm · ⚠️ quá hạn. <b>NV trả lời trên LINE: tên + môn + % cam kết.</b></div></div>`;
}

export function bindTable(el, rd) {
  const node = () => el.querySelector("#cmTbl");
  const blob = async () => { const n = node(); if (!n) throw new Error("Chưa có bảng"); const h = await loadLib(); return h.toBlob(n, { pixelRatio: 2, backgroundColor: "#ffffff", cacheBust: true }); };
  const name = `cam-ket-${rd.round_date}.png`;
  const run = async (b, fn) => { const old = b.textContent; b.disabled = true; b.textContent = "⏳"; try { await fn(); } catch (e) { toast("⚠️ " + (e?.message || e), 4000); } b.disabled = false; b.textContent = old; };
  el.querySelector("[data-tblshare]")?.addEventListener("click", (e) => run(e.currentTarget, async () => { const r = await shareOrDownload(await blob(), name); if (r === "shared") toast("Đã mở bảng chia sẻ — chọn LINE"); }));
  el.querySelector("[data-tblcopy]")?.addEventListener("click", (e) => run(e.currentTarget, async () => {
    if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") { await shareOrDownload(await blob(), name); return; }
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob() })]); toast("Đã chép ảnh — dán (Ctrl+V) vào LINE", 3500);
  }));
}
