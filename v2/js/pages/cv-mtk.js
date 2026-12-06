// D79 📣 Truyền thông: mỗi NV 1 khu vực; ghi phát tờ rơi / chạy loa / MXH / treo phướn; NV ghi kết quả, QL đánh giá;
// QL copy bảng đúng mẫu "Kế hoạch hành động MTK theo từng cụm dân cư".
import { $, esc, toast, modal, confirmBox, vnToday, addDays, weekStart, monthStart, dm, dow, shortName, copyText } from "../ui.js";
import { S, rpc, isManager, errMsg } from "../store.js";
import { buildReport, toHtml, toTsv, headTsv, surveyCopy, parseCounts, countData, zoneInfo, zoneTotals, INFO, SURVEY, GROUPS, TITLE } from "../lib-mtk.js";

let B = null, host = null, week = "", month = "", span = "week", sel = "", openZone = "";
const err = (e) => toast(errMsg(e), 4500);
const KINDS = {
  flyer: { icon: "📄", label: "Phát tờ rơi", place: "Địa điểm / tuyến phát", time: "Thời gian phát", qty: "Số lượng tờ rơi" },
  loa: { icon: "📢", label: "Chạy loa", place: "Địa điểm chạy loa", time: "Thời gian chạy", info: "Nhân sự tham gia" },
  mxh: { icon: "📱", label: "Truyền thông MXH", place: "Kênh (Facebook, Zalo, TikTok…)", time: "Thời gian đăng", info: "Nội dung đăng" },
  phuon: { icon: "🚩", label: "Treo phướn", place: "Tuyến treo", time: "Thời gian treo", qty: "Số lượng phướn" },
};
const range = () => {
  if (span === "week") return [week, addDays(week, 6)];
  return [month, addDays(monthStart(addDays(month, 32)), -1)];
};
const staffOf = (id) => B.staff.find((s) => s.id === id);

export async function mtk(body) {
  host = body;
  week ||= weekStart(vnToday());
  month ||= monthStart(vnToday());
  const [from, to] = range();
  try { const [b, m] = await Promise.all([rpc("mtk_board", { p_from: from, p_to: to }), rpc("mtk_map")]); B = { ...b, zones: m.zones || [], surveys: m.surveys || [], extra: m.extra || [] }; } catch (e) { body.innerHTML = `<div class="banner bad"><div>${esc(errMsg(e))}</div></div>`; return; }
  if (!host.isConnected) return;
  const mgr = isManager(), me = S.me.staff_id;
  if (!mgr) sel = me; else if (!staffOf(sel)) sel = "";
  const nav = `<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:12px">
    <button class="btn small" data-nav="-1" type="button">‹</button><b>${span === "week" ? `Tuần ${dm(from)} – ${dm(to)}` : `Tháng ${from.slice(5, 7)}/${from.slice(0, 4)}`}</b>
    <button class="btn small" data-nav="1" type="button">›</button><button class="btn small ghost" data-nav="0" type="button">Hiện tại</button>
    <span class="chips"><button type="button" class="chip ${span === "week" ? "on" : ""}" data-span="week">Tuần</button><button type="button" class="chip ${span === "month" ? "on" : ""}" data-span="month">Tháng</button></span></div>`;
  body.innerHTML = nav + (mgr ? reportCard() + (sel ? mineCard(sel) : "") + surveyCard() + areaCard() : me ? myZone(me) + mineCard(me) : `<div class="empty">Tài khoản chưa gắn mã nhân viên.</div>`);
  body.onclick = click;
}

