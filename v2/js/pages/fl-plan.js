// D166 🗓️ Kế hoạch tờ rơi tháng: đưa file Cơ hội vào (tải file hoặc dán) → tool gợi ý ngày, khu, số tờ → quản lý sửa → giao việc
import { esc, fmt, toast, modal, confirmBox, dm, dow, shiftMonth, monthLabel, ymOf } from "../ui.js";
import { rpc } from "../store.js";
import { xlsxGrids } from "../lib-office.js";
import { suggestPlan, spread, batches, tsv } from "../lib-flyer.js";
import { F, err, codeTag, placeName, areas, routes } from "./fl-common.js";
import { fromBatch } from "./fl-make.js";

let ym = "", P = null, dirty = false;
const saved = (m) => F.H.plans.find((p) => p.month === m);
function load() { if (!ym) { const n = shiftMonth(ymOf(F.today), 1); ym = saved(n) || Number(F.today.slice(8)) > 20 ? n : ymOf(F.today); } const s = saved(ym); P = { total: s?.total || 0, rows: structuredClone(s?.rows || []) }; dirty = false; }
export function planTab(box, go) {
  if (!P || (!dirty && saved(ym))) load();
  const draw = () => planTab(box, go), names = (l) => l.map((k) => `<span class="fl-act" style="gap:6px;flex-wrap:nowrap">${codeTag(k)}<span>${esc(placeName(k))}</span></span>`).join(""), B = batches(P.rows), used = P.rows.filter((r) => r.on || r.camp).reduce((a, r) => a + r.qty, 0), idle = P.rows.filter((r) => !r.camp && !B.some((g) => g.rows.includes(r)));
  const row = (r) => `<div class="fl-row ${r.on || r.camp ? "" : "off"}" data-r="${r.id}"><div class="fl-h">${r.camp ? "" : `<input type="checkbox" data-on aria-label="Đưa dòng này vào kế hoạch" ${r.on ? "checked" : ""}>`}<div class="grow"><b>${dow(r.from)} ${dm(r.from)}${r.to > r.from ? ` → ${dow(r.to)} ${dm(r.to)}` : ""}</b>${r.why ? `<div class="fl-sub">${esc(r.why)}</div>` : ""}</div><b style="white-space:nowrap">${fmt(r.qty)} tờ</b></div>
      <div class="small" style="display:grid;gap:6px">${r.places.length ? names(r.places) : '<span class="fl-due">Chưa rõ khu, bấm Sửa để chọn</span>'}</div>${r.src ? `<div class="tiny muted">Trong file: ${esc(r.src)}</div>` : ""}
      <div class="fl-act">${r.camp ? '<span class="pill ok">✅ Đã giao</span>' : '<button class="btn small" data-edit type="button">✏️ Sửa</button><button class="btn small ghost" data-del type="button">🗑 Xoá</button>'}</div></div>`;
  box.innerHTML = `<div class="cal-nav"><button class="btn small" data-m="-1" type="button" aria-label="Tháng trước">‹</button><h3>${monthLabel(ym)}</h3><button class="btn small" data-m="1" type="button" aria-label="Tháng sau">›</button></div>
    <details class="card" style="margin-bottom:14px" ${P.rows.length ? "" : "open"}><summary><b>📥 Lấy từ file Cơ hội tháng</b></summary>
      <div class="stack" style="gap:12px;margin-top:10px"><label>Tổng số tờ của tháng<input id="flTot" type="number" inputmode="numeric" min="0" step="10" value="${P.total || ""}" placeholder="Để trống thì lấy số ghi trong file"></label>
        <div><label class="btn primary" style="display:inline-flex;flex-direction:row;color:#fff">📂 Chọn file Excel (.xlsx)<input id="flXl" type="file" accept=".xlsx" hidden></label><p class="tiny muted" style="margin:6px 0 0">Trong Google Sheet: Tệp → Tải xuống → Microsoft Excel. File có nhiều tab thì tool tự tìm tab lịch.</p></div>
        <details><summary class="small">Hoặc dán bảng</summary><textarea id="flTx" rows="4" style="margin-top:8px" placeholder="Bôi đen bảng lịch trong Google Sheet, copy rồi dán vào đây"></textarea><button class="btn small" id="flPaste" type="button" style="margin-top:6px">Đọc bảng đã dán</button></details></div></details>
    ${P.rows.length ? `<div class="fl-act" style="margin-bottom:4px"><span class="grow small">Đang chia <b>${fmt(used)}</b>${P.total ? ` / ${fmt(P.total)}` : ""} tờ${P.total && used !== P.total ? ` <span class="fl-due">(${used < P.total ? "còn" : "vượt"} ${fmt(Math.abs(P.total - used))} tờ)</span>` : ""}</span><button class="btn small" data-spread type="button">⚖️ Rải lại số tờ</button><button class="btn small" data-add type="button">➕ Thêm dòng</button><button class="btn small ${dirty ? "primary" : "ghost"}" data-save type="button">💾 Lưu</button></div>
      ${B.map((g, i) => `<div class="fl-batch"><h3>Đợt ${i + 1}: ${dm(g.from)}${g.to > g.from ? ` → ${dm(g.to)}` : ""} · ${fmt(g.qty)} tờ</h3><button class="btn small primary" data-go="${i}" type="button" ${g.to < F.today ? "disabled" : ""}>👥 Giao đợt này</button></div><div class="fl-list">${g.rows.map(row).join("")}</div>`).join("")}
      ${idle.length ? `<div class="fl-batch"><h3>Chưa đưa vào đợt</h3></div><div class="fl-list">${idle.map(row).join("")}</div>` : ""}
      ${P.rows.some((r) => r.camp) ? `<div class="fl-batch"><h3>Đã giao</h3></div><div class="fl-list">${P.rows.filter((r) => r.camp).map(row).join("")}</div>` : ""}` : `<div class="empty">Chưa có kế hoạch ${monthLabel(ym).toLowerCase()}. Chọn file Cơ hội ở trên, hoặc <button class="btn small" data-add type="button">➕ Thêm dòng</button></div>`}`;
  const save = async (quiet) => { const r = await rpc("flyer_plan_save", { p_month: ym, p_total: P.total, p_rows: P.rows }); const s = saved(ym); if (s) Object.assign(s, { total: P.total, rows: structuredClone(P.rows) }); else F.H.plans.push({ month: ym, total: P.total, rows: structuredClone(P.rows) }); dirty = false; if (!quiet) toast("✅ " + r.message); };
  const take = async (sheets) => {
    const A = areas(), R = routes(), t = Math.max(0, Math.round(Number(box.querySelector("#flTot").value) || 0));
    const got = sheets.map((s) => ({ s, r: suggestPlan(s.grid, ym, A, R, t) })).filter((x) => x.r.days >= 3).sort((a, b) => (b.r.found > 0) - (a.r.found > 0) || b.r.days - a.r.days || b.s.grid.length - a.s.grid.length)[0];
    if (!got) return toast(`Không thấy lịch ${monthLabel(ym).toLowerCase()} trong file. Kiểm tra lại tháng, hoặc dán bảng.`, 6000);
    if (!got.r.found) return toast("Đọc được lịch nhưng không thấy ngày lương, sự kiện hay việc tờ rơi nào.", 6000);
    if (P.rows.some((r) => !r.camp) && !(await confirmBox("Thay kế hoạch đang có?", "Các dòng chưa giao được thay bằng gợi ý từ file. Dòng đã giao giữ nguyên.", "Thay"))) return;
    P = { total: got.r.total, rows: [...P.rows.filter((r) => r.camp), ...got.r.rows] }; P.rows = spread(P.rows, P.total, A, R); dirty = true; draw();
    toast(`✅ Đọc ${got.r.days} ngày${got.s.name ? ` ở tab "${got.s.name}"` : ""}, gợi ý ${got.r.found} dòng. Xem lại rồi bấm Lưu.`, 6500);
  };
  box.querySelector("#flXl").onchange = async (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; try { const g = await xlsxGrids(f); if (!g.length) return toast("Không đọc được file này. Cần file .xlsx.", 5000); await take(g); } catch (x) { err(x); } };
  box.querySelector("#flPaste").onclick = () => { const t = box.querySelector("#flTx").value; if (!t.trim()) return toast("Dán bảng vào ô trước đã."); take([{ name: "", grid: tsv(t) }]).catch(err); };
  box.querySelector("#flTot").onchange = (e) => { P.total = Math.max(0, Math.round(Number(e.target.value) || 0)); dirty = true; if (P.rows.length) { P.rows = spread(P.rows, P.total, areas(), routes()); draw(); } };
  box.onchange = (e) => { if (e.target.dataset.on === undefined) return; const r = P.rows.find((x) => x.id === e.target.closest("[data-r]").dataset.r); if (e.target.checked && !r.places.length) { e.target.checked = false; return toast("Chọn khu cho dòng này trước."); } r.on = e.target.checked; P.rows = spread(P.rows, P.total, areas(), routes()); dirty = true; draw(); };
  box.onclick = async (e) => {
    const b = e.target.closest("button"); if (!b) return; const d = b.dataset, id = b.closest("[data-r]")?.dataset.r, r = P.rows.find((x) => x.id === id);
    try {
      if (d.m) { if (dirty && !(await confirmBox("Chưa lưu kế hoạch", "Chuyển tháng thì phần sửa chưa lưu sẽ mất.", "Chuyển", true))) return; ym = shiftMonth(ym, Number(d.m)); load(); return draw(); }
      if (d.spread !== undefined) { if (!P.total) return toast("Nhập tổng số tờ ở mục Lấy từ file trước."); P.rows = spread(P.rows, P.total, areas(), routes()); dirty = true; return draw(); }
      if (d.save !== undefined) { await save(); return draw(); }
      if (d.add !== undefined) return edit(null, draw);
      if (d.edit !== undefined) return edit(r, draw);
      if (d.del !== undefined) { P.rows = P.rows.filter((x) => x !== r); dirty = true; return draw(); }
      if (d.go) { const g = batches(P.rows)[Number(d.go)]; await save(true); fromBatch(g, ym); return go("jobs", { make: true }); }
    } catch (x) { err(x); }
  };
}
async function edit(r, draw) {
  const v = r || { id: "m" + Date.now().toString(36), from: `${ym}-01` < F.today ? F.today : `${ym}-01`, to: "", places: [], qty: 100, why: "", src: "", on: true }; let out = null;
  const opt = [...areas().map((a) => [a.place, a.name]), ...routes().filter((x) => x.active).map((x) => [x.place, x.name])];
  const ok = await modal(`<h3>${r ? "✏️ Sửa dòng kế hoạch" : "➕ Thêm dòng kế hoạch"}</h3><form class="fl-f" id="flRow">
    <div class="fl-two"><label>Từ ngày<input type="date" name="from" value="${v.from}" min="${ym}-01" max="${ym}-31" required></label><label>Tới ngày<input type="date" name="to" value="${v.to || v.from}" min="${ym}-01" max="${ym}-31" required></label></div>
    <label>Số tờ<input type="number" inputmode="numeric" name="qty" min="1" step="1" value="${v.qty || 100}" required></label><label>Cơ hội<input name="why" maxlength="120" value="${esc(v.why)}" placeholder="VD: tuần lương, ra mắt máy mới"></label>
    <fieldset class="fl-opt"><legend>Khu, tuyến hoặc chợ</legend><div style="display:grid;gap:10px;max-height:38vh;overflow:auto">${opt.map(([k, n]) => `<label class="inline"><input type="checkbox" name="pl" value="${esc(k)}" ${v.places.includes(k) ? "checked" : ""}>${codeTag(k)}<span>${esc(n)}</span></label>`).join("")}</div></fieldset>
    <div class="modal-actions"><button class="btn" data-v="cancel" type="button">Huỷ</button><button class="btn primary" id="flRowOk" type="button">Xong</button></div></form>`, { onOpen: (b) => { b.querySelector("#flRowOk").onclick = () => {
      const f = b.querySelector("#flRow"); if (!f.reportValidity()) return; const pl = [...f.querySelectorAll("[name=pl]:checked")].map((x) => x.value);
      if (!pl.length) return toast("Chọn ít nhất 1 khu hoặc tuyến."); if (f.to.value < f.from.value) return toast("Ngày kết thúc phải sau ngày bắt đầu.");
      out = { ...v, from: f.from.value, to: f.to.value, qty: Math.round(Number(f.qty.value)), why: f.why.value.trim(), places: pl, on: true }; b.querySelector("[data-v=cancel]").click(); }; } });
  void ok; if (!out) return; P.rows = [...P.rows.filter((x) => x.id !== out.id), out].sort((a, b) => a.from.localeCompare(b.from)); if (!r && !P.total) P.total = out.qty; dirty = true; draw();
}
