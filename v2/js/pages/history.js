// Trang Lịch sử báo cáo
import { $, $$, esc, fmt, sign, starHtml, toast, vnToday, addDays, monthStart, weekStart, dmy, dow, download, csv, copyText, confirmBox, sortTh, sorter, applySort, shortName } from "../ui.js";
import { sb, S, rpc, onChange, isManager, visibleStaff, staffById, depts, errMsg, setting } from "../store.js";
import { isPgStaff } from "./report-pg.js";

// D52 📦 PG: doanh thu lưu NGHÌN ĐỒNG → hiện triệu
const tr = (k) => { const v = (Number(k) || 0) / 1000; return v >= 100 ? fmt(v, 0) : v >= 10 ? fmt(v, 1) : fmt(v, 2); };
const COMP = { DUNG_SAO: "Dùng sao", TANG_CA: "Tăng ca", GHI_NHAN: "Ghi nhận", PHAT_TRE: "Phạt trễ", TIKTOK_PHAT: "Phạt TikTok" };
let st;

export async function render(view) {
  const today = vnToday();
  st = { range: "7d", from: addDays(today, -6), to: today, staff: "", dept: "", status: "", rows: [], pg: [], pgBy: "day", sort: { key: "report_date", dir: -1 }, group: "day" };
  view.innerHTML = `
    <div class="page-h"><div><h1>Lịch sử báo cáo</h1><p>Tra cứu từng ca, thống kê nhanh, xuất CSV</p></div>
      <div class="row"><button class="btn small" id="hCopy" type="button">📋 Copy tóm tắt</button><button class="btn small" id="hCsv" type="button">⬇️ CSV</button></div></div>
    <div class="card" style="margin-bottom:14px"><div class="fields">
      <label>Thời gian<select id="hRange"><option value="today">Hôm nay</option><option value="7d" selected>7 ngày gần nhất</option><option value="week">Tuần này</option><option value="month">Từ đầu tháng</option><option value="lastmonth">Tháng trước</option><option value="custom">Tuỳ chọn…</option></select></label>
      <label>Từ ngày<input type="date" id="hFrom" value="${st.from}"></label>
      <label>Đến ngày<input type="date" id="hTo" value="${st.to}" max="${today}"></label>
      ${S.staff.length > 1 ? `<label>Bộ phận<select id="hDept"><option value="">Tất cả</option>${depts().map((d) => `<option>${esc(d)}</option>`).join("")}</select></label>
      <label>Nhân viên<select id="hStaff"><option value="">Tất cả</option>${S.staff.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}${s.hidden ? " (ẩn)" : ""}</option>`).join("")}</select></label>` : ""}
      <label>Trạng thái<select id="hStatus"><option value="">Tất cả</option><option value="ok">Về số</option><option value="no">Chưa về</option><option value="TANG_CA">Tăng ca</option><option value="minus">Bị trừ sao</option><option value="PHAT_TRE">Nộp trễ</option></select></label>
    </div></div>
    <div id="hPg"></div>
    <div class="stats" id="hStats"></div>
    <div class="row" style="margin-bottom:10px"><div class="seg" id="hGroup"><button data-g="day" class="on" type="button">Theo ca</button><button data-g="row" type="button">Từng dòng</button></div><span class="muted small" id="hCount"></span></div>
    <div id="hTable"></div>`;
  const setRange = (r) => {
    const t = vnToday();
    const map = { today: [t, t], "7d": [addDays(t, -6), t], week: [weekStart(t), t], month: [monthStart(t), t], lastmonth: [monthStart(addDays(monthStart(t), -1)), addDays(monthStart(t), -1)] };
    if (map[r]) { [st.from, st.to] = map[r]; $("#hFrom").value = st.from; $("#hTo").value = st.to; }
  };
  $("#hRange").onchange = (e) => { st.range = e.target.value; setRange(st.range); load(); };
  $("#hFrom").onchange = (e) => { st.from = e.target.value; $("#hRange").value = "custom"; load(); };
  $("#hTo").onchange = (e) => { st.to = e.target.value; $("#hRange").value = "custom"; load(); };
  $("#hDept")?.addEventListener("change", (e) => { st.dept = e.target.value; draw(); });
  $("#hStaff")?.addEventListener("change", (e) => { st.staff = e.target.value; draw(); });
  $("#hStatus").onchange = (e) => { st.status = e.target.value; draw(); };
  $("#hGroup").onclick = (e) => { const b = e.target.closest("[data-g]"); if (!b) return; st.group = b.dataset.g; $$("#hGroup button").forEach((x) => x.classList.toggle("on", x === b)); draw(); };
  $("#hCsv").onclick = exportCsv;
  $("#hCopy").onclick = copySummary;
  $("#hTable").addEventListener("click", onTableClick);
  $("#hPg").addEventListener("click", (e) => { const b = e.target.closest("[data-pgby]"); if (b) { st.pgBy = b.dataset.pgby; drawPg(); return; } const d = e.target.closest("[data-pgd]"); if (d) pgDetail(d.dataset.pgd); });
  await load();
  const off = onChange((w) => { if (w === "results") load(); });
  return () => off();
}

async function load() {
  if (!$("#hTable")) return;
  $("#hTable").innerHTML = `<div class="empty">Đang tải…</div>`;
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("daily_results").select("id,report_date,staff_id,staff_name,item_name,actual,rate_pct,star_change,status,compensation,submitted_at")
      .gte("report_date", st.from).lte("report_date", st.to).order("report_date", { ascending: false }).order("id").range(from, from + 999);
    if (error) { $("#hTable").innerHTML = `<div class="banner bad"><div>${esc(errMsg(error))}</div></div>`; return; }
    rows.push(...data); if (data.length < 1000) break;
  }
  st.rows = rows;
  // D52: số PG (số lượng, doanh thu, bán kèm) — lấy rộng ra đầu tuần / đầu tháng để xem theo tuần, tháng
  const pf = [weekStart(st.from), monthStart(st.from)].sort()[0];
  const pr = await sb.from("pg_reports").select("staff_id,report_date,kind,qty,revenue,addons").eq("kind", "day").gte("report_date", pf).lte("report_date", st.to).order("report_date", { ascending: false });
  st.pg = pr.data || [];
  draw();
}

function filtered() {
  return st.rows.filter((r) => {
    const s = staffById(r.staff_id);
    if (st.staff && r.staff_id !== st.staff) return false;
    if (st.dept && s?.dept !== st.dept) return false;
    if (st.status === "ok" && r.status !== "Về số") return false;
    if (st.status === "no" && r.status !== "Chưa về") return false;
    if (st.status === "TANG_CA" && r.compensation !== "TANG_CA") return false;
    if (st.status === "PHAT_TRE" && r.compensation !== "PHAT_TRE") return false;
    if (st.status === "minus" && !(r.star_change < 0)) return false;
    return true;
  });
}

function draw() {
  if (!$("#hTable")) return;
  drawPg();
  const rows = filtered();
  const items = rows.filter((r) => r.status === "Về số" || r.status === "Chưa về");
  const ok = items.filter((r) => r.status === "Về số").length;
  const plus = rows.reduce((a, r) => a + Math.max(0, r.star_change), 0), minus = rows.reduce((a, r) => a + Math.min(0, r.star_change), 0);
  const shifts = new Set(rows.map((r) => r.report_date + "|" + r.staff_id)).size;
  $("#hStats").innerHTML = `
    <div class="stat"><small>Số ca báo cáo</small><b>${fmt(shifts)}</b></div>
    <div class="stat"><small>Tỉ lệ về số</small><b class="pos">${items.length ? Math.round(ok * 100 / items.length) : 0}%</b></div>
    <div class="stat"><small>Sao thưởng</small><b class="pos">${sign(plus)}⭐</b></div>
    <div class="stat"><small>Sao trừ</small><b class="neg">${sign(minus)}⭐</b></div>
    <div class="stat"><small>Lượt tăng ca</small><b>${fmt(rows.filter((r) => r.compensation === "TANG_CA").length)}</b></div>
    <div class="stat"><small>Lượt nộp trễ</small><b>${fmt(rows.filter((r) => r.compensation === "PHAT_TRE").length)}</b></div>`;
  $("#hCount").textContent = `${fmt(rows.length)} dòng · ${dmy(st.from)} → ${dmy(st.to)}`;
  if (!rows.length) { $("#hTable").innerHTML = `<div class="tbl-wrap"><div class="empty">Không có báo cáo trong khoảng này.</div></div>`; return; }
  const mgr = isManager();
  if (st.group === "day") {
    const map = new Map();
    for (const r of rows) {
      const k = r.report_date + "|" + r.staff_id;
      const x = map.get(k) || { report_date: r.report_date, staff_id: r.staff_id, name: staffById(r.staff_id)?.name || r.staff_name, ok: 0, all: 0, star: 0, ot: 0, late: false, at: r.submitted_at, pg: r.status === "Báo cáo PG" };
      if (r.status === "Về số" || r.status === "Chưa về") { x.all++; if (r.status === "Về số") x.ok++; }
      x.star += r.star_change; if (r.compensation === "TANG_CA") x.ot++; if (r.compensation === "PHAT_TRE") x.late = true;
      if (r.submitted_at > x.at) x.at = r.submitted_at;
      map.set(k, x);
    }
    const list = applySort([...map.values()].map((x) => ({ ...x, pct: x.all ? Math.round(x.ok * 100 / x.all) : 0 })), st.sort);
    $("#hTable").innerHTML = `<div class="tbl-wrap"><table><thead><tr>
      ${sortTh(st.sort, "report_date", "Ngày")}${sortTh(st.sort, "name", "Nhân viên")}${sortTh(st.sort, "pct", "Về số", "num")}${sortTh(st.sort, "star", "Sao", "num")}${sortTh(st.sort, "ot", "Tăng ca", "num")}<th>Ghi chú</th><th></th></tr></thead><tbody>
      ${list.map((x) => `<tr><td>${dow(x.report_date)} ${dmy(x.report_date)}</td><td>${esc(x.name)}</td><td class="num">${x.pg ? pgCell(x.report_date, x.staff_id) : `${x.ok}/${x.all}`}</td><td class="num">${x.pg ? `<span class="muted">—</span>` : starHtml(x.star)}</td><td class="num">${x.ot || ""}</td>
        <td>${x.late ? '<span class="pill bad">Nộp trễ</span>' : ""}</td>
        <td class="num"><button class="btn small ghost" data-detail="${esc(x.report_date)}|${esc(x.staff_id)}" type="button">Chi tiết</button>${mgr ? `<button class="btn small ghost danger" data-delday="${esc(x.report_date)}|${esc(x.staff_id)}" type="button" title="Xoá cả ca">🗑️</button>` : ""}</td></tr>`).join("")}
      </tbody></table></div>`;
  } else {
    const list = applySort(rows.map((r) => ({ ...r, name: staffById(r.staff_id)?.name || r.staff_name })), st.sort);
    $("#hTable").innerHTML = `<div class="tbl-wrap"><table><thead><tr>
      ${sortTh(st.sort, "report_date", "Ngày")}${sortTh(st.sort, "name", "Nhân viên")}${sortTh(st.sort, "item_name", "Môn")}${sortTh(st.sort, "actual", "Thực đạt", "num")}${sortTh(st.sort, "rate_pct", "%", "num")}${sortTh(st.sort, "star_change", "Sao", "num")}<th>Trạng thái</th><th>Phương án</th>${mgr ? "<th></th>" : ""}</tr></thead><tbody>
      ${list.slice(0, 1500).map((r) => `<tr><td>${dmy(r.report_date)}</td><td>${esc(shortName(r.name))}</td><td>${esc(r.item_name)}</td><td class="num">${fmt(r.actual, 2)}</td><td class="num">${r.rate_pct == null ? "" : fmt(r.rate_pct) + "%"}</td><td class="num">${starHtml(r.star_change)}</td>
        <td>${statusPill(r)}</td><td class="small muted">${COMP[r.compensation] || esc(r.compensation)}</td>${mgr ? `<td><button class="btn small ghost danger" data-delrow="${r.id}" type="button" title="Xoá dòng">🗑️</button></td>` : ""}</tr>`).join("")}
      </tbody></table>${list.length > 1500 ? `<div class="empty">Hiển thị 1.500/${fmt(list.length)} dòng — thu hẹp bộ lọc hoặc xuất CSV.</div>` : ""}</div>`;
  }
}
const statusPill = (r) => r.status === "Về số" ? '<span class="pill ok">Về số</span>' : r.status === "Chưa về" ? '<span class="pill mute">Chưa về</span>' : `<span class="pill bad">${esc(r.status)}</span>`;

async function onTableClick(e) {
  const th = e.target.closest("th[data-sort]");
  if (th) { sorter(st.sort, th.dataset.sort); return draw(); }
  const d = e.target.closest("[data-detail]");
  if (d) {
    const [date, sid] = d.dataset.detail.split("|");
    if (isPgStaff(sid)) return pgDetail(`${date}|${sid}`);
    const rows = st.rows.filter((r) => r.report_date === date && r.staff_id === sid);
    const { modal } = await import("../ui.js");
    return modal(`<h3>${esc(staffById(sid)?.name || sid)} · ${dmy(date)}</h3><div class="tbl-wrap"><table><thead><tr><th>Môn</th><th class="num">Thực đạt</th><th class="num">%</th><th class="num">Sao</th><th>Phương án</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td>${esc(r.item_name)}</td><td class="num">${fmt(r.actual, 2)}</td><td class="num">${r.rate_pct == null ? "" : r.rate_pct + "%"}</td><td class="num">${starHtml(r.star_change)}</td><td class="small">${statusPill(r)} ${COMP[r.compensation] || ""}</td></tr>`).join("")}
      </tbody></table></div><p class="tiny muted">Gửi lúc ${new Date(rows[0]?.submitted_at).toLocaleString("vi-VN")}</p><div class="modal-actions"><button class="btn primary" data-v="ok">Đóng</button></div>`);
  }
  const dd = e.target.closest("[data-delday]");
  if (dd) {
    const [date, sid] = dd.dataset.delday.split("|");
    if (!(await confirmBox("Xoá cả ca báo cáo?", `Xoá toàn bộ báo cáo ngày <b>${dmy(date)}</b> của <b>${esc(staffById(sid)?.name || sid)}</b>. Sao của ca này sẽ được hoàn lại.`, "Xoá ca", true))) return;
    try { const r = await rpc("delete_report_day", { p_staff: sid, p_date: date }); toast(`Đã xoá ${r.deleted} dòng`); load(); } catch (err) { toast(errMsg(err), 4000); }
  }
  const dr = e.target.closest("[data-delrow]");
  if (dr) {
    if (!(await confirmBox("Xoá dòng báo cáo?", "Sao của dòng này sẽ được hoàn lại.", "Xoá", true))) return;
    try { await rpc("delete_result", { p_id: Number(dr.dataset.delrow) }); toast("Đã xoá"); load(); } catch (err) { toast(errMsg(err), 4000); }
  }
}

