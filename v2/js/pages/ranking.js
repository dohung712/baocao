// Trang Bảng xếp hạng cá nhân
import { $, esc, fmt, sign, vnToday, addDays, weekStart, monthStart, dmy, sortTh, sorter, applySort, copyText, toast } from "../ui.js";
import { S, rpc, onChange, depts, setting, errMsg, rankFilter } from "../store.js";
import { podium, bars, seg, press } from "../so-lieu.js";   // D163

let st;
export async function render(view) {
  const t = vnToday();
  st = { range: "month", from: monthStart(t), to: t, dept: "", rows: [], sort: { key: "total_star", dir: -1 }, open: false };
  view.innerHTML = `
    <div class="hn hl"><div class="page-h"><div><h1>Bảng xếp hạng sao</h1><p>Chỉ xếp NV bộ phận All In One · quỹ sao, tỉ lệ về số, nộp trễ</p></div>
      <button class="btn small" id="rkCopy" type="button">Copy BXH</button></div>
    <div class="hl-body" style="gap:14px"><div class="hs-bar">
      ${seg("rkRange", "data-r", "month", [["week", "Tuần này"], ["month", "Tháng này"], ["last", "Tháng trước"], ["30", "30 ngày"]], "Kỳ")}
      ${depts().length > 1 ? seg("rkDept", "data-d", "", [["", "Cả 2"], ...depts().map((d) => [d, d])], "Siêu thị") : ""}
    </div>
    <div id="rkTable"><p class="hn-none">Đang tải sao…</p></div></div></div>`;
  $("#rkRange").onclick = (e) => {
    const b = e.target.closest("[data-r]"); if (!b) return;
    press($("#rkRange"), b);
    const t2 = vnToday();
    ({ week: () => [st.from, st.to] = [weekStart(t2), t2], month: () => [st.from, st.to] = [monthStart(t2), t2],
       last: () => [st.from, st.to] = [monthStart(addDays(monthStart(t2), -1)), addDays(monthStart(t2), -1)], 30: () => [st.from, st.to] = [addDays(t2, -29), t2] })[b.dataset.r]();
    load();
  };
  $("#rkDept")?.addEventListener("click", (e) => { const b = e.target.closest("[data-d]"); if (!b) return; press($("#rkDept"), b); st.dept = b.dataset.d; draw(); });
  $("#rkTable").addEventListener("click", (e) => { const th = e.target.closest("th[data-sort]"); if (th) { sorter(st.sort, th.dataset.sort); draw(); } });
  $("#rkTable").addEventListener("toggle", (e) => { if (e.target.dataset?.k === "full") st.open = e.target.open; }, true);
  $("#rkCopy").onclick = async () => {
    const list = rows();
    const text = [`🏆 BXH THI ĐUA ${dmy(st.from)} → ${dmy(st.to)}`, ...list.map((r, i) => `${i + 1}. ${r.name}: ${fmt(r.total_star)}⭐ (kỳ này ${sign(r.period_star)}) · về số ${r.pct}%`)].join("\n");
    toast((await copyText(text)) ? "Đã copy BXH" : "Không copy được");
  };
  await load();
  const off = onChange((w) => { if (w === "results" || w === "staff") load(); });
  return () => off();
}

async function load() {
  if (!$("#rkTable")) return;
  try { st.rows = await rankFilter(await rpc("leaderboard", { p_from: st.from, p_to: st.to })); }
  catch (e) { $("#rkTable").innerHTML = `<div class="banner bad"><div>${esc(errMsg(e))}</div></div>`; return; }
  document.querySelectorAll("#rkDept [data-d]").forEach((b) => { b.hidden = !!b.dataset.d && !st.rows.some((r) => r.dept === b.dataset.d); });
  draw();
}
const rows = () => applySort(st.rows.filter((r) => !st.dept || r.dept === st.dept).map((r) => ({ ...r, pct: r.all_items ? Math.round(r.ok_items * 100 / r.all_items) : 0 })), st.sort);

function verdict(r) {
  if (!r.days) return '<span class="pill mute">Chưa có báo cáo</span>';
  if (r.late >= 3) return '<span class="pill bad">Hay nộp trễ</span>';
  if (r.risk_streak >= Number(setting("STREAK_PENALTY_STAR", 5))) return '<span class="pill bad">Chuỗi nguy hiểm</span>';
  if (r.pct >= 60) return '<span class="pill ok">Tốt</span>';
  if (r.pct >= 35) return '<span class="pill warn">Cần cố gắng</span>';
  return '<span class="pill bad">Yếu</span>';
}

