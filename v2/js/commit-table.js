// 11/12/2026 Theo dõi cam kết dạng BẢNG GỌN để chụp gửi LINE: hàng = NV, cột = môn thi đua.
//  Ô = đang % → cam kết %, kèm hành động (🏃 chạy RS · 🎬 quay video · ⏰ tăng ca…) ✅ xong / ⏳ chưa. Môn CHƯA hoàn tất tô ĐẬM + nền cam; môn đã đạt chữ thường nền xanh.
//  NV xem ảnh trên LINE rồi trả lời cam kết ngay trong nhóm.
import { esc, dm, dow, toast, shortName } from "./ui.js";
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

// Tên môn rút gọn cho bảng (không có trong danh sách thì cắt gọn tự động)
const ABBR = [[/Bảo hiểm NCC/i, "BH NCC"], [/Bảo hiểm Tổng/i, "BH Tổng"], [/Loa Phụ Kiện/i, "Loa PK"], [/Homecredit/i, "TC Home Credit"], [/Trả chậm FE/i, "TC FE/SS"],
  [/Android/i, "ĐT Android"], [/Vivo/i, "Vivo-Realme"], [/OPPO/i, "OPPO"], [/Avapos|SIM/i, "Avapos"], [/Cho vay/i, "Vay & thẻ"], [/Đồng hồ/i, "Đồng hồ"], [/Laptop/i, "Laptop"], [/Topzone/i, "Topzone"]];
const itemShort = (n) => { const a = ABBR.find(([re]) => re.test(n)); return a ? a[1] : String(n).length > 14 ? String(n).slice(0, 13) + "…" : String(n); };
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
// Dự kiến hoàn thành = đã đạt, hoặc dự kiến tới hạn ≥ mức cam kết
const willDo = (r, rd) => { if (levelOf(r, rd) === "done") return true; const pj = projOf(r, rd), tg = Number(r.target_pct); return isCm(r) && pj !== null && isFinite(tg) && pj >= tg; };
function cell(r, jobs, rd) {
  if (!r) return `<td style="${TD};color:#ccc">·</td>`;
  const lv = levelOf(r, rd), pj = projOf(r, rd), L = LV[lv], cur = r.cur_pct ?? r.pct_now ?? r.pct_new, tg = r.target_pct, as = acts(r, jobs), cm = isCm(r);
  const aTxt = as.map((j) => `${esc([...j.title][0] || "•")}${jobMark(j)}`).join("");
  const main = lv === "done" ? `${L.ic} ${esc(String(cur ?? ""))}%` : `${L.ic} ${esc(String(cur ?? "?"))}→${cm ? esc(String(tg ?? "?")) : "?"}%`;
  const sub = lv === "done" ? "Hoàn thành" : !cm ? "Chưa cam kết" : `dự kiến ${pj}%`;
  return `<td style="${TD};background:${L.bg};border:2px solid ${L.bd};color:${L.fg};${lv === "done" ? "" : "font-weight:800"}">${main}<div style="font-size:10px;font-weight:600;line-height:1.2">${sub}${aTxt ? " " + aTxt : ""}</div></td>`;
}
const pctCol = (p) => (p >= 70 ? "#14672f" : p >= 40 ? "#7a5600" : "#a3170b");
const statTd = (n, t) => { const p = t ? Math.round((n * 100) / t) : 0; return `<td style="${TD};font-weight:800">${n}/${t}</td><td style="${TD};font-weight:800;color:${pctCol(p)}">${p}%</td>`; };
const TD = "border:1px solid #d9dde5;padding:3px 5px;text-align:center;font-size:12px;vertical-align:middle;white-space:nowrap";
const TH = "border:1px solid #c9cfda;padding:4px 5px;background:#f1f4f9;font-size:11px;text-align:center;vertical-align:middle";