// ---------- phần của 1 NV: khu vực, hoạt động, kết quả, đánh giá ----------
function mineCard(id) {
  const s = staffOf(id); if (!s) return "";
  const mgr = isManager(), fl = B.flyers.filter((f) => f.staff_id === id), logs = B.logs.filter((l) => l.staff_id === id), w = B.weeks.filter((x) => x.staff_id === id);
  const one = span === "week" ? w.find((x) => x.week === week) : null;
  const item = (k, title, sub, btns) => `<div class="row" style="border-top:1px solid var(--line);padding:8px 0;gap:8px;flex-wrap:wrap"><span class="pill info">${KINDS[k].icon} ${KINDS[k].label}</span><span class="grow" style="min-width:180px"><b>${esc(title)}</b><div class="small muted">${sub}</div></span>${btns}</div>`;
  const list = [
    ...fl.map((f) => ({ d: f.d, h: item("flyer", f.route, `${dow(f.d)} ${dm(f.d)}${f.time_text ? " · " + esc(f.time_text) : ""} · ${f.done_qty ?? f.plan_qty} tờ · ${f.done_at ? "✅ đã nộp ảnh" : "⏳ chưa nộp ảnh (nộp ở tab 📄 Tờ rơi)"}${f.result ? " · " + esc(f.result) : ""}`,
      `<button class="btn small ${f.time_text ? "ghost" : "primary"}" type="button" data-fl="${f.task_id}|${esc(id)}">✏️ ${f.time_text ? "Sửa" : "Bổ sung"}</button>`) })),
    ...logs.map((l) => ({ d: l.d, h: item(l.kind, l.place, `${dow(l.d)} ${dm(l.d)} · ${esc(l.time_text)}${l.qty ? ` · ${l.qty} ${l.kind === "phuon" ? "phướn" : "tờ"}` : ""}${l.info ? " · " + esc(l.info) : ""}`,
      `<button class="btn small ghost" type="button" data-edit="${l.id}">✏️ Sửa</button><button class="btn small ghost danger" type="button" data-del="${l.id}">🗑</button>`) })),
  ].sort((a, b) => a.d.localeCompare(b.d));
  return `<div class="card" style="margin-bottom:14px" id="mtkMine"><div class="card-h" style="flex-wrap:wrap;gap:6px"><h2 style="flex:1 1 200px">📣 ${mgr ? esc(s.name) : "Truyền thông của tôi"}</h2>
      <span class="small" style="flex:1 1 100%;order:3">📍 Khu vực phụ trách: <b>${esc(areasOf(id).join(" + ") || "chưa được giao")}</b></span>${mgr ? `<button class="btn small ghost" type="button" data-close>✕ Đóng</button>` : ""}</div>
    <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:6px">${Object.entries(KINDS).map(([k, v]) => `<button class="btn small" type="button" data-add="${k}|${esc(id)}">➕ ${v.icon} ${v.label}</button>`).join("")}</div>
    ${list.length ? list.map((x) => x.h).join("") : `<p class="muted small">Chưa có hoạt động nào trong kỳ này. Làm gì thì bấm nút ➕ tương ứng để ghi lại.</p>`}
    ${span === "week" ? `<form id="mtkRes" class="stack" style="border-top:1px solid var(--line);padding-top:10px;margin-top:6px" data-staff="${esc(id)}">
        <label>📊 Kết quả đạt được trong tuần<textarea name="result" rows="2" maxlength="1000" placeholder="VD: phát hết 200 tờ, 5 khách ghé hỏi máy, 2 đơn">${esc(one?.result || "")}</textarea></label>
        <label>Ghi chú<input name="note" maxlength="600" value="${esc(one?.note || "")}" placeholder="khó khăn, đề xuất…"></label>
        <div><button class="btn primary small" type="submit">💾 Lưu kết quả</button></div></form>
      ${one?.good || one?.improve ? `<div class="banner info" style="margin-top:8px"><div><b>Quản lý đánh giá</b>${one.good ? `<div>👍 Điểm tốt: ${esc(one.good)}</div>` : ""}${one.improve ? `<div>🛠 Cần cải thiện: ${esc(one.improve)}</div>` : ""}</div></div>` : ""}
      ${mgr ? `<button class="btn small" type="button" data-eval="${esc(id)}" style="margin-top:8px">⭐ Đánh giá tuần này</button>` : ""}`
    : `<p class="small muted">Chuyển sang <b>Tuần</b> để ghi kết quả${mgr ? " / đánh giá" : ""}.</p>`}</div>`;
}

