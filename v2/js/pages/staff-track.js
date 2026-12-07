// D90 👥 Chi tiết NV (🏅 Xếp hạng): cả siêu thị cùng xem — 3 mẫu bảng theo dõi nhân viên
//   🧮 Ma trận NV × môn thi đua (số thẻ BI từng NV) · 📅 Phiếu 1 NV theo ngày · 🎯 Cam kết + hành động
//   Số lấy qua staff_board / staff_sheet / commit_board (security definer: NV xem được bảng chung, không xem ảnh / link).
import { $, esc, fmt, vnToday, dm, shortName } from "../ui.js";
import { rpc, errMsg, staffById, S } from "../store.js";
import { sameProg } from "../prog-match.js";

let st;
const pc = (x) => (x === null || x === undefined || x === "" || isNaN(Number(x)) ? null : Number(x));
const cell = (p) => (p === null ? `<td class="num muted">·</td>` : `<td class="num ${p >= 100 ? "pos" : p >= 70 ? "star" : p > 0 ? "" : "neg"}" style="${p >= 100 ? "background:rgba(34,160,90,.14)" : p >= 70 ? "background:rgba(240,170,30,.16)" : p > 0 ? "background:rgba(240,120,40,.10)" : "background:rgba(220,60,60,.10)"}"><b>${fmt(p, p >= 100 ? 0 : 1)}</b></td>`);
const nameOf = (id, fb) => staffById(id)?.name || fb || id;

export async function render(view) {
  st = { tab: "mx", board: null, sort: "rev", staff: S.me?.staff_id || "", month: vnToday().slice(0, 7), round: null };
  view.innerHTML = `<div class="page-h"><div><h1>👥 Chi tiết nhân viên</h1><p>Bảng theo dõi từng NV · cả siêu thị cùng xem · số từ thẻ BI NV, báo cáo ngày, việc và cam kết</p></div></div>
    <div class="seg" id="stTabs" style="margin-bottom:10px"><button type="button" data-t="mx" class="on">🧮 NV × môn thi đua</button><button type="button" data-t="day">📅 Phiếu NV theo ngày</button><button type="button" data-t="cm">🎯 Cam kết & hành động</button></div>
    <div id="stBody"><p class="small muted">Đang tải…</p></div>`;
  $("#stTabs").onclick = (e) => { const b = e.target.closest("[data-t]"); if (!b) return; st.tab = b.dataset.t; view.querySelectorAll("#stTabs button").forEach((x) => x.classList.toggle("on", x === b)); draw(); };
  await draw();
}

async function board() { if (!st.board) st.board = (await rpc("staff_board", {})) || []; return st.board; }

async function draw() {
  const box = $("#stBody"); if (!box) return;
  box.innerHTML = `<p class="small muted">Đang tải…</p>`;
  try { await (st.tab === "mx" ? matrix(box) : st.tab === "day" ? sheet(box) : commits(box)); }
  catch (e) { if ($("#stBody")) $("#stBody").innerHTML = `<div class="banner bad"><div>${esc(errMsg(e))}</div></div>`; }
}

