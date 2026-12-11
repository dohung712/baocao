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

// Ô chưa hoàn tất = chưa về số (không có achieved_at) HOẶC chưa cam kết HOẶC còn hành động chưa làm
function cell(r, jobs) {
  if (!r) return `<td style="${TD};color:#bbb">·</td>`;
  const cur = r.cur_pct ?? r.pct_now, as = acts(r, jobs);
  const aTxt = as.map((j) => `${esc([...j.title][0] || "•")}${jobMark(j)}`).join(" ");
  const lack = as.some((j) => j.status !== "done");
  if (r.achieved_at) return `<td style="${TD};background:#e8f7ec;color:#157a35">🏆 ${esc(String(r.cur_pct ?? r.pct_new ?? cur ?? ""))}%${aTxt ? `<br><span style="font-size:11px">${aTxt}</span>` : ""}</td>`;
  const cm = isCm(r);
  const main = cm ? `${esc(String(cur ?? "?"))}% → <span style="color:#c0392b">${esc(String(r.target_pct ?? "?"))}%</span>` : `${esc(String(cur ?? "?"))}% → ?`;
  const sub = cm ? aTxt : `<span style="color:#c0392b">chưa cam kết</span>`;
  return `<td style="${TD};background:#fff1ea;font-weight:800">${main}${sub ? `<br><span style="font-size:11px;font-weight:700">${sub}</span>` : ""}</td>`;
}
const TD = "border:1px solid #d9dde5;padding:5px 6px;text-align:center;font-size:13px;vertical-align:middle;min-width:84px";
const TH = "border:1px solid #c9cfda;padding:6px 6px;background:#f1f4f9;font-size:12px;text-align:center;vertical-align:middle";

export function tableHtml(rows, rd, jobs, nameOf) {
  const list = rows || [];
  if (!list.length) return `<p class="small muted">Vòng này chưa có dòng nào.</p>`;
  const cnt = new Map(); for (const r of list) cnt.set(r.item, (cnt.get(r.item) || 0) + 1);
  const items = [...cnt.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi")).map(([k]) => k);
  const by = new Map(); for (const r of list) by.set(r.staff_id, [...(by.get(r.staff_id) || []), r]);
  const incomplete = (l) => l.filter((r) => !r.achieved_at || !isCm(r) || acts(r, jobs).some((j) => j.status !== "done")).length;
  const staff = [...by.entries()].sort((a, b) => incomplete(b[1]) - incomplete(a[1]) || String(nameOf(a[0])).localeCompare(String(nameOf(b[0])), "vi"));
  const modeOf = (l) => { const m = new Map(); for (const r of l) if (r.pct_expected != null) m.set(r.pct_expected, (m.get(r.pct_expected) || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]; };
  const through = list.map((r) => r.cur_through).filter(Boolean).sort().pop();
  const rowsHtml = staff.map(([sid, l]) => {
    const n = incomplete(l), ex = modeOf(l);
    return `<tr><td style="${TD};text-align:left;font-weight:700;background:#fafbfd;min-width:110px">${esc(nameOf(sid))}${ex != null ? `<br><span style="font-size:11px;font-weight:400;color:#666">tiến độ ${esc(String(ex))}%</span>` : ""}</td>
      ${items.map((it) => cell(l.find((r) => r.item === it), jobs)).join("")}
      <td style="${TD};${n ? "background:#ffe0d6;font-weight:800;color:#c0392b" : "background:#e8f7ec;color:#157a35"}">${n ? `${n}/${l.length} chưa xong` : "✅ đủ"}</td></tr>`;
  }).join("");
  const total = list.length, undone = list.filter((r) => !r.achieved_at || !isCm(r) || acts(r, jobs).some((j) => j.status !== "done")).length;
  return `<div id="cmTbl" style="background:#fff;color:#111;padding:10px;display:inline-block;min-width:100%;box-sizing:border-box">
    <div style="font-size:15px;font-weight:800;margin-bottom:2px">📋 THEO DÕI CAM KẾT · ${esc(dow(rd.round_date))} ${esc(dm(rd.round_date))} → hạn ${esc(dm(rd.next_date))}</div>
    <div style="font-size:12px;color:#444;margin-bottom:6px">${through ? `Số BI tới hết ${esc(dm(through))} · ` : ""}<b style="color:#c0392b">${undone}/${total} môn chưa hoàn tất</b> (ô <b>đậm</b>, nền cam)</div>
    <table style="border-collapse:collapse;width:100%"><thead><tr><th style="${TH};text-align:left">Nhân viên</th>${items.map((it) => `<th style="${TH}">${esc(it)}</th>`).join("")}<th style="${TH}">Tổng</th></tr></thead><tbody>${rowsHtml}</tbody></table>
    <div style="font-size:11px;color:#555;margin-top:6px">Ô: <b>đang % → cam kết %</b> · 🏃 Chạy RS · 🎬 Quay video · ⏰ Tăng ca · ✅ xong · ⏳ chưa làm · ⚠️ quá hạn · 🏆 đã đạt. <b>NV trả lời trên LINE: tên + môn + % cam kết.</b></div></div>`;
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