// ---------- QL: bảng đúng mẫu ----------
function reportCard() {
  const R = buildReport(B, shortName), miss = R.filter((r) => r.missing.length);
  const th = (t, c, a) => `<th ${a} style="background:${c};color:#fff;text-align:center;white-space:nowrap">${esc(t)}</th>`;
  return `<div class="card" style="margin-bottom:14px"><div class="card-h" style="flex-wrap:wrap;gap:6px"><h2 style="flex:1 1 220px">📋 Báo cáo MTK theo cụm dân cư</h2><span class="small muted">Mỗi cụm 1 dòng · bấm tên nhân sự để bổ sung / đánh giá</span></div>
    <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:10px">
      <button class="btn primary" type="button" data-copy="data" ${R.length ? "" : "disabled"}>📋 Copy dữ liệu (dán vào ô A5)</button>
      <button class="btn" type="button" data-copy="all" ${R.length ? "" : "disabled"}>📋 Copy cả bảng (kèm tiêu đề)</button></div>
    ${R.length ? `<div class="tbl-wrap"><table class="nosort" style="font-size:12px"><thead><tr><th colspan="18" style="text-align:center">${esc(TITLE)}</th></tr>
      <tr>${GROUPS.map(([t, sub, c]) => th(t, c, sub.length ? `colspan="${sub.length}"` : 'rowspan="2"')).join("")}</tr>
      <tr>${GROUPS.flatMap(([, sub]) => sub).map((t) => `<th style="white-space:nowrap">${esc(t)}</th>`).join("")}</tr></thead><tbody>
      ${R.map((r) => `<tr><td style="vertical-align:top;min-width:130px"><b>${esc(r.area)}</b></td><td style="vertical-align:top;min-width:130px">${r.staff.map((s) => `<div><a href="#" data-open="${esc(s.id)}">${esc(s.name)}</a></div>`).join("") || '<span class="neg small">chưa giao</span>'}</td>${r.lines[0].slice(2).map((v) => `<td style="vertical-align:top;min-width:90px;white-space:pre-line">${esc(v)}</td>`).join("")}</tr>`).join("")}
      </tbody></table></div>` : `<p class="muted">Chưa có dữ liệu. Giao khu vực cho nhân sự ở bảng bên dưới trước.</p>`}
    ${miss.length ? `<div class="banner warn" style="margin-top:10px"><div><b>⚠️ Còn thiếu thông tin (${miss.length} khu vực)</b>${miss.map((r) => `<div>• ${esc(r.area)}${r.staff.length ? " — " + esc(r.staff.map((s) => shortName(s.name)).join(", ")) : ""}: ${esc(r.missing.join(", "))}</div>`).join("")}
      <button class="btn small" type="button" data-copy="miss" style="margin-top:6px">📋 Copy tin nhắc gửi nhóm</button></div></div>` : ""}</div>`;
}

function areaCard() {
  const none = B.staff.filter((s) => !s.area).length, Z = B.zones;
  const extraOf = (s) => B.extra.find((e) => e.staff_id === s.id)?.area || "";
  const pick2 = (s) => `<select data-extra="${esc(s.id)}" data-old="${esc(extraOf(s))}" style="min-width:180px;width:100%"><option value="">—</option>${Z.map((z) => `<option ${z === extraOf(s) ? "selected" : ""}>${esc(z)}</option>`).join("")}</select>`;
  const pick = (s) => Z.length ? `<select data-area="${esc(s.id)}" data-old="${esc(s.area)}" style="min-width:220px;width:100%"><option value="">— không giao —</option>${[...Z, ...(s.area && !Z.includes(s.area) ? [s.area] : [])].map((z) => `<option ${z === s.area ? "selected" : ""}>${esc(z)}</option>`).join("")}</select>`
    : `<input data-area="${esc(s.id)}" data-old="${esc(s.area)}" value="${esc(s.area)}" maxlength="120" placeholder="Tên cụm dân cư" style="min-width:200px;width:100%">`;
  return `<details class="card" ${none === B.staff.length ? "open" : ""}><summary><b>📍 Cụm dân cư và nhân sự phụ trách</b> <span class="small muted">— ${Z.length} cụm · ${B.staff.length - none}/${B.staff.length} người đã được giao</span></summary>
    <form id="mtkZones" class="stack" style="margin-top:10px"><label>Danh sách cụm dân cư (mỗi dòng 1 cụm, đúng thứ tự trong mẫu báo cáo)<textarea name="zones" rows="${Math.max(4, Z.length + 1)}" maxlength="4000">${esc(Z.join("\n"))}</textarea></label>
      <div><button class="btn small" type="submit">💾 Lưu danh sách cụm</button></div></form>
    <form id="mtkArea" class="stack" style="margin-top:12px"><div class="tbl-wrap"><table class="nosort"><thead><tr><th>Nhân sự</th><th>Cụm dân cư phụ trách</th>${Z.length ? "<th>Kiêm thêm</th>" : ""}</tr></thead><tbody>
    ${B.staff.map((s) => `<tr><td style="white-space:nowrap">${esc(s.name)} <span class="tiny muted">${esc(s.dept || "")}</span></td><td>${pick(s)}</td>${Z.length ? `<td>${pick2(s)}</td>` : ""}</tr>`).join("")}
    </tbody></table></div><div><button class="btn primary" type="submit">💾 Lưu phân công</button></div>
    <p class="tiny muted">Hai người cùng 1 cụm thì gộp chung 1 dòng trong báo cáo.</p></form></details>`;
}

