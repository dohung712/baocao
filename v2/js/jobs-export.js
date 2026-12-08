// D104 📥 Tải về & dọn ảnh (Giao việc → 📊 Theo dõi): chọn Ngày / Tuần / Tháng
//   • 📥 Tải Excel: mỗi dòng 1 việc NV đã nộp (NV, việc, hạn, giờ nộp, trễ, ghi chú) + link bấm mở từng ảnh / link báo cáo / thư mục Drive của NV
//   • 🗑️ Xoá ảnh (chỉ chủ quản): BẮT BUỘC tự tải Excel khoảng đó về máy trước, rồi mới xoá ẢNH (dữ liệu việc giữ nguyên để thống kê)
import { $, esc, toast, confirmBox, vnToday, addDays, dmy, weekStart, monthStart } from "./ui.js";
import { sb, callFn, staffById, isOwner, errMsg } from "./store.js";
import { typeLabel, vnAt } from "./jobs-common.js";
import { loadExcelJS } from "./lib-mtk-xlsx.js";

const V = { mode: "week", day: vnToday() };
const range = () => {
  if (V.mode === "day") return [V.day, V.day];
  if (V.mode === "week") { const a = weekStart(V.day); return [a, addDays(a, 6)]; }
  const a = monthStart(V.day), n = addDays(addDays(a, 32).slice(0, 8) + "01", -1); return [a, n];
};
const vnStart = (d) => new Date(`${d}T00:00:00+07:00`).toISOString();
const label = ([a, b]) => (a === b ? dmy(a) : `${dmy(a)} – ${dmy(b)}`);