function exportCsv() {
  const rows = filtered();
  download(`lich-su-bao-cao_${st.from}_${st.to}.csv`, csv([["Ngày", "Mã NV", "Nhân viên", "Môn", "Thực đạt", "% đạt", "Sao", "Trạng thái", "Phương án", "Gửi lúc"],
    ...rows.map((r) => [r.report_date, r.staff_id, staffById(r.staff_id)?.name || r.staff_name, r.item_name, r.actual, r.rate_pct ?? "", r.star_change, r.status, COMP[r.compensation] || r.compensation, r.submitted_at])]));
}
async function copySummary() {
  const rows = filtered(), by = new Map();
  for (const r of rows) { const x = by.get(r.staff_id) || { ok: 0, all: 0, star: 0, days: new Set() }; if (r.status === "Về số" || r.status === "Chưa về") { x.all++; if (r.status === "Về số") x.ok++; } x.star += r.star_change; x.days.add(r.report_date); by.set(r.staff_id, x); }
  const list = [...by.entries()].sort((a, b) => b[1].star - a[1].star);
  const text = [`📊 TÓM TẮT THI ĐUA ${dmy(st.from)} → ${dmy(st.to)}`, ...list.map(([id, x], i) => `${i + 1}. ${staffById(id)?.name || id}: ${sign(x.star)}⭐ · về số ${x.ok}/${x.all} · ${x.days.size} ngày`)].join("\n");
  toast((await copyText(text)) ? "Đã copy tóm tắt" : "Không copy được");
}

