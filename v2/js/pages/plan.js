// D81 🎯 Kế hoạch triển khai (chỉ quản lý): gộp các file triển khai thành 1 bảng việc có hạn, thông tin quan trọng, báo cáo copy gửi cấp trên.
// D99 (08/12): gộp với "CV Quản Lý" (v3/qlcv.js dùng chung bảng mplan_item) → 1 tab 🗂️ CV Quản lý: ô ⚡ thêm nhanh ở Cần làm, 📌 Ghi chú = Thông tin, 📎 Tài liệu = link / file Drive của QL.
// Nhắc việc (thông báo đẩy + Telegram) chạy ở máy chủ: supabase/functions/_shared/mplan.ts
import { $, esc, toast, modal, confirmBox, copyText, vnToday, vnHM, addDays, weekStart, dm, dmy, dow } from "../ui.js";
import { sb, S, isManager, errMsg } from "../store.js";
import { GROUPS, FACTORS, STORES, STATUS, grpName, storeText, occurrences, buckets, leftText, repeatText, vtbMap, vtbCells, reportText, reportTable, toTsv } from "../lib-plan.js";
import { gcalUrl } from "../lib-planin.js";
import { parseDeadline } from "../quick.js";
import { mount, preload, calEmails } from "./plan-in.js";

let root, P = { items: [], done: [], vtb: [] }, tab = "todo", store = "", period = "week", L = null, prefill = null;
const TABS = [["todo", "⚡ Cần làm"], ["all", "🗂️ Theo nhóm"], ["cal", "📅 Lịch"], ["info", "📌 Ghi chú"], ["docs", "📎 Tài liệu"], ["in", "📥 Nhập từ file"], ["report", "📤 Báo cáo sếp"], ["gcal", "🔔 Calendar"]];
const QSRC = "CV Quản Lý";
const defDue = () => { const n = new Date(Date.now() + 7 * 36e5), d = n.toISOString().slice(0, 10), h = n.getUTCHours(); return h < 16 ? `${d}T17:00` : `${addDays(d, 1)}T08:00`; };
const isUrl = (s) => /^https?:\/\/\S+$/i.test(String(s || "").trim());
const links = (s) => esc(s).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">🔗 ${u.replace(/^https?:\/\/(www\.)?/, "").slice(0, 46)}…</a>`);
const mine = () => P.items.filter((x) => !store || !x.store || x.store === store);
const tasks = () => mine().filter((x) => x.kind === "task");

export async function fetchPlan() {
  const [i, d, v] = await Promise.all([
    sb.from("mplan_item").select("*").order("sort").order("id").limit(1000),
    sb.from("mplan_done").select("*").gte("d", addDays(vnToday(), -62)).limit(5000),
    sb.from("mplan_vtb").select("*"),
  ]);
  const bad = i.error || d.error || v.error; if (bad) throw bad;
  return { items: i.data || [], done: d.data || [], vtb: v.data || [] };
}

// Khối nhắc ở 🏠 Điều hành
export async function banner(el, go) {
  if (!el || !isManager()) return;
  const D = await fetchPlan(), b = buckets(D.items, D.done, vnToday());
  if (!el.isConnected || !D.items.length) return;
  const urgent = [...b.over, ...b.today, ...b.soon].filter((o) => o.it.prio === 1).slice(0, 3);
  el.innerHTML = `<div class="banner ${b.over.length ? "bad" : b.today.length ? "warn" : "ok"}" style="margin-bottom:10px;cursor:pointer" role="button" tabindex="0"><div style="width:100%">
    <b>🎯 Kế hoạch: ${b.over.length} quá hạn · ${b.today.length} việc còn lại hôm nay</b>
    ${urgent.map((o) => `<div class="small">• ${esc(o.it.title)} — <b>${esc(leftText(o.at))}</b></div>`).join("")}<div class="small">Mở kế hoạch ›</div></div></div>`;
  const open = () => go("plan"); el.firstElementChild.onclick = open;
  el.firstElementChild.onkeydown = (e) => { if (e.key === "Enter") open(); };
}