// ---------- khảo sát khu vực (đúng 11 cột của sheet khảo sát) ----------
const rowsOf = (area) => B.surveys.filter((x) => x.area.toLowerCase() === String(area).toLowerCase());
const areasOf = (id) => [...new Set([staffOf(id)?.area, ...B.extra.filter((e) => e.staff_id === id).map((e) => e.area)].filter(Boolean))];
const countLine = (r) => { const c = parseCounts(r.data); return c.v === null && c.d === null ? "chưa có số" : `cột vuông ${c.v ?? "?"} · cột đèn ${c.d ?? "?"} · 🚩 ${c.pt ?? "?"} phướn`; };
const when = (ts) => new Date(ts).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
function surveyRows(area) {
  const mgr = isManager();
  return rowsOf(area).map((r) => `<div class="row" style="border-top:1px solid var(--line);padding:8px 0;gap:8px;flex-wrap:wrap">
    <span class="grow" style="min-width:180px"><b>${esc(r.data[0])}</b> <span class="pill ${r.checked_at ? "ok" : "mute"}">${r.checked_at ? `✅ đã đếm · ${esc(shortName(r.checked_by || ""))} ${when(r.checked_at)}` : "số ước lượng"}</span>
      <div class="small muted">${countLine(r)}</div></span>
    <button class="btn small ${r.checked_at ? "ghost" : "primary"}" type="button" data-cnt="${r.id}">📝 ${r.checked_at ? "Đếm lại" : "Nhập số đếm"}</button>
    <button class="btn small ghost" type="button" data-sv="${r.id}" title="Sửa đủ 11 cột">✏️</button>${mgr ? `<button class="btn small ghost danger" type="button" data-svdel="${r.id}">🗑</button>` : ""}</div>`).join("");
}
const progress = (area) => { const t = zoneTotals(rowsOf(area)); return t.roads ? `<div class="small" style="margin:6px 0">Đã đếm <b>${t.checked}/${t.roads}</b> tuyến · tổng: ${t.v} cột vuông, ${t.d} cột đèn, ${t.p} phướn<progress max="${t.roads}" value="${t.checked}" style="width:100%;display:block"></progress></div>` : ""; };
const svButtons = (area) => `<button class="btn small" type="button" data-svadd="${esc(area)}">➕ Thêm tuyến đường</button>${rowsOf(area).length ? `<button class="btn small" type="button" data-info="${esc(area)}">🏢 Công ty · Trường · Quán</button>` : ""}${rowsOf(area).length && isManager() ? `<button class="btn small ghost" type="button" data-svcopy="${esc(area)}">📋 Copy khảo sát</button>` : ""}`;

function myZone(id) {
  return areasOf(id).map((a) => `<div class="card" style="margin-bottom:14px"><div class="card-h"><h2>🗺️ Khảo sát: ${esc(a)}</h2></div>
    <p class="small muted">Tới tuyến nào bấm <b>📝 Nhập số đếm</b> tuyến đó, lưu xong tự chuyển tuyến kế. Công ty, trường, quán chỉ cần ghi đại diện 1 lần cho cả khu.</p>
    ${progress(a)}${surveyRows(a) || `<p class="muted small">Chưa có tuyến đường nào. Đi khảo sát tuyến nào thì thêm tuyến đó.</p>`}
    <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px">${svButtons(a)}</div></div>`).join("");
}