// ---------- D52 📦 Thống kê PG: doanh thu · số lượng · bán kèm theo ngày / tuần / tháng ----------
const pgRow = (date, sid) => st.pg.find((p) => p.report_date === date && p.staff_id === sid);
function pgCell(date, sid) {
  const p = pgRow(date, sid);
  return p ? `<span class="pg-cell">📦 SL <b>${fmt(p.qty, 2)}</b> · DT <b>${tr(p.revenue)}</b> tr${(p.addons || []).length ? ` · +${p.addons.length} bán kèm` : ""}</span>` : `<span class="muted">📦 PG</span>`;
}
const addTxt = (m) => [...m.entries()].filter(([, a]) => a.qty || a.revenue).map(([n, a]) => `${esc(n)} <b>${fmt(a.qty, 2)}</b>${a.revenue ? ` <span class="muted">(${tr(a.revenue)} tr)</span>` : ""}`).join(" · ");
function pgAgg(list) {
  const a = { qty: 0, revenue: 0, days: new Set(), add: new Map() };
  for (const p of list) {
    a.qty += Number(p.qty) || 0; a.revenue += Number(p.revenue) || 0; a.days.add(p.report_date);
    for (const x of p.addons || []) { const m = a.add.get(x.name) || { qty: 0, revenue: 0 }; m.qty += Number(x.qty) || 0; m.revenue += Number(x.revenue) || 0; a.add.set(x.name, m); }
  }
  return a;
}
function drawPg() {
  const el = $("#hPg"); if (!el) return;
  const pgIds = visibleStaff().filter((s) => isPgStaff(s.id)).map((s) => s.id);
  const want = pgIds.filter((id) => (!st.staff || st.staff === id) && (!st.dept || staffById(id)?.dept === st.dept));
  if (!want.length) { el.innerHTML = ""; return; }
  const by = st.pgBy, rows = st.pg.filter((p) => want.includes(p.staff_id));
  const inRange = rows.filter((p) => p.report_date >= st.from && p.report_date <= st.to);
  const keyOf = (d) => by === "day" ? d : by === "week" ? weekStart(d) : d.slice(0, 7);
  const label = (k) => by === "day" ? `${dow(k)} ${dmy(k).slice(0, 5)}` : by === "week" ? `Tuần ${dmy(k).slice(0, 5)} – ${dmy(addDays(k, 6)).slice(0, 5)}` : `Tháng ${k.slice(5, 7)}/${k.slice(0, 4)}`;
  const src = by === "day" ? inRange : rows.filter((p) => keyOf(p.report_date) >= keyOf(st.from));
  const groups = new Map();
  for (const p of src) { const k = keyOf(p.report_date) + "|" + p.staff_id; groups.set(k, [...(groups.get(k) || []), p]); }
  const list = [...groups.entries()].map(([k, l]) => { const [per, sid] = k.split("|"); return { per, sid, a: pgAgg(l) }; }).sort((x, y) => y.per.localeCompare(x.per) || (staffById(x.sid)?.name || "").localeCompare(staffById(y.sid)?.name || ""));
  const T = pgAgg(inRange), U = setting("PG_REV_UNIT", "nghìn đ");
  const perPg = want.map((id) => ({ id, a: pgAgg(inRange.filter((p) => p.staff_id === id)) }));
  el.innerHTML = `<div class="card pg-stat" style="margin-bottom:14px">
    <div class="card-h"><h2>📦 Báo cáo PG</h2><span class="small muted">${dmy(st.from)} → ${dmy(st.to)} · PG không tính sao / target</span></div>
    <div class="stats pg-kpi">
      <div class="stat"><small>Doanh thu</small><b>${tr(T.revenue)} <span class="small">triệu</span></b></div>
      <div class="stat"><small>Số lượng bán</small><b>${fmt(T.qty, 2)}</b></div>
      <div class="stat"><small>Bán kèm</small><b>${fmt([...T.add.values()].reduce((s, a) => s + a.qty, 0), 2)}</b><span class="tiny muted">${[...T.add.keys()].map(esc).join(", ") || "chưa có"}</span></div>
      <div class="stat"><small>DT / ngày báo cáo</small><b>${T.days.size ? tr(T.revenue / [...new Set(inRange.map((p) => p.report_date + p.staff_id))].length) : 0} <span class="small">tr</span></b></div>
    </div>
    ${perPg.length > 1 ? `<div class="pg-who">${perPg.map((x) => `<div><b>${esc(staffById(x.id)?.name || x.id)}</b><span>DT <b>${tr(x.a.revenue)}</b> tr · SL <b>${fmt(x.a.qty, 2)}</b> · ${x.a.days.size} ngày${x.a.add.size ? ` · bán kèm: ${addTxt(x.a.add)}` : ""}</span></div>`).join("")}</div>` : ""}
    <div class="row" style="margin:10px 0 8px"><div class="seg">${[["day", "Theo ngày"], ["week", "Theo tuần"], ["month", "Theo tháng"]].map(([k, l]) => `<button type="button" data-pgby="${k}" class="${by === k ? "on" : ""}">${l}</button>`).join("")}</div></div>
    ${list.length ? `<div class="tbl-wrap"><table class="nosort"><thead><tr><th>${by === "day" ? "Ngày" : by === "week" ? "Tuần" : "Tháng"}</th><th>PG</th><th class="num">Số lượng</th><th class="num">Doanh thu (tr)</th><th>Bán kèm</th>${by === "day" ? "<th></th>" : `<th class="num">Ngày BC</th>`}</tr></thead><tbody>
      ${list.map((x) => `<tr><td>${label(x.per)}</td><td>${esc(staffById(x.sid)?.name || x.sid)}</td><td class="num"><b>${fmt(x.a.qty, 2)}</b></td><td class="num"><b>${tr(x.a.revenue)}</b></td><td class="small">${addTxt(x.a.add) || '<span class="muted">—</span>'}</td>${by === "day" ? `<td class="num"><button class="btn small ghost" type="button" data-pgd="${x.per}|${esc(x.sid)}">Chi tiết</button></td>` : `<td class="num">${x.a.days.size}</td>`}</tr>`).join("")}
      </tbody></table></div>` : `<div class="empty">Chưa có báo cáo PG trong khoảng này.</div>`}
    <p class="tiny muted" style="margin:8px 2px 0">Doanh thu PG nhập theo ${esc(U)}, hiện ở đây theo triệu đồng.${by !== "day" ? " Tuần / tháng tính cả các ngày trước \"Từ ngày\" trong cùng tuần / tháng." : ""}</p></div>`;
}
async function pgDetail(key) {
  const [date, sid] = key.split("|"), p = pgRow(date, sid);
  const { modal } = await import("../ui.js");
  const mon = pgAgg(st.pg.filter((x) => x.staff_id === sid && x.report_date.slice(0, 7) === date.slice(0, 7) && x.report_date <= date));
  return modal(`<h3>📦 ${esc(staffById(sid)?.name || sid)} · ${dow(date)} ${dmy(date)}</h3>
    ${p ? `<div class="stats" style="margin:6px 0 10px"><div class="stat"><small>Số lượng</small><b>${fmt(p.qty, 2)}</b></div><div class="stat"><small>Doanh thu</small><b>${tr(p.revenue)} <span class="small">triệu</span></b></div></div>
      <div class="tbl-wrap"><table class="nosort"><thead><tr><th>Bán kèm</th><th class="num">SL</th><th class="num">DT (tr)</th></tr></thead><tbody>
      ${(p.addons || []).length ? p.addons.map((a) => `<tr><td>${esc(a.name)}</td><td class="num">${fmt(a.qty, 2)}</td><td class="num">${a.revenue ? tr(a.revenue) : "—"}</td></tr>`).join("") : `<tr><td colspan="3" class="muted">Không bán kèm</td></tr>`}
      </tbody></table></div>` : `<div class="empty">Chưa có số báo cáo PG ngày này.</div>`}
    <p class="small" style="margin:10px 0 0"><b>Lũy kế tháng ${date.slice(5, 7)} tới ngày này:</b> SL ${fmt(mon.qty, 2)} · DT ${tr(mon.revenue)} tr${mon.add.size ? ` · bán kèm: ${addTxt(mon.add)}` : ""}</p>
    <div class="modal-actions"><button class="btn primary" data-v="ok">Đóng</button></div>`);
}