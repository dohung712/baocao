// Trang Xếp hạng điểm: Doanh thu QĐ 40% · Thi đua 40% · Phục vụ 20% − vi phạm
import { $, esc, fmt, toast, modal, vnToday, addDays, weekStart, monthStart, dmy, dm, shiftMonth, monthLabel, copyText, download, csv, sortTh, sorter, applySort } from "../ui.js";
import { sb, S, rpc, onChange, depts, setting, errMsg, isManager, rankFilter } from "../store.js";
import { scoreDetail } from "../score-detail.js";
import { podium, bars, seg, press } from "../so-lieu.js";   // D163

let st;
export async function render(view) {
  const t = vnToday();
  st = { mode: "month", ym: t.slice(0, 7), full: false, dept: "", rows: [], sort: { key: "total", dir: -1 }, full3: false };
  view.innerHTML = `<div class="hn hl"><div class="page-h"><div><h1>Xếp hạng điểm</h1><p>Doanh thu QĐ <b>${fmt(setting("W_REVENUE", 40))}%</b> · Thi đua <b>${fmt(setting("W_CONTEST", 40))}%</b> · Phục vụ <b>${fmt(setting("W_SERVICE", 20))}%</b> · mỗi lỗi vi phạm −${fmt(setting("VIOLATION_POINTS", 2))} điểm</p></div>
      <div class="row"><button class="btn small" id="scCopy" type="button">Copy</button>${isManager() ? `<button class="btn small" id="scCsv" type="button">CSV</button>` : ""}</div></div>
    <div class="hl-body" style="gap:14px"><div class="hs-bar">
      ${seg("scMode", "data-m", "month", [["week", "Tuần này"], ["month", "Tháng"]], "Kỳ")}
      <span id="scMonthNav" class="sl-nav"><button class="btn small" data-mm="-1" type="button" aria-label="Tháng trước">‹</button><b id="scMonth"></b><button class="btn small" data-mm="1" type="button" aria-label="Tháng sau">›</button></span>
      <span title="Tiến độ: target chia theo số ngày đã qua · Cả tháng: so với target của cả tháng" class="sl-w">${seg("scFull", "data-f", "0", [["0", "So tiến độ"], ["1", "So cả tháng"]], "Cách so target")}</span>
      ${depts().length > 1 ? seg("scDept", "data-d", "", [["", "Tất cả"], ...depts().map((d) => [d, d])], "Bộ phận") : ""}
    </div>
    <div id="scTable"><p class="hn-none">Đang tải điểm…</p></div></div>
    <div class="hn-card"><h3 style="margin-bottom:6px">Cách tính</h3><ul class="small muted" style="margin:0;padding-left:18px;line-height:1.7">
      <li><b>Doanh thu</b> = lũy kế DT quy đổi ÷ target tháng × ${fmt(setting("W_REVENUE", 40))} (tối đa ${fmt(setting("W_REVENUE", 40))}). Nhân viên nhập DT mỗi ngày trong báo cáo; quản lý đặt target và điều chỉnh được.</li>
      <li><b>Thi đua</b> = trung bình % hoàn thành các môn quản lý giao trong tháng × ${fmt(setting("W_CONTEST", 40))} (môn chưa đạt tính lẻ theo %, đạt ≥100% tính đủ).</li>
      <li><b>Phục vụ</b>: điểm thô = số lượt 5★ − 4★×1 − 3★×2 − 2★×3 − 1★×4 − khiếu nại×5; người cao nhất siêu thị được đủ ${fmt(setting("W_SERVICE", 20))} điểm, người khác theo tỉ lệ.</li>
      <li><b>Vi phạm</b>: mỗi lỗi −${fmt(setting("VIOLATION_POINTS", 2))} điểm trên tổng.</li></ul></div></div>`;
  $("#scMode").onclick = (e) => { const b = e.target.closest("[data-m]"); if (!b) return; press($("#scMode"), b); st.mode = b.dataset.m; load(); };
  $("#scMonthNav").onclick = (e) => { const b = e.target.closest("[data-mm]"); if (!b) return; st.ym = shiftMonth(st.ym, Number(b.dataset.mm)); st.mode = "month"; press($("#scMode"), $("#scMode [data-m=month]")); load(); };
  $("#scFull").onclick = (e) => { const b = e.target.closest("[data-f]"); if (!b) return; press($("#scFull"), b); st.full = b.dataset.f === "1"; load(); };
  $("#scDept")?.addEventListener("click", (e) => { const b = e.target.closest("[data-d]"); if (!b) return; press($("#scDept"), b); st.dept = b.dataset.d; draw(); });
  $("#scTable").addEventListener("click", onClick);
  $("#scTable").addEventListener("change", (e) => { if (e.target.id === "scSortM") { st.sort = { key: e.target.value, dir: e.target.value === "name" ? 1 : -1 }; draw(); } });
  $("#scTable").addEventListener("toggle", (e) => { if (e.target.dataset?.k === "full") st.full3 = e.target.open; }, true);
  $("#scCopy").onclick = copy; $("#scCsv")?.addEventListener("click", exportCsv);
  await load();
  const off = onChange((w) => { if (["score", "results"].includes(w) && $("#scTable")) load(); });
  return () => { off(); };
}