function countModal(r) {
  openZone = r.area;
  const c = parseCounts(r.data), done = !!r.checked_at;
  const nIn = (name, label, v) => `<label style="flex:1 1 120px">${label}<input name="${name}" type="number" min="0" max="9999" step="1" inputmode="numeric" required value="${done && v !== null ? v : ""}" placeholder="${v !== null ? "ước " + v : ""}"></label>`;
  const tIn = (name, label, i) => `<label>${label}<input name="${name}" maxlength="300" value="${esc(r.data?.[i] || "")}"></label>`;
  let saved = false;
  return modal(`<h3>📝 ${esc(r.data[0])}</h3><p class="small muted">📍 ${esc(r.area)} · đếm đúng số thực tế, không có thì ghi 0</p>
    <form class="stack" id="mtkC"><b class="small">Cột đèn</b><div class="row" style="gap:8px;flex-wrap:wrap">${nIn("v", "Cột vuông (bê tông)", c.v)}${nIn("d", "Cột sắt có bóng đèn", c.d)}</div>
    <b class="small">Phướn treo được</b><div class="row" style="gap:8px;flex-wrap:wrap">${nIn("pd", "Trên cột có đèn", c.pd)}${nIn("pv", "Trên cột vuông", c.pv)}</div>
    ${tIn("job", "Dân cư sống bằng nghề gì", 3)}${tIn("pay", "Ngày có lương", 4)}${tIn("income", "Thu nhập khoảng", 8)}</form>
    <div class="modal-actions"><button class="btn" data-v="cancel">Đóng</button><button class="btn primary" type="button" id="mtkCOk">💾 Lưu &amp; tuyến tiếp ›</button></div>`,
  { onOpen: (b) => { const f = b.querySelector("#mtkC"); f.onsubmit = (ev) => ev.preventDefault(); b.querySelector("#mtkCOk").onclick = async (ev) => {
    if (!f.reportValidity()) return;
    ev.target.disabled = true;
    const v = Object.fromEntries(new FormData(f));
    try {
      const res = await rpc("mtk_field_save", { p_id: r.id, p_data: countData(r.data, { v: Number(v.v), d: Number(v.d), pd: Number(v.pd), pv: Number(v.pv), job: v.job, pay: v.pay, income: v.income }) });
      toast("✅ " + res.message); saved = true; b.querySelector("[data-v=cancel]").click();
    } catch (x) { err(x); ev.target.disabled = false; }
  }; } }).then(async () => {
    if (!saved) return;
    await mtk(host);
    const list = rowsOf(r.area), at = list.findIndex((x) => x.id === r.id);
    const next = [...list.slice(at + 1), ...list.slice(0, at)].find((x) => !x.checked_at);
    if (next) return countModal(next);
    toast("🎉 Đã đếm hết các tuyến của khu này. Nhớ cập nhật mục 🏢 Công ty · Trường · Quán.", 6000);
  });
}

const INFO_LABEL = ["Công ty đại diện trong khu (tên + địa chỉ, mỗi dòng 1 công ty)", "Số nhân viên (cùng thứ tự công ty)", "Ngày nhận lương (cùng thứ tự công ty)", "Trường học (ghi đầy đủ tên + địa chỉ)", "Quán trà sữa, ăn vặt đại diện (tên, địa chỉ, nhận diện)"];
function infoModal(area) {
  openZone = area;
  const rows = rowsOf(area);
  return form("🏢 Công ty · Trường · Quán", `📍 ${esc(area)} · chỉ cần đại diện có trong khu`,
    INFO.map((i, k) => `<label>${INFO_LABEL[k]}<textarea name="i${k}" rows="${k === 1 || k === 2 ? 3 : 5}" maxlength="800">${esc(zoneInfo(rows, i))}</textarea></label>`).join(""),
    "💾 Lưu", (v) => rpc("mtk_zone_info_save", { p_area: area, p_info: INFO.map((_, k) => v["i" + k] || "") }));
}