export async function render(view) {
  root = view;
  if (!isManager()) { view.innerHTML = `<div class="empty">Trang này chỉ dành cho quản lý.</div>`; return; }
  view.innerHTML = `<div class="page-h"><div><h1>🗂️ CV Quản lý</h1><p>Mọi việc, hạn, ghi chú, tài liệu và báo cáo của quản lý ở 1 chỗ (kế hoạch triển khai) · chỉ quản lý xem và nhận nhắc việc</p></div>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn" type="button" data-tab="in">📥 Nhập từ file</button><button class="btn primary" type="button" data-new>＋ Thêm chi tiết</button></div></div><div id="plBody"><div class="empty">Đang tải…</div></div>`;
  view.onclick = onClick;
  await preload();
  await load();
  const t = setInterval(() => { if ($("#plBody") && !document.hidden && $("#modal").hidden && !["report", "in", "gcal"].includes(tab)) load(); }, 120000);
  return () => { clearInterval(t); view.onclick = null; };
}
async function load() {
  try { P = await fetchPlan(); draw(); }
  catch (e) { if ($("#plBody")) $("#plBody").innerHTML = `<div class="banner bad"><div>${esc(errMsg(e))}</div></div>`; }
}

function row(o, showDate = true) {
  const it = o.it, late = !o.done && o.at < Date.now();
  return `<div class="card" style="padding:10px 12px;box-shadow:none;${it.prio === 1 && !o.done ? "border-left:4px solid var(--bad)" : ""}">
    <div style="display:flex;gap:10px;align-items:flex-start">
      <button class="btn small ${o.done ? "" : "ghost"}" type="button" data-tick="${it.id}|${o.d}" aria-label="${o.done ? "Mở lại" : "Đánh dấu đã xong"}" style="min-width:44px;min-height:40px">${o.done ? "✅" : "⬜"}</button>
      <div style="flex:1;min-width:0"><b style="${o.done ? "text-decoration:line-through;opacity:.65" : ""}">${esc(it.title)}</b>
        <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:4px">
          <span class="pill ${o.done ? "ok" : late ? "bad" : o.at - Date.now() < 864e5 ? "warn" : "info"}">⏰ ${showDate ? `${dow(o.d)} ${dm(o.d)} ` : ""}${esc(it.due_hm)}${o.done ? "" : ` · ${esc(leftText(o.at))}`}</span>
          ${it.repeat !== "once" ? `<span class="pill mute">🔁 ${it.repeat === "daily" ? "hằng ngày" : "hằng tuần"}</span>` : it.status === "doing" || it.status === "blocked" ? `<span class="pill ${it.status === "blocked" ? "bad" : "info"}">${STATUS[it.status]}</span>` : ""}
          <span class="pill mute">${esc(grpName(it.grp))}</span>${it.store ? `<span class="pill mute">${esc(it.store)}</span>` : ""}${it.pic ? `<span class="pill info">👤 ${esc(it.pic)}</span>` : ""}
        </div>
        ${o.note ? `<div class="small" style="margin-top:4px">📝 ${links(o.note)}</div>` : ""}
        ${it.detail ? `<details class="small muted" style="margin-top:4px"><summary>Cách làm</summary><div style="white-space:pre-line">${links(it.detail)}</div></details>` : ""}
        <div class="row" style="gap:6px;margin-top:6px;flex-wrap:wrap">
          <button class="btn small ghost" type="button" data-note="${it.id}|${o.d}">📝 Cập nhật</button>
          ${isUrl(it.link) ? `<a class="btn small ghost" href="${esc(it.link)}" target="_blank" rel="noopener">🔗 Mở link</a>` : ""}
          ${o.done || !gcalUrl(it, vnToday()) ? "" : `<a class="btn small ghost" href="${esc(gcalUrl(it, vnToday(), calEmails()))}" target="_blank" rel="noopener">📅 Calendar</a>`}
          <button class="btn small ghost" type="button" data-edit="${it.id}" aria-label="Sửa">✏️</button><button class="btn small ghost danger" type="button" data-del="${it.id}" aria-label="Xoá">🗑️</button>
        </div></div></div></div>`;
}
const section = (title, list, empty, showDate = true) => `<div style="margin-bottom:16px"><h3 style="margin:0 0 8px">${title} <span class="muted small">(${list.length})</span></h3>
  ${list.length ? `<div class="stack" style="gap:8px">${list.map((o) => row(o, showDate)).join("")}</div>` : `<p class="small muted">${empty}</p>`}</div>`;