function range() {
  const t = vnToday();
  if (st.mode === "week") { let f = weekStart(t); if (f.slice(0, 7) !== t.slice(0, 7)) f = monthStart(t); return [f, t]; }
  const from = st.ym + "-01", end = addDays(shiftMonth(st.ym, 1) + "-01", -1);
  return [from, end < t ? end : t];
}
async function load() {
  if (!$("#scTable")) return;
  const [from, to] = range();
  $("#scMonth").textContent = monthLabel(st.ym);
  try { st.rows = await rankFilter(await rpc("score_board", { p_from: from, p_to: to, p_full: st.full })); }
  catch (e) { $("#scTable").innerHTML = `<div class="banner bad"><div>${esc(errMsg(e))}</div></div>`; return; }
  document.querySelectorAll("#scDept [data-d]").forEach((b) => { b.hidden = !!b.dataset.d && !st.rows.some((r) => r.dept === b.dataset.d); });
  draw();
}
const rows = () => applySort(st.rows.filter((r) => !st.dept || r.dept === st.dept), st.sort);
const share = (v, max) => (max ? Math.max(0, Math.min(100, (v / max) * 100)) : 0), lv = (p) => (p >= 70 ? "g" : p >= 40 ? "y" : "r");   // mốc màu 70 / 40 giữ như cũ
const mini = (l, v, max) => `<span class="${lv(share(v, max))}"><em>${l} <b>${fmt(v, 1)}</b></em><i><u style="width:${share(v, max).toFixed(0)}%"></u></i></span>`;
const SORTS = [["total", "Tổng điểm"], ["rev_score", "Điểm doanh thu"], ["contest_score", "Điểm thi đua"], ["service_score", "Điểm phục vụ"], ["violations", "Vi phạm"], ["name", "Tên"]];