// ---- 🧮 Ma trận
async function matrix(box) {
  const rows = await board(); if (!$("#stBody")) return;
  if (!rows.length) { box.innerHTML = `<div class="empty">Chưa có thẻ BI nhân viên nào. Quản lý úp ảnh thẻ NV ở 🏢 Siêu thị → 📥 Số liệu BI.</div>`; return; }
  const cols = [];   // gộp môn theo tên chuẩn hoá
  for (const r of rows) for (const p of [...r.programs, ...(r.nodata || []).map((n) => ({ name: n, pct: 0 }))]) { const nm = p.name; if (nm && !cols.some((c) => sameProg(c.name, nm))) cols.push({ name: String(nm).replace(/^\s*T\d{1,2}\s*[-–]\s*/i, "") }); }
  const val = (r, c) => { const p = r.programs.find((x) => sameProg(x.name, c.name)); if (p) return pc(p.pct) ?? 0; return (r.nodata || []).some((x) => sameProg(x, c.name)) ? 0 : null; };
  for (const c of cols) { const v = rows.map((r) => val(r, c)).filter((x) => x !== null); c.n = v.length; c.sold = v.filter((x) => x > 0).length; c.avg = v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; }
  cols.sort((a, b) => b.sold - a.sold || b.avg - a.avg);
  const key = st.sort, list = [...rows].sort((a, b) => key === "rev" ? (pc(b.s.revenue_qd) ?? -1) - (pc(a.s.revenue_qd) ?? -1) : key === "name" ? String(a.name).localeCompare(String(b.name), "vi") : (val(b, cols.find((c) => c.name === key)) ?? -1) - (val(a, cols.find((c) => c.name === key)) ?? -1));
  const through = rows.map((r) => r.through).filter(Boolean).sort().pop();
  box.innerHTML = `<p class="tiny muted">Ô = % đạt của NV ở môn đó (theo target riêng của NV) · <b class="pos">xanh ≥ 100%</b> · <b class="star">vàng 70–100%</b> · cam đang bán · <b class="neg">đỏ chưa bán</b> · "·" thẻ không có môn này. Số tới hết ${through ? dm(through) : "?"}. Bấm tên cột để xếp, bấm tên NV để xem phiếu.</p>
    <div class="tbl-wrap" style="max-height:70vh;overflow:auto"><table><thead><tr><th style="position:sticky;left:0;background:var(--card,#fff);z-index:2" data-k="name">Nhân viên</th><th class="num" data-k="rev">DT QĐ</th><th class="num">% MT</th>${cols.map((c) => `<th class="num" data-k="${esc(c.name)}" style="min-width:74px;cursor:pointer" title="${c.sold}/${c.n} NV đã bán · TB ${fmt(c.avg, 0)}%"><span class="tiny">${esc(c.name)}</span><div class="tiny muted">${c.sold}/${c.n}</div></th>`).join("")}</tr></thead><tbody>
    ${list.map((r) => `<tr><td style="position:sticky;left:0;background:var(--card,#fff)"><a href="#" data-sheet="${esc(r.staff_id)}"><b>${esc(shortName(nameOf(r.staff_id, r.name)))}</b></a></td><td class="num">${pc(r.s.revenue_qd) === null ? "—" : fmt(pc(r.s.revenue_qd), 1)}</td><td class="num">${pc(r.s.pct_target) === null ? "—" : fmt(pc(r.s.pct_target), 0) + "%"}</td>${cols.map((c) => cell(val(r, c))).join("")}</tr>`).join("")}
    </tbody></table></div>`;
  box.onclick = (e) => {
    const a = e.target.closest("[data-sheet]"); if (a) { e.preventDefault(); st.staff = a.dataset.sheet; st.tab = "day"; document.querySelectorAll("#stTabs button").forEach((x) => x.classList.toggle("on", x.dataset.t === "day")); return draw(); }
    const th = e.target.closest("th[data-k]"); if (th) { st.sort = th.dataset.k; matrix(box); }
  };
}