function quickHtml() {
  const v = prefill || {};
  return `<form class="card" id="plQ" style="margin-bottom:12px;padding:10px 12px;box-shadow:none"><div class="fields" style="align-items:end">
    <label style="grid-column:1/-1">⚡ Thêm nhanh việc cần làm<input id="plQt" maxlength="200" required placeholder="VD: Gọi nhà cung cấp phướn 17h mai" value="${esc(v.title || "")}"></label>
    <label>Hạn<input id="plQd" type="datetime-local" required value="${esc(v.due || defDue())}"></label><label>Link (nếu có)<input id="plQl" maxlength="500" placeholder="https://…" value="${esc(v.link || "")}"></label></div>
    <div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap;align-items:center"><button class="btn primary" type="submit">＋ Tạo việc (có nhắc)</button><span class="tiny muted" id="plQh">Gõ “17h mai”, “thứ 6”, “10/12”… tool tự điền hạn. Cần lặp lại / người phụ trách → ＋ Thêm chi tiết.</span></div></form>`;
}
function todoHtml() {
  const b = buckets(tasks(), P.done, vnToday());
  return quickHtml() + section("⛔ Quá hạn", b.over, "Không có việc quá hạn 🎉") + section("🔥 Hôm nay", b.today, "Không còn việc nào trong hôm nay.", false)
    + section("📆 3 ngày tới", b.soon, "Chưa có việc.") + (b.doneToday.length ? `<details><summary class="small">✅ Đã xong hôm nay (${b.doneToday.length})</summary><div class="stack" style="gap:8px;margin-top:8px">${b.doneToday.map((o) => row(o, false)).join("")}</div></details>` : "");
}
function allHtml() {
  const t = vnToday(), list = tasks();
  if (!list.length) return `<div class="empty">Chưa có việc nào. Bấm ＋ Thêm.</div>`;
  const groups = [...GROUPS, ...[...new Set(list.map((x) => x.grp))].filter((g) => !GROUPS.some((x) => x[0] === g)).map((g) => [g, g])];
  return groups.map(([g, name]) => {
    const l = list.filter((x) => x.grp === g); if (!l.length) return "";
    const once = l.filter((x) => x.repeat === "once"), ok = once.filter((x) => x.status === "done").length;
    const os = l.map((it) => it.repeat === "once" ? occurrences([it], P.done, it.due_date, it.due_date)[0] : occurrences([it], P.done, t, addDays(t, 14)).find((o) => !o.done)).filter(Boolean).sort((a, b) => a.done - b.done || a.at - b.at);
    return `<details class="card" style="margin-bottom:10px" ${os.some((o) => !o.done && o.at - Date.now() < 2 * 864e5) ? "open" : ""}><summary><b>${esc(name)}</b> <span class="small muted">— ${once.length ? `${ok}/${once.length} việc xong` : ""}${l.length > once.length ? ` · ${l.length - once.length} việc định kỳ` : ""}</span></summary>
      <div class="stack" style="gap:8px;margin-top:8px">${os.map((o) => row(o)).join("")}</div></details>`;
  }).join("");
}
function calHtml() {
  const t = vnToday(), from = weekStart(t), to = addDays(from, 34), list = tasks(), daily = list.filter((x) => x.repeat === "daily");
  const os = occurrences(list.filter((x) => x.repeat !== "daily"), P.done, from, to);
  let html = "";
  for (let w = from; w <= to; w = addDays(w, 7)) {
    const end = addDays(w, 6), days = [];
    for (let d = w; d <= end; d = addDays(d, 1)) { const l = os.filter((o) => o.d === d); if (l.length) days.push(`<tr ${d === t ? 'style="background:var(--brand-soft)"' : ""}><td style="white-space:nowrap;vertical-align:top"><b>${dow(d)} ${dm(d)}</b></td><td>${l.map((o) => `<div class="small" style="margin-bottom:4px">${o.done ? "✅" : o.at < Date.now() ? "⛔" : o.it.prio === 1 ? "🔴" : "•"} <button type="button" class="linkish" data-note="${o.it.id}|${o.d}" style="text-align:left">${esc(o.it.due_hm)} ${esc(o.it.title)}</button></div>`).join("")}</td></tr>`); }
    const dl = daily.filter((x) => (!x.start_date || x.start_date <= end) && (!x.due_date || x.due_date >= w));
    if (!days.length && !dl.length) continue;
    html += `<div class="card" style="margin-bottom:10px"><div class="card-h"><h3>Tuần ${dm(w)} – ${dm(end)}</h3></div>
      ${dl.length ? `<p class="small muted" style="margin:0 0 6px">🔁 Hằng ngày: ${dl.map((x) => esc(x.title) + (x.start_date > w || (x.due_date && x.due_date < end) ? ` (${x.start_date ? dm(x.start_date) : ""}${x.due_date ? "→" + dm(x.due_date) : ""})` : "")).join(" · ")}</p>` : ""}
      ${days.length ? `<div class="tbl-wrap"><table class="nosort"><tbody>${days.join("")}</tbody></table></div>` : ""}</div>`;
  }
  return html || `<div class="empty">Chưa có lịch.</div>`;
}
function infoHtml() {
  const l = mine().filter((x) => x.kind === "info");
  if (!l.length) return `<div class="empty">Chưa có thông tin nào. Bấm ＋ Thêm → loại “Thông tin cần nhớ”.</div>`;
  return l.map((x) => `<details class="card" style="margin-bottom:10px" ${x.prio === 1 ? "open" : ""}><summary><b>${x.prio === 1 ? "📌 " : ""}${esc(x.title)}</b> <span class="small muted">${esc(grpName(x.grp))}</span></summary>
    <div style="white-space:pre-line;margin-top:8px;overflow-wrap:anywhere">${links(x.detail)}</div>
    <div class="row" style="gap:6px;margin-top:8px">${isUrl(x.link) ? `<a class="btn small" href="${esc(x.link)}" target="_blank" rel="noopener">🔗 Mở link</a>` : ""}<button class="btn small ghost" type="button" data-cpinfo="${x.id}">📋 Copy</button><button class="btn small ghost" type="button" data-edit="${x.id}">✏️</button><button class="btn small ghost danger" type="button" data-del="${x.id}">🗑️</button></div></details>`).join("");
}
function docsHtml() {
  if (!L) return `<div class="empty">Đang tải…</div>`;
  const groups = new Map(); for (const x of L.links || []) { const g = x.grp || "Khác"; groups.set(g, [...(groups.get(g) || []), x]); }
  const r = (t, u, n) => `<div class="row" style="gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line)"><div style="flex:1;min-width:0"><a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>${n ? `<div class="tiny muted">${esc(n)}</div>` : ""}</div><button class="btn small ghost" type="button" data-mk="${esc(t)}|${esc(u)}">＋ Việc</button></div>`;
  return `<p class="small muted">Link và file của QL (thư mục Drive “Tool Báo Cáo / Công việc”). Bấm <b>＋ Việc</b> để biến thành việc có hạn.</p>
    ${[...groups].map(([g, a]) => `<div class="card" style="margin-bottom:10px"><div class="card-h"><h3>${esc(g)}</h3></div>${a.map((x) => r(x.title, x.url, x.note)).join("")}</div>`).join("") || (L.links ? `<div class="empty">Chưa có link nào.</div>` : `<p class="small muted">Không đọc được link.</p>`)}
    <div class="card"><div class="card-h"><h3>📎 File gần đây</h3></div>${(L.files || []).slice(0, 30).map((f) => r(f.name, f.url, f.note)).join("") || `<div class="empty">Chưa có file.</div>`}</div>
    <button class="btn block" type="button" data-page="qlwork" style="margin-top:10px">Thêm / sửa link, úp file ›</button>`;
}
async function loadDocs() {
  const [l, f] = await Promise.all([sb.from("ql_links").select("*").order("grp").order("sort").order("id").limit(500), sb.from("ql_files").select("*").order("created_at", { ascending: false }).limit(100)]);
  L = { links: l.error ? null : l.data || [], files: f.error ? null : f.data || [] };
  if (tab === "docs") draw();
}
function range() {
  const t = vnToday();
  if (period === "day") return [t, t];
  if (period === "month") return [t.slice(0, 8) + "01", addDays(addDays(t.slice(0, 8) + "01", 32).slice(0, 8) + "01", -1)];
  return [weekStart(t), addDays(weekStart(t), 6)];
}
const reportArgs = () => { const [from, to] = range(), today = vnToday(); return { items: tasks(), done: P.done, vtb: P.vtb, from, to, today, stamp: `${vnHM()} ${dm(today)}` }; };
function reportHtml() {
  const m = vtbMap(P.vtb);
  return `<div class="card" style="margin-bottom:12px"><div class="card-h"><h3>① 4 yếu tố cơ bản – sheet của vùng</h3></div>
      <div class="tbl-wrap"><table class="nosort"><thead><tr><th>Siêu thị</th>${FACTORS.map(([, n]) => `<th>${esc(n)}</th>`).join("")}</tr></thead><tbody>
      ${STORES.map((s) => `<tr><td><b>${s}</b></td>${FACTORS.map(([f, n]) => `<td style="text-align:center"><button type="button" class="btn small ${m.get(`${s}|${f}`) ? "" : "ghost"}" data-vtb="${s}|${f}" aria-label="${s} ${esc(n)}" style="min-width:44px;min-height:40px">${m.get(`${s}|${f}`) ? "✅" : "⬜"}</button></td>`).join("")}</tr>`).join("")}
      </tbody></table></div>
      <div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap"><button class="btn primary" type="button" data-copyvtb>📋 Copy 8 ô (dán vào cột G, dòng 933)</button></div>
      <p class="tiny muted">Dán đè cả 2 dòng 933 và 10341, cột G → J. Ô chưa đánh dấu sẽ dán thành ô trống. Ảnh thì tải vào cột “Mở folder” của từng siêu thị.</p></div>
    <div class="card"><div class="card-h"><h3>② Báo cáo tiến độ</h3><div class="seg">${[["day", "Hôm nay"], ["week", "Tuần"], ["month", "Tháng"]].map(([k, n]) => `<button type="button" data-period="${k}" class="${period === k ? "on" : ""}">${n}</button>`).join("")}</div></div>
      <textarea id="plReport" rows="18" style="width:100%">${esc(reportText(reportArgs()))}</textarea>
      <div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap"><button class="btn primary" type="button" data-copytext>📋 Copy tin nhắn (Zalo)</button><button class="btn" type="button" data-copytable>📊 Copy bảng (dán Excel / Sheet)</button></div>
      <p class="tiny muted">Sửa trực tiếp trong khung trước khi copy được. Cột “Kết quả” lấy từ nút 📝 Cập nhật của từng việc.</p></div>`;
}