const whoOf = (a) => B.staff.filter((s) => areasOf(s.id).some((x) => x.toLowerCase() === a.toLowerCase()));
const allAreas = () => [...B.zones, ...[...new Set([...B.staff.map((s) => s.area), ...B.surveys.map((x) => x.area)])].filter((a) => a && !B.zones.some((z) => z.toLowerCase() === a.toLowerCase()))];

function surveyCard() {
  const areas = allAreas();
  if (!areas.length) return "";
  const all = zoneTotals(B.surveys);
  return `<div class="card" style="margin-bottom:14px" id="mtkSurvey"><div class="card-h" style="flex-wrap:wrap;gap:6px"><h2 style="flex:1 1 220px">🗺️ Khảo sát theo cụm dân cư</h2><button class="btn primary small" type="button" data-xlsx ${all.roads ? "" : "disabled"}>📥 Tải file Excel</button></div>
    <p class="small muted">Nhân viên nhập trên điện thoại, file Excel lấy số mới nhất. Đã đếm <b>${all.checked}/${all.roads}</b> tuyến; tuyến chưa đếm tô vàng trong file.</p>
    ${areas.map((a) => { const t = zoneTotals(rowsOf(a)), who = whoOf(a).map((s) => shortName(s.name)).join(", ");
      return `<details data-zone="${esc(a)}" style="border-top:1px solid var(--line);padding:8px 0" ${openZone === a ? "open" : ""}><summary><b>${esc(a)}</b> <span class="small muted">· ${who ? esc(who) : "chưa giao"}</span> <span class="pill ${t.roads && t.checked === t.roads ? "ok" : "mute"}">đếm ${t.checked}/${t.roads} tuyến</span></summary>
        ${progress(a)}${surveyRows(a)}<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px">${svButtons(a)}</div></details>`; }).join("")}</div>`;
}

function editSurvey(r) {
  openZone = r.area;
  return form("🗺️ Khảo sát tuyến đường", `📍 ${esc(r.area)} · biết tới đâu ghi tới đó, bổ sung sau được`,
    SURVEY.map((l, i) => `<label>${i + 1}. ${esc(l)}${i ? "" : " *"}<textarea name="c${i}" rows="${i === 10 ? 3 : 1}" maxlength="800" ${i ? "" : "required"}>${esc(r.data?.[i] || "")}</textarea></label>`).join(""),
    "💾 Lưu khảo sát", (v) => rpc("mtk_survey_save", { p_id: r.id || null, p_area: r.area, p_data: SURVEY.map((_, i) => v["c" + i] || "") }));
}

async function writeClip(html, text) {
  try { await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) })]); return true; }
  catch { return copyText(text); }
}