// ---- 📅 Phiếu 1 NV theo ngày
async function sheet(box) {
  const rows = await board(); if (!$("#stBody")) return;
  const ids = [...new Set([...rows.map((r) => r.staff_id), ...(S.me?.staff_id ? [S.me.staff_id] : [])])].filter(Boolean);
  if (!st.staff || !ids.includes(st.staff)) st.staff = ids[0] || "";
  if (!st.staff) { box.innerHTML = `<div class="empty">Chưa có nhân viên nào để xem.</div>`; return; }
  const m0 = st.month + "-01", today = vnToday(), last = (() => { const d = new Date(Date.UTC(+st.month.slice(0, 4), +st.month.slice(5, 7), 0)); return d.toISOString().slice(0, 10); })(), to = last > today ? today : last;
  const sh = await rpc("staff_sheet", { p_staff: st.staff, p_from: m0, p_to: to }); if (!$("#stBody")) return;
  const b = rows.find((r) => r.staff_id === st.staff), s = b?.s || {};
  const days = new Map();
  for (const r of sh.results || []) { const x = days.get(r.d) || { d: r.d, res: [], job: null }; x.res.push(r); days.set(r.d, x); }
  for (const j of sh.jobs || []) { const x = days.get(j.d) || { d: j.d, res: [], job: null }; x.job = j; days.set(j.d, x); }
  const list = [...days.values()].sort((a, b2) => (a.d < b2.d ? 1 : -1));
  const tot = (sh.results || []).reduce((a, r) => a + (Number(r.star) || 0), 0), jt = (sh.jobs || []).reduce((a, j) => ({ n: a.n + j.total, dn: a.dn + j.done, lt: a.lt + j.late, ms: a.ms + j.missed }), { n: 0, dn: 0, lt: 0, ms: 0 });
  box.innerHTML = `<div class="row" style="gap:8px;margin-bottom:10px"><label class="small">Nhân viên <select id="stWho" style="width:auto">${ids.map((id) => `<option value="${esc(id)}" ${id === st.staff ? "selected" : ""}>${esc(nameOf(id, rows.find((r) => r.staff_id === id)?.name))}</option>`).join("")}</select></label>
      <label class="small">Tháng <input type="month" id="stMonth" value="${esc(st.month)}" max="${today.slice(0, 7)}" style="width:auto"></label></div>
    <div class="stats"><div class="stat"><small>DT QĐ (tr)</small><b>${pc(s.revenue_qd) === null ? "—" : fmt(pc(s.revenue_qd), 1)}</b></div><div class="stat"><small>% target</small><b>${pc(s.pct_target) === null ? "—" : fmt(pc(s.pct_target), 0) + "%"}</b></div><div class="stat"><small>Thi đua</small><b>${pc(s.contest_pct) === null ? "—" : fmt(pc(s.contest_pct), 0) + "%"}${s.contest_total ? ` <span class="tiny muted">${s.contest_passed ?? 0}/${s.contest_total}</span>` : ""}</b></div>
      <div class="stat"><small>Sao trong tháng</small><b class="${tot >= 0 ? "pos" : "neg"}">${tot > 0 ? "+" : ""}${tot}</b></div><div class="stat"><small>Việc xong / giao</small><b>${jt.dn}/${jt.n}</b><span class="tiny ${jt.lt || jt.ms ? "neg" : "muted"}">${jt.lt} trễ · ${jt.ms} bỏ lỡ</span></div></div>
    ${b ? "" : `<p class="small muted">NV này chưa có thẻ BI tháng này.</p>`}
    ${list.length ? `<div class="tbl-wrap"><table><thead><tr><th>Ngày</th><th>Kết quả báo cáo từng môn</th><th class="num">Sao</th><th>Việc giao trong ngày</th></tr></thead><tbody>
      ${list.map((x) => { const stars = x.res.reduce((a, r) => a + (Number(r.star) || 0), 0), j = x.job; return `<tr><td><b>${dm(x.d)}</b></td><td class="small">${x.res.length ? x.res.map((r) => `<span class="pill ${/về số/i.test(r.status) ? "ok" : "mute"}" title="${esc(r.status)}">${esc(r.item)} ${fmt(Number(r.actual) || 0, 1)}${pc(r.pct) !== null ? ` · ${fmt(pc(r.pct), 0)}%` : ""}</span>`).join(" ") : '<span class="muted">không có báo cáo</span>'}</td>
        <td class="num ${stars > 0 ? "pos" : stars < 0 ? "neg" : "muted"}">${stars ? (stars > 0 ? "+" : "") + stars : "·"}</td>
        <td class="small">${j ? `${j.done}/${j.total} xong${j.late ? ` · <span class="neg">${j.late} trễ</span>` : ""}${j.missed ? ` · <span class="neg">${j.missed} bỏ lỡ</span>` : ""}${j.open ? ` · ${j.open} chưa làm` : ""}` : '<span class="muted">—</span>'}</td></tr>`; }).join("")}</tbody></table></div>` : `<div class="empty">Chưa có báo cáo hay việc nào trong tháng ${esc(st.month.slice(5))}/${esc(st.month.slice(0, 4))}.</div>`}
    <p class="tiny muted">Báo cáo từng môn = số NV nộp mỗi ngày (xanh = về số) · Sao = cộng/trừ từ báo cáo ngày · Việc tính theo ngày hạn, không tính việc được miễn.</p>`;
  $("#stWho").onchange = (e) => { st.staff = e.target.value; draw(); };
  $("#stMonth").onchange = (e) => { if (e.target.value) { st.month = e.target.value; draw(); } };
}