function draw() {
  const el = $("#plBody"); if (!el) return;
  const t = vnToday(), b = buckets(tasks(), P.done, t), once = tasks().filter((x) => x.repeat === "once"), ok = once.filter((x) => x.status === "done").length;
  const k = (n, label, cls, go) => `<button type="button" class="mh-k ${cls}" data-tab="${go}"><b>${n}</b><small>${label}</small></button>`;
  const next = occurrences(once, P.done, t, addDays(t, 14)).find((o) => !o.done && o.it.prio === 1 && o.at >= Date.now());
  const tabBar = `<div class="subtabs" style="margin-top:10px">${TABS.map(([id, n]) => `<button type="button" data-tab="${id}" class="${tab === id ? "on" : ""}">${n}</button>`).join("")}</div>`;
  if (tab === "in" || tab === "gcal") { el.innerHTML = `${tabBar}<div id="plIn" style="margin-top:10px"></div>`; return mount($("#plIn"), tab, { items: () => P.items, reload: async (to) => { tab = to; await load(); } }); }
  el.innerHTML = `${next ? `<div class="banner warn" style="margin-bottom:10px"><div><b>⏳ Hạn gấp gần nhất: ${esc(next.it.title)}</b>${esc(next.it.due_hm)} ${dow(next.d)} ${dmy(next.d)} · ${esc(leftText(next.at))}</div></div>` : ""}
    <div class="mh-kpi">${k(b.over.length, "quá hạn", b.over.length ? "bad" : "", "todo")}${k(b.today.length, "còn lại hôm nay", b.today.length ? "warn" : "", "todo")}${k(`${ok}/${once.length}`, "việc có hạn đã xong", "", "all")}</div>
    ${tabBar}
    <div class="chips" style="margin:8px 0">${["", ...STORES].map((s) => `<button type="button" class="chip ${store === s ? "on" : ""}" data-store="${s}">${s || "Cả 2 siêu thị"}</button>`).join("")}</div>
    ${({ todo: todoHtml, all: allHtml, cal: calHtml, info: infoHtml, docs: docsHtml, report: reportHtml })[tab]()}`;
  if (tab === "docs" && !L) loadDocs().catch(() => {});
  const f = $("#plQ"); if (!f) return;
  const qt = $("#plQt"), qd = $("#plQd"); let touched = !!prefill?.due;
  qd.oninput = () => { touched = true; };
  qt.oninput = () => { if (touched) return; const p = parseDeadline(qt.value); if (p) { qd.value = p; $("#plQh").textContent = `Đã đọc hạn ${p.slice(8, 10)}/${p.slice(5, 7)} ${p.slice(11)} — sửa ở ô Hạn nếu sai.`; } };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const title = qt.value.trim(), due = qd.value; if (!title || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(due)) return toast("Nhập việc và hạn.");
    if (await write(sb.from("mplan_item").insert({ kind: "task", grp: "vh", title, detail: "", pic: "", store: store || "", repeat: "once", due_date: due.slice(0, 10), due_hm: due.slice(11, 16), prio: 2, remind: true, src: QSRC, link: $("#plQl").value.trim(), created_by: S.me.email, ...stamp() }), "Đã tạo việc, sẽ được nhắc")) prefill = null;
  };
}