async function click(e) {
  const t = e.target.closest("button, a[data-open]"); if (!t) return;
  const ds = t.dataset;
  if (t.type === "submit") { e.preventDefault(); return submit(t.closest("form"), t); }
  if (t.tagName === "A") e.preventDefault();
  try {
    if (ds.nav !== undefined) {
      const k = Number(ds.nav);
      if (!k) { week = weekStart(vnToday()); month = monthStart(vnToday()); }
      else if (span === "week") week = addDays(week, 7 * k);
      else month = monthStart(addDays(month, k > 0 ? 32 : -1));
      return mtk(host);
    }
    if (ds.span) { span = ds.span; return mtk(host); }
    if (ds.open) { sel = ds.open; await mtk(host); return $("#mtkMine", host)?.scrollIntoView({ behavior: "smooth", block: "start" }); }
    if (ds.close !== undefined) { sel = ""; return mtk(host); }
    if (ds.add) { const [k, id] = ds.add.split("|"); return editLog({ kind: k, staff_id: id }); }
    if (ds.edit) return editLog(B.logs.find((l) => l.id == ds.edit));
    if (ds.del) {
      const l = B.logs.find((x) => x.id == ds.del);
      if (!(await confirmBox("Xoá hoạt động?", `${esc(KINDS[l.kind].label)} · ${esc(l.place)} · ${dm(l.d)}`, "Xoá", true))) return;
      toast((await rpc("mtk_log_delete", { p_id: l.id })).message); return mtk(host);
    }
    if (ds.fl) { const [tid, sid] = ds.fl.split("|"); return editFlyer(B.flyers.find((f) => f.task_id == tid && f.staff_id === sid)); }
    if (ds.eval) return evaluate(ds.eval);
    if (ds.cnt) return countModal(B.surveys.find((x) => x.id == ds.cnt));
    if (ds.info) return infoModal(ds.info);
    if (ds.xlsx !== undefined) {
      t.disabled = true; toast("⏳ Đang tạo file Excel…");
      try {
        const { downloadSurvey } = await import("../lib-mtk-xlsx.js");
        await downloadSurvey(allAreas().filter((a) => rowsOf(a).length).map((a) => ({ area: a, who: whoOf(a).map((s) => s.name).join(", "), rows: rowsOf(a) })), vnToday());
        toast("✅ Đã tải file Excel");
      } finally { t.disabled = false; }
      return;
    }
    if (ds.svadd) return editSurvey({ area: ds.svadd });
    if (ds.sv) return editSurvey(B.surveys.find((x) => x.id == ds.sv));
    if (ds.svdel) {
      const r = B.surveys.find((x) => x.id == ds.svdel);
      if (!(await confirmBox("Xoá tuyến khảo sát?", `${esc(r.area)} · ${esc(r.data[0])}`, "Xoá", true))) return;
      openZone = r.area; toast((await rpc("mtk_survey_delete", { p_id: r.id })).message); return mtk(host);
    }
    if (ds.svcopy) { const c = surveyCopy(rowsOf(ds.svcopy)); return toast((await writeClip(c.html, c.text)) ? "Đã copy — mở sheet khảo sát của cụm, bấm ô cột B ngay dưới dòng ví dụ rồi Ctrl+V" : "Không copy được", 5000); }
    if (ds.copy) return doCopy(ds.copy);
  } catch (x) { err(x); }
}

async function submit(f, btn) {
  if (!f.reportValidity()) return;
  btn.disabled = true;
  try {
    if (f.id === "mtkRes") {
      const v = Object.fromEntries(new FormData(f));
      toast("✅ " + (await rpc("mtk_result_save", { p_staff: f.dataset.staff, p_week: week, p_result: v.result, p_note: v.note })).message);
    } else if (f.id === "mtkZones") {
      toast("✅ " + (await rpc("mtk_zones_save", { p_names: f.zones.value.split("\n").map((x) => x.trim()).filter(Boolean) })).message);
    } else {
      const items = [...f.querySelectorAll("[data-area]")].filter((i) => i.value.trim() !== i.dataset.old).map((i) => ({ staff_id: i.dataset.area, area: i.value.trim() }));
      const extra = [...f.querySelectorAll("[data-extra]")].filter((i) => i.value !== i.dataset.old).map((i) => ({ staff_id: i.dataset.extra, area: i.value }));
      if (!items.length && !extra.length) { btn.disabled = false; return toast("Chưa thay đổi gì"); }
      if (items.length) toast("✅ " + (await rpc("mtk_area_save", { p_items: items })).message);
      if (extra.length) toast("✅ " + (await rpc("mtk_extra_save", { p_items: extra })).message);
    }
    mtk(host);
  } catch (x) { err(x); btn.disabled = false; }
}

// Hộp thoại nhập: giữ lại giá trị khi máy chủ báo lỗi để NV không phải gõ lại
async function form(title, sub, fields, okLabel, save) {
  await modal(`<h3>${title}</h3>${sub ? `<p class="small muted">${sub}</p>` : ""}<form class="stack" id="mtkF">${fields}</form>
    <div class="modal-actions"><button class="btn" data-v="cancel">Huỷ</button><button class="btn primary" type="button" id="mtkOk">${okLabel}</button></div>`,
  { onOpen: (b) => { b.querySelector("#mtkF").onsubmit = (ev) => ev.preventDefault(); b.querySelector("#mtkOk").onclick = async (ev) => {
    const f = b.querySelector("#mtkF"); if (!f.reportValidity()) return;
    ev.target.disabled = true;
    try { const r = await save(Object.fromEntries(new FormData(f))); toast("✅ " + r.message); b.querySelector("[data-v=cancel]").click(); mtk(host); }
    catch (x) { err(x); ev.target.disabled = false; }
  }; } });
}