function draw() {
  if (!$("#scTable")) return;
  const list = rows(), W = { r: Number(setting("W_REVENUE", 40)), c: Number(setting("W_CONTEST", 40)), s: Number(setting("W_SERVICE", 20)) }, unit = setting("REVENUE_UNIT", ""), max = W.r + W.c + W.s, [from, to] = range();
  if (!list.length) { $("#scTable").innerHTML = `<section class="hn-card"><p class="hn-none">Chưa có dữ liệu.</p></section>`; return; }
  const noT = st.rows.filter((r) => r.revenue != null && r.revenue_target == null).length, noI = st.rows.filter((r) => !r.items_total).length;
  const warn = isManager() && (noT || noI) ? `<div class="hn-warn">${noT ? `<b>${noT}</b> bạn chưa có target doanh thu tháng. ` : ""}${noI ? `<b>${noI}</b> bạn chưa được giao môn thi đua tháng. ` : ""}Khai báo ở <b>Quản lý → Điểm & DT → Target tháng</b>.</div>` : "";
  const by = [...list].sort((a, b) => a.rank - b.rank), top = by.length > 2 && Number(by[2].total) > 0 ? by.slice(0, 3) : [], at = (r) => `data-scd="${esc(r.staff_id)}"`;
  $("#scTable").innerHTML = `<div class="hl-col">${warn}
    ${podium(top.map((r) => ({ name: r.name, sub: r.dept, val: fmt(r.total, 1), pos: r.rank, attr: at(r) })))}
    <div class="hs-th"><h3>Tất cả nhân viên</h3><span>${dmy(from)} → ${dmy(to)}. Bấm tên để xem chi tiết</span></div>
    <div class="sl-sort"><label>Xếp theo <select id="scSortM">${SORTS.some(([k]) => k === st.sort.key) ? "" : '<option value="" selected disabled>Theo cột</option>'}${SORTS.map(([k, l]) => `<option value="${k}" ${st.sort.key === k ? "selected" : ""}>${l}</option>`).join("")}</select></label><button class="btn small" id="scDirM" type="button">${st.sort.dir < 0 ? "Cao → thấp" : "Thấp → cao"}</button></div>
    ${bars(list.map((r) => ({ pos: r.rank, name: r.name, me: r.staff_id === S.me.staff_id, sub: esc(r.dept) + (Number(r.violation_points) ? ` · <span class="neg">vi phạm −${fmt(r.violation_points)}</span>` : ""), k: lv(share(r.total, max)), w: share(r.total, max), pc: fmt(r.total, 1),
      md: `<span class="sl-3">${mini("DT", r.rev_score, W.r)}${mini("TĐ", r.contest_score, W.c)}${mini("PV", r.service_score, W.s)}</span>`, attr: at(r) })), [`Tổng điểm / ${fmt(max)}`, "Điểm", "", "Doanh thu · Thi đua · Phục vụ"], "pt")}
    <p class="hn-note">Xanh từ 70% số điểm tối đa, vàng 40–69%, đỏ dưới 40%.</p>
    <details class="hn-det" data-k="full" ${st.full3 ? "open" : ""}><summary>Bảng đầy đủ từng cột</summary><div class="tbl-wrap"><table><thead><tr>${sortTh(st.sort, "rank", "Hạng")}${sortTh(st.sort, "name", "Nhân viên")}
      ${sortTh(st.sort, "revenue", `Doanh thu QĐ (${esc(unit)})`, "num")}${sortTh(st.sort, "rev_score", `Điểm DT /${W.r}`, "num")}
      ${sortTh(st.sort, "items_done", "Môn đạt", "num")}${sortTh(st.sort, "contest_score", `Điểm TĐ /${W.c}`, "num")}
      ${sortTh(st.sort, "service_raw", "Phục vụ", "num")}${sortTh(st.sort, "service_score", `Điểm PV /${W.s}`, "num")}
      ${sortTh(st.sort, "violations", "Vi phạm", "num")}${sortTh(st.sort, "total", "Tổng điểm", "num")}</tr></thead><tbody>
    ${list.map((r) => `<tr class="click ${r.staff_id === S.me.staff_id ? "mine" : ""}" ${at(r)}><td>${r.rank}</td><td><b>${esc(r.name)}</b><div class="tiny muted">${esc(r.dept)}</div></td>
      <td class="num">${r.revenue == null ? '<span class="muted">—</span>' : `${fmt(r.revenue, 1)}${r.revenue_target != null ? `<div class="tiny muted">/ ${fmt(r.revenue_target, 1)} · ${fmt(r.rev_pct, 0)}%</div>` : '<div class="tiny neg">chưa có target</div>'}`}</td>
      <td class="num"><b>${fmt(r.rev_score, 1)}</b></td>
      <td class="num">${r.items_total ? `<a href="#" data-items="${esc(r.staff_id)}">${fmt(r.items_done, 2)}/${r.items_total}</a>` : '<span class="tiny neg">chưa giao</span>'}</td>
      <td class="num"><b>${fmt(r.contest_score, 1)}</b></td>
      <td class="num" title="5★ ${r.s5} · 4★ ${r.s4} · 3★ ${r.s3} · 2★ ${r.s2} · 1★ ${r.s1} · KN ${r.complaints}">${fmt(r.service_raw)}<div class="tiny muted">5★ ${r.s5}${r.s4 + r.s3 + r.s2 + r.s1 ? ` · khác ${r.s4 + r.s3 + r.s2 + r.s1}` : ""}${r.complaints ? ` · KN ${r.complaints}` : ""}</div></td>
      <td class="num"><b>${fmt(r.service_score, 1)}</b></td>
      <td class="num ${r.violations ? "neg" : ""}">${r.violations ? `${r.violations} (−${fmt(r.violation_points)})` : ""}</td>
      <td class="num"><b>${fmt(r.total, 1)}</b></td></tr>`).join("")}
    </tbody></table></div></details></div>`;
}