const byId = (id) => P.items.find((x) => String(x.id) === String(id));
const stamp = () => ({ updated_by: S.me.email, updated_at: new Date().toISOString() });
async function write(q, msg) { const r = await q; if (r.error) { toast(errMsg(r.error), 4500); return false; } if (msg) toast(msg, 1800); await load(); return true; }
const setOnce = (it, patch) => write(sb.from("mplan_item").update({ ...patch, done_at: patch.status === "done" ? new Date().toISOString() : null, done_by: patch.status === "done" ? S.me.email : null, ...stamp() }).eq("id", it.id), "Đã lưu");
const setDay = (it, d, done, note) => write(done ? sb.from("mplan_done").upsert({ item_id: it.id, d, note, by_email: S.me.email, at: new Date().toISOString() }, { onConflict: "item_id,d" }) : sb.from("mplan_done").delete().eq("item_id", it.id).eq("d", d), "Đã lưu");

async function noteBox(it, d) {
  const o = occurrences([it], P.done, d, d)[0], rec = it.repeat !== "once";
  const v = await modal(`<h3>📝 ${esc(it.title)}</h3><p class="small muted">${rec ? `Lần ${dow(d)} ${dmy(d)}` : `Hạn ${esc(repeatText(it))}`} · ${esc(storeText(it.store))}</p>
    <form class="stack"><label>Trạng thái<select name="status">${Object.entries(STATUS).filter(([k]) => !rec || k === "todo" || k === "done").map(([k, n]) => `<option value="${k}" ${(rec ? (o?.done ? "done" : "todo") : it.status) === k ? "selected" : ""}>${n}</option>`).join("")}</select></label>
      <label>Kết quả / vướng mắc (đưa vào báo cáo sếp)<textarea name="note" rows="4" maxlength="1500">${esc(o?.note || "")}</textarea></label></form>
    ${it.detail ? `<div class="small muted" style="white-space:pre-line">${links(it.detail)}</div>` : ""}
    <div class="modal-actions"><button class="btn" type="button" data-v="cancel">Huỷ</button><button class="btn primary" type="button" data-v="submit">💾 Lưu</button></div>`);
  if (!v) return;
  const note = String(v.note || "").trim();
  if (!rec) return setOnce(it, { status: v.status, result: note });
  if (v.status !== "done" && note) return toast("Việc định kỳ: chọn “Đã xong” để lưu ghi chú", 4000);
  return setDay(it, d, v.status === "done", note);
}

