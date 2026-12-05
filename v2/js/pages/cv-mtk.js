// D77 📣 Truyền thông: mỗi NV 1 khu vực; ghi phát tờ rơi / chạy loa / MXH / treo phướn; NV ghi kết quả, QL đánh giá;
// QL copy bảng đúng mẫu "Kế hoạch hành động MTK theo từng cụm dân cư".
import { $, esc, toast, modal, confirmBox, vnToday, addDays, weekStart, monthStart, dm, dow, shortName, copyText } from "../ui.js";
import { S, rpc, isManager, errMsg } from "../store.js";
import { buildReport, toHtml, toTsv, headTsv, GROUPS, TITLE } from "../lib-mtk.js";

let B = null, host = null, week = "", month = "", span = "week", sel = "";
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
  try { B = await rpc("mtk_board", { p_from: from, p_to: to }); } catch (e) { body.innerHTML = `<div class="banner bad"><div>${esc(errMsg(e))}</div></div>`; return; }
  if (!host.isConnected) return;
  const mgr = isManager(), me = S.me.staff_id;
  if (!mgr) sel = me; else if (!staffOf(sel)) sel = "";
  const nav = `<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:12px">
    <button class="btn small" data-nav="-1" type="button">‹</button><b>${span === "week" ? `Tuần ${dm(from)} – ${dm(to)}` : `Tháng ${from.slice(5, 7)}/${from.slice(0, 4)}`}</b>
    <button class="btn small" data-nav="1" type="button">›</button><button class="btn small ghost" data-nav="0" type="button">Hiện tại</button>
    <span class="chips"><button type="button" class="chip ${span === "week" ? "on" : ""}" data-span="week">Tuần</button><button type="button" class="chip ${span === "month" ? "on" : ""}" data-span="month">Tháng</button></span></div>`;
  body.innerHTML = nav + (mgr ? reportCard() + (sel ? mineCard(sel) : "") + areaCard() : me ? mineCard(me) : `<div class="empty">Tài khoản chưa gắn mã nhân viên.</div>`);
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
      <span class="small" style="flex:1 1 100%;order:3">📍 Khu vực phụ trách: <b>${esc(s.area || "chưa được giao")}</b></span>${mgr ? `<button class="btn small ghost" type="button" data-close>✕ Đóng</button>` : ""}</div>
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
  return `<div class="card" style="margin-bottom:14px"><div class="card-h" style="flex-wrap:wrap;gap:6px"><h2 style="flex:1 1 220px">📋 Báo cáo MTK theo cụm dân cư</h2><span class="small muted">Bấm tên khu vực để bổ sung / đánh giá</span></div>
    <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:10px">
      <button class="btn primary" type="button" data-copy="data" ${R.length ? "" : "disabled"}>📋 Copy dữ liệu (dán vào mẫu)</button>
      <button class="btn" type="button" data-copy="all" ${R.length ? "" : "disabled"}>📋 Copy cả bảng (kèm tiêu đề)</button></div>
    ${R.length ? `<div class="tbl-wrap"><table class="nosort" style="font-size:12px"><thead><tr><th colspan="18" style="text-align:center">${esc(TITLE)}</th></tr>
      <tr>${GROUPS.map(([t, sub, c]) => th(t, c, sub.length ? `colspan="${sub.length}"` : 'rowspan="2"')).join("")}</tr>
      <tr>${GROUPS.flatMap(([, sub]) => sub).map((t) => `<th style="white-space:nowrap">${esc(t)}</th>`).join("")}</tr></thead><tbody>
      ${R.map((r) => r.lines.map((l, i) => `<tr>${i ? "" : `<td rowspan="${r.lines.length}" style="vertical-align:top;min-width:120px">${r.staff.map((s) => `<div><a href="#" data-open="${esc(s.id)}"><b>${esc(r.staff.length > 1 ? r.area + " · " + shortName(s.name) : r.area)}</b></a></div>`).join("")}</td><td rowspan="${r.lines.length}" style="vertical-align:top;min-width:120px">${esc(l[1])}</td>`}${l.slice(2).map((v) => `<td style="vertical-align:top;min-width:90px">${esc(v)}</td>`).join("")}</tr>`).join("")).join("")}
      </tbody></table></div>` : `<p class="muted">Chưa có dữ liệu. Giao khu vực cho nhân sự ở bảng bên dưới trước.</p>`}
    ${miss.length ? `<div class="banner warn" style="margin-top:10px"><div><b>⚠️ Còn thiếu thông tin (${miss.length} khu vực)</b>${miss.map((r) => `<div>• ${esc(r.area)} — ${esc(r.staff.map((s) => shortName(s.name)).join(", "))}: ${esc(r.missing.join(", "))}</div>`).join("")}
      <button class="btn small" type="button" data-copy="miss" style="margin-top:6px">📋 Copy tin nhắc gửi nhóm</button></div></div>` : ""}</div>`;
}

function areaCard() {
  const none = B.staff.filter((s) => !s.area).length;
  return `<details class="card" ${none === B.staff.length ? "open" : ""}><summary><b>📍 Giao khu vực phụ trách</b> <span class="small muted">— ${B.staff.length - none}/${B.staff.length} người đã có khu vực</span></summary>
    <form id="mtkArea" class="stack" style="margin-top:10px"><div class="tbl-wrap"><table class="nosort"><thead><tr><th>Nhân sự</th><th>Khu vực / cụm dân cư phụ trách</th></tr></thead><tbody>
    ${B.staff.map((s) => `<tr><td style="white-space:nowrap">${esc(s.name)} <span class="tiny muted">${esc(s.dept || "")}</span></td><td><input data-area="${esc(s.id)}" data-old="${esc(s.area)}" value="${esc(s.area)}" maxlength="120" placeholder="VD: Tổ 12–18 Khuê Trung" style="min-width:200px;width:100%"></td></tr>`).join("")}
    </tbody></table></div><div><button class="btn primary" type="submit">💾 Lưu khu vực</button></div>
    <p class="tiny muted">Hai người ghi giống tên khu vực thì gộp chung 1 dòng trong báo cáo. Để trống = không giao.</p></form></details>`;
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
    } else {
      const items = [...f.querySelectorAll("[data-area]")].filter((i) => i.value.trim() !== i.dataset.old).map((i) => ({ staff_id: i.dataset.area, area: i.value.trim() }));
      if (!items.length) { btn.disabled = false; return toast("Chưa thay đổi gì"); }
      toast("✅ " + (await rpc("mtk_area_save", { p_items: items })).message);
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
  const all = kind === "all", html = toHtml(R, all), text = (all ? headTsv() + "\n" : "") + toTsv(R);
  let ok = false;
  try { await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) })]); ok = true; }
  catch { ok = await copyText(text); }
  toast(ok ? (all ? "Đã copy cả bảng — mở Excel / Google Sheet, bấm ô A1 rồi Ctrl+V" : "Đã copy dữ liệu — bấm ô đầu tiên dưới cột KHU VỰC trong mẫu rồi Ctrl+V") : "Không copy được", 5000);
}