async function loadRows([a, b]) {
  const out = [];
  for (let off = 0; ; off += 1000) {
    const { data, error } = await sb.from("jobs").select("id,staff_id,title,type_id,due_at,done_at,done_by,late_min,penalty,note,photos,links,photos_purged_n,photos_purged_at")
      .eq("status", "done").gte("done_at", vnStart(a)).lt("done_at", vnStart(addDays(b, 1))).order("done_at").range(off, off + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function excel(rows, rg) {
  const ExcelJS = await loadExcelJS();
  const { data: fo } = await sb.from("job_folders").select("staff_id,folder_url");
  const folder = Object.fromEntries((fo || []).map((f) => [f.staff_id, f.folder_url]));
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("Viec da nop");
  const maxP = Math.max(1, ...rows.map((r) => (r.photos || []).length));
  const head = ["Ngày nộp", "Giờ nộp", "Mã NV", "Nhân viên", "Bộ phận", "Hạng mục", "Việc", "Hạn", "Trễ (phút)", "Trừ sao", "Ghi chú", "Số ảnh", "Thư mục ảnh NV", "Link báo cáo", ...Array.from({ length: maxP }, (_, i) => `Ảnh ${i + 1}`)];
  ws.addRow(head).eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F6FEB" } }; });
  const link = (url, text) => (url ? { text, hyperlink: url } : "");
  for (const r of rows) {
    const s = staffById(r.staff_id) || {}, dn = vnAt(r.done_at), du = r.due_at ? vnAt(r.due_at) : null, ph = r.photos || [];
    const row = ws.addRow([dmy(dn.date), dn.hm, r.staff_id, s.name || "", s.dept || "", typeLabel(r.type_id).replace(/^\S+\s/, ""), r.title, du ? `${du.hm} ${dmy(du.date)}` : "",
      r.late_min || 0, r.penalty || 0, r.note || "", ph.length || (r.photos_purged_n ? `${r.photos_purged_n} (đã xoá)` : 0), link(folder[r.staff_id], "Mở thư mục"),
      (r.links || []).length ? link(r.links[0], (r.links.length > 1 ? `${r.links.length} link · ` : "") + r.links[0]) : "",
      ...ph.map((p, i) => link(p.url, `Ảnh ${i + 1}`))]);
    row.eachCell((c) => { if (c.value && c.value.hyperlink) c.font = { color: { argb: "FF0563C1" }, underline: true }; });
  }
  [11, 7, 9, 24, 12, 18, 40, 14, 9, 8, 30, 8, 14, 22].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  for (let i = 0; i < maxP; i++) ws.getColumn(15 + i).width = 9;
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: head.length } };
  const blob = new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `Bao cao viec ${rg[0] === rg[1] ? rg[0] : rg[0] + " den " + rg[1]}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export async function exportTab(body, alive) {
  const rg = range(), rows = await loadRows(rg);
  if (!alive()) return;
  const nPh = rows.reduce((a, r) => a + (r.photos || []).length, 0), nGone = rows.filter((r) => r.photos_purged_at).length;
  body.innerHTML = `<div class="card"><div class="card-h"><h2>📥 Tải báo cáo việc NV đã nộp</h2></div>
    <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
      <div class="chips">${[["day", "Ngày"], ["week", "Tuần"], ["month", "Tháng"]].map(([k, l]) => `<button type="button" class="chip ${V.mode === k ? "on" : ""}" data-mode="${k}">${l}</button>`).join("")}</div>
      <button class="btn small" type="button" data-step="-1">‹</button><input type="date" id="exDay" value="${V.day}" max="${vnToday()}"><button class="btn small" type="button" data-step="1">›</button>
      <b>${label(rg)}</b></div>
    <p class="small" style="margin:10px 0">${rows.length} việc đã nộp · ${nPh} ảnh còn lưu${nGone ? ` · ${nGone} việc đã xoá ảnh` : ""}</p>
    <div class="row" style="gap:8px;flex-wrap:wrap">
      <button class="btn primary" type="button" id="exGo" ${rows.length ? "" : "disabled"}>📥 Tải file Excel về máy</button>
      ${isOwner() ? `<button class="btn danger" type="button" id="exDel" ${nPh ? "" : "disabled"}>🗑️ Xoá ${nPh} ảnh khoảng này</button>` : ""}</div>
    <p class="tiny muted" style="margin-top:8px">File Excel: mỗi dòng 1 việc · bấm <b>Ảnh 1, Ảnh 2…</b> để mở ảnh, <b>Mở thư mục</b> để xem cả thư mục Drive của NV, lọc theo cột được.${isOwner() ? " Xoá ảnh: tool <b>tự tải file Excel về trước</b> rồi mới xoá; chỉ xoá ảnh (ảnh Drive vào thùng rác Drive, giữ 30 ngày), dữ liệu việc / điểm / thống kê giữ nguyên." : ""}</p></div>`;
  const redraw = () => exportTab(body, alive);
  body.onclick = async (e) => {
    const m = e.target.closest("[data-mode]"), st = e.target.closest("[data-step]");
    if (m) { V.mode = m.dataset.mode; return redraw(); }
    if (st) { const k = Number(st.dataset.step); V.day = V.mode === "day" ? addDays(V.day, k) : V.mode === "week" ? addDays(V.day, 7 * k) : addDays(monthStart(V.day), k > 0 ? 32 : -1).slice(0, 8) + "01"; if (V.day > vnToday()) V.day = vnToday(); return redraw(); }
    if (e.target.id === "exGo") {
      const b = e.target; b.disabled = true;
      try { await excel(rows, rg); toast("Đã tải file Excel", 3000); } catch (x) { toast(errMsg(x), 5000); }
      b.disabled = false;
    }
    if (e.target.id === "exDel") {
      if (!(await confirmBox(`Xoá ${nPh} ảnh (${label(rg)})?`, `Tool sẽ tải file Excel ${label(rg)} về máy trước, rồi xoá ảnh minh chứng của ${rows.length} việc. Ảnh Drive vào thùng rác Drive (khôi phục được trong 30 ngày), dữ liệu việc giữ nguyên. Link ảnh trong file Excel sẽ không mở được sau khi xoá.`, "Tải Excel rồi xoá", true))) return;
      const b = e.target; b.disabled = true;
      try {
        b.textContent = "Đang tải Excel…"; await excel(rows, rg);
        let tot = 0, r;
        do {
          b.textContent = `Đang xoá ảnh… (${tot})`;
          r = await callFn("tasks", { mode: "job_purge", from: rg[0], to: rg[1] });
          tot += r.photos;
          if (r.fail) throw new Error(`Đã xoá ${tot} ảnh, còn lại chưa xoá được: ${r.fail}`);
        } while (r.more && r.jobs);
        toast(`Đã xoá ${tot} ảnh`, 4000);
      } catch (x) { toast(errMsg(x), 7000); }
      redraw();
    }
  };
  body.onchange = (e) => { if (e.target.id === "exDay" && e.target.value) { V.day = e.target.value; redraw(); } };
}