export function tableHtml(rows, rd, jobs, nameOf) {
  const list = rows || [];
  if (!list.length) return `<p class="small muted">Vòng này chưa có dòng nào.</p>`;
  const cnt = new Map(); for (const r of list) cnt.set(r.item, (cnt.get(r.item) || 0) + 1);
  const made = new Map(); for (const r of list) if (r.status === "committed" || r.status === "reported") made.set(r.item, (made.get(r.item) || 0) + 1);
  const items = [...cnt.entries()].sort((a, b) => (made.get(b[0]) || 0) - (made.get(a[0]) || 0) || b[1] - a[1] || a[0].localeCompare(b[0], "vi")).map(([k]) => k);
  const by = new Map(); for (const r of list) by.set(r.staff_id, [...(by.get(r.staff_id) || []), r]);
  const incomplete = (l) => l.filter((r) => levelOf(r, rd) !== "done").length;
  const farN = (l) => l.filter((r) => levelOf(r, rd) === "far").length;
  const staff = [...by.entries()].sort((a, b) => farN(b[1]) - farN(a[1]) || incomplete(b[1]) - incomplete(a[1]) || String(nameOf(a[0])).localeCompare(String(nameOf(b[0])), "vi"));
  const modeOf = (l) => { const m = new Map(); for (const r of l) if (r.pct_expected != null) m.set(r.pct_expected, (m.get(r.pct_expected) || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]; };
  const through = list.map((r) => r.cur_through).filter(Boolean).sort().pop();
  const rowsHtml = staff.map(([sid, l]) => {
    const ex = modeOf(l);
    return `<tr><td style="${TD};text-align:left;font-weight:700;background:#fafbfd">${esc(shortName(nameOf(sid)))}${ex != null ? `<div style="font-size:10px;font-weight:400;color:#666">chuẩn ${esc(String(ex))}%</div>` : ""}</td>
      ${items.map((it) => cell(l.find((r) => r.item === it), jobs, rd)).join("")}
      <td style="${TD};font-size:12px">${["done", "near", "far"].map((k) => { const c = l.filter((r) => levelOf(r, rd) === k).length; return c ? `<span style="font-weight:800;color:${LV[k].fg}">${LV[k].ic}${c}</span>` : ""; }).join(" ")}</td>${statTd(l.filter((r) => willDo(r, rd)).length, l.length)}</tr>`;
  }).join("");
  const total = list.length, cn = { done: 0, near: 0, far: 0 }; for (const r of list) cn[levelOf(r, rd)]++;
  return `<div id="cmTbl" style="background:#fff;color:#111;padding:8px;display:inline-block;width:max-content;max-width:100%;box-sizing:border-box">
    <div style="font-size:13px;font-weight:800;margin-bottom:2px">📋 THEO DÕI CAM KẾT · ${esc(dow(rd.round_date))} ${esc(dm(rd.round_date))} → hạn ${esc(dm(rd.next_date))}</div>
    <div style="font-size:11px;color:#444;margin-bottom:4px">${through ? `Số BI tới hết ${esc(dm(through))} · ` : ""}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:4px;font-size:11px">${["done", "near", "far"].map((k) => `<span style="background:${LV[k].bg};border:2px solid ${LV[k].bd};color:${LV[k].fg};border-radius:8px;padding:1px 7px;font-weight:800">${LV[k].ic} ${LV[k].name} ${cn[k]}</span>`).join("")}</div>
    <table style="border-collapse:collapse"><thead><tr><th style="${TH};text-align:left">Nhân viên</th>${items.map((it) => `<th style="${TH}">${esc(itemShort(it))}</th>`).join("")}<th style="${TH}">Tổng</th><th style="${TH}">Dự kiến<br>đạt</th><th style="${TH}">Tỉ lệ</th></tr></thead><tbody>${rowsHtml}<tr style="background:#f1f4f9"><td style="${TD};text-align:left;font-weight:800" colspan="${items.length + 2}">Cả nhóm</td>${statTd(list.filter((r) => willDo(r, rd)).length, list.length)}</tr></tbody></table>
    <div style="font-size:10px;color:#555;margin-top:4px;width:0;min-width:100%">🟢 đạt cam kết · 🟡 dự kiến thiếu ≤ 30 điểm % (hoặc ≥ 75%) · 🔴 còn xa · ô: <b>đang→cam kết %</b> · 🏃 RS 🎬 video ⏰ tăng ca (✅ xong ⏳ chưa). <b>Trả lời trên LINE: tên + môn + % cam kết.</b></div></div>`;
}

export function bindTable(el, rd) { bindShot(el, "#cmTbl", `cam-ket-${rd.round_date}.png`); }

// Nút 📸 Ảnh gửi LINE (data-tblshare) / 📋 Chép ảnh (data-tblcopy) cho 1 bảng bất kỳ trong el (dùng chung: bảng cam kết, D116 bảng việc NV)
export function bindShot(el, sel, name) {
  const node = () => el.querySelector(sel);
  // 13/12: chụp ĐỦ bảng — bảng rộng hơn màn hình điện thoại bị max-width:100% + khung cuộn ngang cắt mất cột bên phải
  const blob = async () => {
    const n = node(); if (!n) throw new Error("Chưa có bảng"); const h = await loadLib();
    const old = n.style.maxWidth; n.style.maxWidth = "none";
    try {
      const w = Math.ceil(n.scrollWidth), hh = Math.ceil(n.scrollHeight);
      return await h.toBlob(n, { pixelRatio: 2, backgroundColor: "#ffffff", cacheBust: true, width: w, height: hh, canvasWidth: w, canvasHeight: hh, style: { maxWidth: "none", width: w + "px", height: hh + "px", margin: "0" } });
    } finally { n.style.maxWidth = old; }
  };
  const run = async (b, fn) => { const old = b.textContent; b.disabled = true; b.textContent = "⏳"; try { await fn(); } catch (e) { toast("⚠️ " + (e?.message || e), 4000); } b.disabled = false; b.textContent = old; };
  el.querySelector("[data-tblshare]")?.addEventListener("click", (e) => run(e.currentTarget, async () => { const r = await shareOrDownload(await blob(), name); if (r === "shared") toast("Đã mở bảng chia sẻ — chọn LINE"); }));
  el.querySelector("[data-tblcopy]")?.addEventListener("click", (e) => run(e.currentTarget, async () => {
    if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") { await shareOrDownload(await blob(), name); return; }
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob() })]); toast("Đã chép ảnh — dán (Ctrl+V) vào LINE", 3500);
  }));
}