function draw() {
  if (!$("#rkTable")) return;
  const list = rows();
  const byTotal = [...list].sort((a, b) => b.total_star - a.total_star);
  const bestPeriod = [...list].sort((a, b) => b.period_star - a.period_star)[0];
  const note = S.me.role === "employee" && setting("EMPLOYEE_SEE_LEADERBOARD", false) !== true ? `<p class="hn-note">Bạn chỉ xem được số liệu của chính mình. Chủ quản có thể bật cho nhân viên xem BXH toàn siêu thị.</p>` : "";
  if (!list.length) { $("#rkTable").innerHTML = `<section class="hn-card"><p class="hn-none">Chưa có dữ liệu.</p></section>${note}`; return; }
  const rank = new Map(byTotal.map((r, i) => [r.staff_id, i + 1])), lv = (p) => (p >= 60 ? "g" : p >= 35 ? "y" : "r");   // mốc về số 60 / 35 giữ như cũ
  const col = (v) => `<span class="${v > 0 ? "pos" : v < 0 ? "neg" : "muted"}">${sign(v)}</span>`;
  $("#rkTable").innerHTML = `<div class="hl-col">${podium(byTotal.map((r) => ({ name: r.name, sub: r.dept, val: fmt(r.total_star) })), "Top 3 nhiều sao")}
    ${bestPeriod?.period_star > 0 && list.length > 1 ? `<p class="hn-warn sl-good">Tăng nhiều sao nhất kỳ này: <b>${esc(bestPeriod.name)}</b>, <b>${sign(bestPeriod.period_star)}</b> sao.</p>` : ""}
    <div class="hs-th"><h3>${list.length > 1 ? "Tất cả nhân viên" : "Số của bạn"}</h3><span>${dmy(st.from)} → ${dmy(st.to)}</span></div>
    ${bars(list.map((r) => ({ pos: rank.get(r.staff_id), name: r.name, me: r.staff_id === S.me.staff_id, sub: esc(r.dept), k: r.days ? lv(r.pct) : "", w: r.pct, pc: fmt(r.total_star), nd: col(r.period_star), md: r.days ? `<span class="sl-pct ${lv(r.pct)}">Về số ${r.pct}%</span>${verdict(r)}` : verdict(r) })), ["Tỉ lệ về số", "Tổng sao", "Kỳ này", "Đánh giá"], "st")}
    <p class="hn-note">Màu theo tỉ lệ về số: xanh từ 60%, vàng 35–59%, đỏ dưới 35%.</p>${note}
    <details class="hn-det" data-k="full" ${st.open ? "open" : ""}><summary>Bảng đầy đủ: ngày báo cáo, tăng ca, dùng sao, trễ, môn nguy cơ</summary><div class="tbl-wrap"><table><thead><tr><th>Hạng</th>${sortTh(st.sort, "name", "Nhân viên")}${sortTh(st.sort, "total_star", "Tổng sao", "num")}${sortTh(st.sort, "period_star", "Sao kỳ này", "num")}${sortTh(st.sort, "pct", "Tỉ lệ về số", "num")}${sortTh(st.sort, "days", "Ngày BC", "num")}${sortTh(st.sort, "overtime", "Tăng ca", "num")}${sortTh(st.sort, "used_star", "Dùng sao", "num")}${sortTh(st.sort, "late", "Trễ", "num")}${sortTh(st.sort, "risk_streak", "Môn nguy cơ")}</tr></thead><tbody>
    ${list.map((r) => `<tr><td>${rank.get(r.staff_id)}</td><td><b>${esc(r.name)}</b><div class="tiny muted">${esc(r.dept)}</div></td>
      <td class="num"><b>${fmt(r.total_star)}</b></td><td class="num">${col(r.period_star)}</td>
      <td class="num">${r.pct}% <span class="muted">(${r.ok_items}/${r.all_items})</span></td>
      <td class="num">${r.days}</td><td class="num">${r.overtime || ""}</td><td class="num">${r.used_star || ""}</td><td class="num ${r.late ? "neg" : ""}">${r.late || ""}</td>
      <td class="small">${r.risk_item ? `${esc(r.risk_item)} <b class="${r.risk_streak >= 3 ? "neg" : ""}">${r.risk_streak}</b> ngày` : '<span class="muted">—</span>'}</td></tr>`).join("")}
    </tbody></table></div></details></div>`;
}