// ---- 🎯 Cam kết & hành động
async function commits(box) {
  const d = await rpc("commit_board", { p_round: st.round }); if (!$("#stBody")) return;
  if (!d.rounds?.length) { box.innerHTML = `<div class="empty">Chưa có vòng cam kết nào.</div>`; return; }
  st.round = d.round;
  const by = new Map(); for (const r of d.rows || []) by.set(r.staff_id, [...(by.get(r.staff_id) || []), r]);
  const ST = { pending: ["⏳", "chưa cam kết", "neg"], none: ["❌", "không cam kết", "neg"], committed: ["✅", "đã cam kết", ""], reported: ["📨", "đã báo cáo", "pos"] };
  const won = (d.rows || []).filter((r) => r.achieved).length;
  box.innerHTML = `<div class="row" style="gap:8px;margin-bottom:10px"><select id="stRound">${d.rounds.map((r) => `<option value="${r.id}" ${r.id === d.round ? "selected" : ""}>${dm(r.d)} → ${dm(r.next)}</option>`).join("")}</select><span class="small"><b>${by.size}</b> NV · <b>${(d.rows || []).length}</b> môn · 🏆 <b>${won}</b> hoàn tất</span></div>
    ${by.size ? `<div class="tbl-wrap"><table><thead><tr><th>Nhân viên</th><th>Môn</th><th class="num">Cam kết</th><th class="num">Đang có</th><th>Trạng thái</th><th>Hành động</th></tr></thead><tbody>
    ${[...by.entries()].map(([sid, l]) => l.map((r, i) => { const [ic, lb, cl] = r.achieved ? ["🏆", "hoàn tất", "pos"] : ST[r.status] || ST.pending; return `<tr>${i === 0 ? `<td rowspan="${l.length}"><b>${esc(shortName(nameOf(sid, r.name)))}</b></td>` : ""}<td>${esc(r.item)}</td><td class="num">${pc(r.target) === null ? "—" : fmt(pc(r.target), 0) + "%"}</td><td class="num">${pc(r.cur) === null ? "—" : fmt(pc(r.cur), 1) + "%"}</td><td class="${cl}">${ic} ${lb}${r.verdict ? ` · ${r.verdict === "dat" ? "Đạt" : "Chưa đạt"}` : ""}</td>
      <td class="small">${r.acts ? `${r.done}/${r.acts} xong${r.over ? ` · <span class="neg">${r.over} quá hạn</span>` : ""}${r.missed ? ` · <span class="neg">${r.missed} bỏ lỡ</span>` : ""}${r.done ? ` · 📷 ${r.photo}/${r.done} có ảnh` : ""}` : '<span class="muted">chưa chọn</span>'}</td></tr>`; }).join("")).join("")}</tbody></table></div>` : `<div class="empty">Vòng này chưa có dòng nào.</div>`}`;
  $("#stRound").onchange = (e) => { st.round = Number(e.target.value); draw(); };
}