async function edit(x = {}) {
  const t = vnToday(), opt = (list, sel) => list.map(([v, n]) => `<option value="${v}" ${String(sel) === String(v) ? "selected" : ""}>${esc(n)}</option>`).join("");
  let dows = new Set(x.dows || []);
  const v = await modal(`<h3>${x.id ? "✏️ Sửa" : "＋ Thêm vào kế hoạch"}</h3><form class="stack">
    <div class="fields"><label>Loại<select name="kind">${opt([["task", "Việc cần làm"], ["info", "Thông tin cần nhớ"]], x.kind || "task")}</select></label><label>Nhóm<select name="grp">${opt(GROUPS, x.grp || "vh")}</select></label></div>
    <label>Tiêu đề<input name="title" required maxlength="200" value="${esc(x.title || "")}"></label>
    <label>Cách làm / nội dung<textarea name="detail" rows="5" maxlength="4000">${esc(x.detail || "")}</textarea></label>
    <div class="fields"><label>Siêu thị<select name="store">${opt([["", "Cả 2"], ...STORES.map((s) => [s, s])], x.store || "")}</select></label><label>Phụ trách<input name="pic" maxlength="80" value="${esc(x.pic || "")}" placeholder="QL, Trưởng ca…"></label></div>
    <div data-task class="stack"><div class="fields"><label>Lặp lại<select name="repeat">${opt([["once", "1 lần"], ["daily", "Hằng ngày"], ["weekly", "Theo thứ trong tuần"]], x.repeat || "once")}</select></label><label>Giờ hạn<input type="time" name="due_hm" required value="${esc(x.due_hm || "17:00")}"></label></div>
      <div class="chips" data-dows>${[1, 2, 3, 4, 5, 6, 0].map((n) => `<button type="button" class="chip ${dows.has(n) ? "on" : ""}" data-dw="${n}">${["CN", "T2", "T3", "T4", "T5", "T6", "T7"][n]}</button>`).join("")}</div>
      <div class="fields"><label data-start>Bắt đầu<input type="date" name="start_date" value="${esc(x.start_date || t)}"></label><label><span data-dl>Ngày hạn</span><input type="date" name="due_date" value="${esc(x.due_date || (x.id ? "" : t))}"></label></div></div>
    <div class="fields"><label>Mức ưu tiên<select name="prio">${opt([[1, "🔴 Gấp"], [2, "🟡 Quan trọng"], [3, "⚪ Thường"]], x.prio || 2)}</select></label><label>Link<input name="link" type="url" value="${esc(x.link || "")}" placeholder="https://…"></label></div>
    <label data-task style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="remind" ${x.remind === false ? "" : "checked"}> 🔔 Nhắc quản lý (thông báo + Telegram)</label></form>
    <div class="modal-actions"><button class="btn" type="button" data-v="cancel">Huỷ</button><button class="btn primary" type="button" data-v="submit">💾 Lưu</button></div>`, { onOpen(b) {
    const sync = () => { const info = b.querySelector("[name=kind]").value === "info", rp = b.querySelector("[name=repeat]").value;
      b.querySelectorAll("[data-task]").forEach((el) => { el.hidden = info; });
      b.querySelector("[data-dows]").hidden = rp !== "weekly"; b.querySelector("[data-start]").hidden = rp === "once";
      b.querySelector("[data-dl]").textContent = rp === "once" ? "Ngày hạn" : "Kết thúc (trống = không hết)";
      if (!x.id && rp !== "once" && b.querySelector("[name=due_date]").value === t) b.querySelector("[name=due_date]").value = ""; };
    b.querySelector("[name=kind]").onchange = sync; b.querySelector("[name=repeat]").onchange = sync; sync();
    b.querySelector("[data-dows]").onclick = (e) => { const c = e.target.closest("[data-dw]"); if (!c) return; const n = Number(c.dataset.dw); dows.has(n) ? dows.delete(n) : dows.add(n); c.classList.toggle("on"); };
  } });
  if (!v) return;
  const info = v.kind === "info", rp = info ? "once" : v.repeat;
  if (!info && rp === "once" && !v.due_date) return toast("Việc 1 lần cần ngày hạn", 3500);
  if (!info && rp === "weekly" && !dows.size) return toast("Chọn ít nhất 1 thứ trong tuần", 3500);
  const rec = { kind: v.kind, grp: v.grp, title: String(v.title).trim(), detail: String(v.detail || "").trim(), store: v.store, pic: String(v.pic || "").trim(), repeat: rp, dows: rp === "weekly" ? [...dows].sort() : [],
    start_date: !info && rp !== "once" ? v.start_date || t : null, due_date: info ? null : v.due_date || null, due_hm: v.due_hm || "17:00", prio: Number(v.prio), remind: !info && !!v.remind, link: String(v.link || "").trim(), ...stamp() };
  if (!rec.title) return toast("Nhập tiêu đề", 3000);
  await write(x.id ? sb.from("mplan_item").update(rec).eq("id", x.id) : sb.from("mplan_item").insert({ ...rec, created_by: S.me.email }), x.id ? "Đã sửa" : "Đã thêm");
}