function onClick(e) {
  const th = e.target.closest("th[data-sort]"); if (th) { sorter(st.sort, th.dataset.sort); return draw(); }
  if (e.target.id === "scDirM") { st.sort.dir = -st.sort.dir; return draw(); }
  const a = e.target.closest("[data-items]");
  if (!a) { const row = e.target.closest("[data-scd]"); if (row) detail(row.dataset.scd); return; }
  e.preventDefault();
  const r = st.rows.find((x) => x.staff_id === a.dataset.items);
  modal(`<h3>${esc(r.name)} · môn thi đua</h3><div class="tbl-wrap"><table><thead><tr><th>Môn</th><th class="num">Lũy kế</th><th class="num">Target${st.full ? " tháng" : " (tiến độ)"}</th><th class="num">%</th></tr></thead><tbody>
    ${(r.items_detail || []).map((i) => `<tr><td>${esc(i.name)}</td><td class="num">${fmt(i.actual, 2)}</td><td class="num">${fmt(i.target, 2)}</td><td class="num ${i.pct >= 100 ? "pos" : ""}"><b>${fmt(i.pct)}%</b></td></tr>`).join("")}</tbody></table></div>
    <p class="small muted">Điểm thi đua = trung bình % (tối đa 100% mỗi môn) × ${fmt(setting("W_CONTEST", 40))}.</p><div class="modal-actions"><button class="btn primary" data-v="ok">Đóng</button></div>`);
}
function exportCsv() {
  const [from, to] = range();
  download(`xep-hang-diem_${from}_${to}.csv`, csv([["Hạng", "Mã NV", "Nhân viên", "Bộ phận", "DT QĐ", "Target DT", "% DT", "Điểm DT", "Môn đạt", "Số môn", "Điểm TĐ", "5★", "4★", "3★", "2★", "1★", "Khiếu nại", "Điểm PV thô", "Điểm PV", "Số lỗi", "Trừ lỗi", "Tổng"],
    ...rows().map((r) => [r.rank, r.staff_id, r.name, r.dept, r.revenue, r.revenue_target ?? "", r.rev_pct ?? "", r.rev_score, r.items_done, r.items_total, r.contest_score, r.s5, r.s4, r.s3, r.s2, r.s1, r.complaints, r.service_raw, r.service_score, r.violations, r.violation_points, r.total])]));
}
async function copy() {
  const [from, to] = range();
  const text = [`🏅 XẾP HẠNG ĐIỂM ${dm(from)}–${dm(to)}`, ...[...st.rows].sort((a, b) => a.rank - b.rank).map((r) => `${r.rank}. ${r.name}: ${fmt(r.total, 1)}đ (DT ${fmt(r.rev_score, 1)} · TĐ ${fmt(r.contest_score, 1)} · PV ${fmt(r.service_score, 1)}${Number(r.violation_points) ? ` · −${fmt(r.violation_points)}` : ""})`)].join("\n");
  toast((await copyText(text)) ? "Đã copy" : "Không copy được");
}

// Chi tiết điểm: js/score-detail.js (dùng chung với trang Hôm nay)
function detail(sid) { const [from, to] = range(); return scoreDetail(st.rows, sid, { from, to, full: st.full }); }