function editLog(l) {
  const k = KINDS[l.kind], s = staffOf(l.staff_id), today = vnToday(), [from, to] = range(), def = l.d || (today >= from && today <= to ? today : from);
  return form(`${k.icon} ${k.label}`, `${esc(s?.name || "")}${s?.area ? " · 📍 " + esc(s.area) : ""}`,
    `<label>Ngày<input name="d" type="date" value="${def}" required></label>
     <label>${k.place}<input name="place" value="${esc(l.place || "")}" maxlength="300" required></label>
     <label>${k.time}<input name="time" value="${esc(l.time_text || "")}" maxlength="60" placeholder="VD: 17:00–19:00" required></label>
     ${k.qty ? `<label>${k.qty}<input name="qty" type="number" min="1" step="1" inputmode="numeric" value="${esc(l.qty ?? "")}" required></label>` : ""}
     ${k.info ? `<label>${k.info}<textarea name="info" rows="2" maxlength="600" required>${esc(l.info ?? (l.kind === "loa" ? s?.name || "" : ""))}</textarea></label>` : ""}`,
    "💾 Lưu", (v) => rpc("mtk_log_save", { p_id: l.id || null, p_staff: l.staff_id, p_kind: l.kind, p_d: v.d, p_place: v.place, p_time: v.time, p_qty: v.qty ? Number(v.qty) : null, p_info: v.info || "" }));
}

function editFlyer(f) {
  return form("📄 Bổ sung thông tin phát tờ rơi", `${esc(f.route)} · ${dow(f.d)} ${dm(f.d)}`,
    `<label>Khung giờ phát<input name="time" value="${esc(f.time_text)}" maxlength="60" placeholder="VD: 17:00–19:00" required></label>
     <label>Số tờ thực phát<input name="qty" type="number" min="0" step="1" inputmode="numeric" value="${f.done_qty ?? f.plan_qty}" required></label>
     <label>Kết quả đạt được<textarea name="result" rows="2" maxlength="600">${esc(f.result)}</textarea></label>`,
    "💾 Lưu", (v) => rpc("flyer_detail_save", { p_task: f.task_id, p_staff: f.staff_id, p_time: v.time, p_qty: Number(v.qty), p_result: v.result }));
}

function evaluate(id) {
  const w = B.weeks.find((x) => x.staff_id === id && x.week === week), s = staffOf(id);
  return form("⭐ Đánh giá truyền thông tuần", `${esc(s?.name || id)} · tuần ${dm(week)}${w?.result ? " · NV ghi: " + esc(w.result) : " · NV chưa ghi kết quả"}`,
    `<label>👍 Điểm tốt<textarea name="good" rows="2" maxlength="1000">${esc(w?.good || "")}</textarea></label>
     <label>🛠 Cần cải thiện<textarea name="improve" rows="2" maxlength="1000">${esc(w?.improve || "")}</textarea></label>`,
    "💾 Lưu đánh giá", (v) => rpc("mtk_eval_save", { p_staff: id, p_week: week, p_good: v.good, p_improve: v.improve }));
}

async function doCopy(kind) {
  const R = buildReport(B, shortName), [from, to] = range();
  if (kind === "miss") {
    const L = [`📣 Truyền thông ${dm(from)} – ${dm(to)} còn thiếu thông tin:`, ...R.map((r) => ({ r, m: r.missing.filter((x) => !x.includes("(QL)")) })).filter((x) => x.m.length)
      .map((x) => `• ${x.r.staff.map((s) => shortName(s.name)).join(", ")} (${x.r.area}): ${x.m.join(", ")}`), "Vào tool: CV → 📣 Truyền thông để bổ sung."];
    return toast((await copyText(L.join("\n"))) ? "Đã copy tin nhắc" : "Không copy được");
  }
  const all = kind === "all", ok = await writeClip(toHtml(R, all), (all ? headTsv() + "\n" : "") + toTsv(R));
  toast(ok ? (all ? "Đã copy cả bảng — mở trang tính trống, bấm ô A1 rồi Ctrl+V" : "Đã copy — mở sheet HĐ truyền thông theo cụm dân cư, bấm ô A5 rồi Ctrl+V") : "Không copy được", 5000);
}