async function copy(text, msg) { toast((await copyText(text)) ? msg : "Không copy được trên trình duyệt này", 3000); }
async function onClick(e) {
  const q = (a) => e.target.closest(`[${a}]`);
  let b;
  if ((b = q("data-tab"))) { tab = b.dataset.tab; return draw(); }
  if ((b = q("data-mk"))) { const k = b.dataset.mk.lastIndexOf("|"); prefill = { title: "Xử lý: " + b.dataset.mk.slice(0, k), link: b.dataset.mk.slice(k + 1) }; tab = "todo"; draw(); $("#plQt")?.focus(); return; }
  if ((b = q("data-store"))) { store = b.dataset.store; return draw(); }
  if ((b = q("data-period"))) { period = b.dataset.period; return draw(); }
  if (q("data-new")) return edit();
  if ((b = q("data-tick"))) { const [id, d] = b.dataset.tick.split("|"), it = byId(id), o = occurrences([it], P.done, d, d)[0]; b.disabled = true;
    return it.repeat === "once" ? setOnce(it, { status: o.done ? "todo" : "done" }) : setDay(it, d, !o.done, o.note); }
  if ((b = q("data-note"))) { const [id, d] = b.dataset.note.split("|"); return noteBox(byId(id), d); }
  if ((b = q("data-edit"))) return edit(byId(b.dataset.edit));
  if ((b = q("data-del"))) { const it = byId(b.dataset.del); if (!(await confirmBox("Xoá khỏi kế hoạch?", esc(it.title) + (it.repeat !== "once" ? " — xoá cả lịch sử đã làm." : ""), "Xoá", true))) return; return write(sb.from("mplan_item").delete().eq("id", it.id), "Đã xoá"); }
  if ((b = q("data-cpinfo"))) { const x = byId(b.dataset.cpinfo); return copy([x.title, x.detail, x.link].filter(Boolean).join("\n"), "Đã copy"); }
  if ((b = q("data-vtb"))) { const [s, f] = b.dataset.vtb.split("|"); b.disabled = true; return write(sb.from("mplan_vtb").upsert({ store: s, factor: f, done: !vtbMap(P.vtb).get(`${s}|${f}`), ...stamp() }, { onConflict: "store,factor" })); }
  if (q("data-copyvtb")) return copy(vtbCells(P.vtb), "Đã copy 8 ô — bấm ô cột G dòng 933 rồi Ctrl+V");
  if (q("data-copytext")) return copy($("#plReport").value, "Đã copy — dán vào Zalo gửi sếp");
  if (q("data-copytable")) return copy(toTsv(reportTable(reportArgs())), "Đã copy bảng — dán vào ô A1 của Excel / Sheet");
}
