// D82 Tab 📥 Nhập việc (dán / úp file → tool đọc → xem trước → tạo việc + báo quản lý) và 🔔 Google Calendar / Gmail.
import { esc, toast, confirmBox, copyText, vnToday, dm, dow } from "../ui.js";
import { sb, S, callFn, errMsg, SUPABASE_URL } from "../store.js";
import { GROUPS, STORES, repeatText } from "../lib-plan.js";
import { cleanItems, parseText, gasScript, parseEmails } from "../lib-planin.js";
import { officeText } from "../lib-office.js";

const IN = { text: "", files: [], drafts: null, warnings: [], busy: "", by: "" };
let cfg = null, ctx = null;   // ctx = { box, items, reload, redraw }

// ---------- đọc file ----------
const b64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = no; r.readAsDataURL(blob); });
async function shrink(file) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
}
async function sheetText(file) {
  const XLSX = await import("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/xlsx.mjs");
  const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: "array", cellDates: false });
  return wb.SheetNames.slice(0, 20).map((n) => {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: "" }).slice(0, 250).map((r) => r.map((v) => String(v).trim()).filter(Boolean).join(" | ")).filter(Boolean);
    return rows.length ? `[Sheet ${n}]\n${rows.join("\n")}`.slice(0, 9000) : "";
  }).filter(Boolean).join("\n\n");
}
async function readFile(file) {
  const ext = (file.name.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || "";
  const out = { name: file.name || "ảnh dán", text: "", mime: "", data: "" };
  if (file.type.startsWith("image/")) { out.mime = "image/jpeg"; out.data = await b64(await shrink(file)); }
  else if (ext === "pdf") { if (file.size > 8e6) throw new Error(`${file.name}: PDF quá 8 MB`); out.mime = "application/pdf"; out.data = await b64(file); }
  else if (["docx", "pptx"].includes(ext)) out.text = await officeText(file, 40000);
  else if (["xlsx", "xls", "xlsm"].includes(ext)) out.text = await sheetText(file);
  else if (["txt", "csv", "tsv", "md"].includes(ext)) out.text = (await file.text()).slice(0, 40000);
  else throw new Error(`${file.name}: chưa đọc được loại file này (dùng Excel, Word, PowerPoint, PDF, ảnh, txt)`);
  if (!out.data && !out.text) throw new Error(`${file.name}: không thấy chữ trong file`);
  return out;
}
async function addFiles(list) {
  for (const f of [...list]) {
    if (IN.files.length >= 4) { toast("Tối đa 4 file mỗi lần", 3000); break; }
    IN.busy = `Đang mở ${f.name || "ảnh"}…`; paint();
    try { IN.files.push(await readFile(f)); } catch (e) { toast(errMsg(e), 4500); }
  }
  IN.busy = ""; paint();
}
const allText = () => [IN.text, ...IN.files.filter((f) => f.text).map((f) => `=== FILE ${f.name} ===\n${f.text}`)].filter((x) => x.trim()).join("\n\n");

async function analyze() {
  const text = allText(), files = IN.files.filter((f) => f.data).map((f) => ({ mime: f.mime, data: f.data }));
  if (!text.trim() && !files.length) return toast("Dán nội dung hoặc chọn file trước", 3000);
  IN.busy = "🤖 Đang đọc và tìm deadline… (khoảng 10–60 giây)"; paint();
  const today = vnToday();
  let raw = [], err = "";
  try { const r = await callFn("advisor", { mode: "plan_import", text, files }); raw = r.items; IN.warnings = r.warnings || []; IN.by = "AI"; }
  catch (e) { err = errMsg(e); raw = parseText(text, today); IN.warnings = []; IN.by = "đọc nhanh"; }
  IN.busy = "";
  const src = IN.files.map((f) => f.name).join(", ").slice(0, 120) || "Dán nội dung";
  IN.drafts = cleanItems(raw, today, ctx.items()).map((x) => ({ ...x, src }));
  if (err) IN.warnings = [`AI chưa đọc được (${err}). Đã dùng cách đọc nhanh: chỉ lấy dòng chữ có ngày hoặc chu kỳ${files.length ? ", không đọc được ảnh / PDF" : ""}.`];
  paint();
}

async function create() {
  const pick = IN.drafts.filter((x) => x.pick);
  if (!pick.length) return toast("Chưa chọn việc nào", 3000);
  const bad = pick.find((x) => x.kind === "task" && x.repeat === "once" && !x.due_date);
  if (bad) return toast(`Chọn ngày hạn cho: ${bad.title.slice(0, 60)}`, 4500);
  IN.busy = "Đang tạo việc…"; paint();
  const rows = pick.map(({ note, pick: _p, ...x }) => ({ ...x, created_by: S.me.email, updated_by: S.me.email }));
  const r = await sb.from("mplan_item").insert(rows).select("id,kind");
  if (r.error) { IN.busy = ""; paint(); return toast(errMsg(r.error), 5000); }
  const ids = (r.data || []).filter((x) => x.kind === "task").map((x) => x.id);
  let told = false;
  if (ids.length) { try { await callFn("advisor", { mode: "plan_new", ids }); told = true; } catch { /* vẫn còn nhắc theo giờ */ } }
  Object.assign(IN, { text: "", files: [], drafts: null, warnings: [], busy: "" });
  toast(`Đã tạo ${rows.length} mục${ids.length ? (told ? " và báo quản lý" : " (chưa gửi được tin báo ngay)") : ""}`, 4500);
  await ctx.reload("todo");
}

// ---------- giao diện nhập ----------
function draftCard(x, i) {
  const task = x.kind === "task";
  return `<div class="card" style="padding:10px 12px;box-shadow:none;${x.pick ? "" : "opacity:.65"}">
    <div style="display:flex;gap:10px;align-items:flex-start">
      <input type="checkbox" data-i="${i}" data-f="pick" ${x.pick ? "checked" : ""} aria-label="Chọn" style="width:24px;height:24px;margin-top:6px">
      <div class="stack" style="flex:1;min-width:0;gap:6px">
        <input data-i="${i}" data-f="title" value="${esc(x.title)}" maxlength="200" aria-label="Tiêu đề" style="width:100%">
        <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;align-items:center">
          ${task ? `${x.repeat === "once" ? `<input type="date" style="width:100%;min-width:0;grid-column:1/-1" data-i="${i}" data-f="due_date" value="${esc(x.due_date || "")}" aria-label="Ngày hạn">` : `<span class="pill info" style="grid-column:1/-1;justify-self:start">🔁 ${esc(repeatText(x))}${x.start_date ? ` · từ ${dm(x.start_date)}` : ""}${x.due_date ? ` đến ${dm(x.due_date)}` : ""}</span>`}
          <input type="time" style="width:100%;min-width:0" data-i="${i}" data-f="due_hm" value="${esc(x.due_hm)}" aria-label="Giờ hạn">
          <select style="width:100%;min-width:0" data-i="${i}" data-f="prio" aria-label="Ưu tiên">${[[1, "🔴 Gấp"], [2, "🟡 Quan trọng"], [3, "⚪ Thường"]].map(([v, n]) => `<option value="${v}" ${x.prio === v ? "selected" : ""}>${n}</option>`).join("")}</select>` : `<span class="pill mute" style="grid-column:1/-1;justify-self:start">📌 Thông tin cần nhớ</span>`}
          <select style="width:100%;min-width:0" data-i="${i}" data-f="grp" aria-label="Nhóm">${GROUPS.map(([v, n]) => `<option value="${v}" ${x.grp === v ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>
          <select style="width:100%;min-width:0" data-i="${i}" data-f="store" aria-label="Siêu thị">${["", ...STORES].map((s) => `<option value="${s}" ${x.store === s ? "selected" : ""}>${s || "Cả 2 ST"}</option>`).join("")}</select>
        </div>
        ${x.note ? `<span class="pill warn" style="align-self:flex-start">⚠️ ${esc(x.note)}</span>` : ""}
        ${x.detail || x.link ? `<details class="small muted"><summary>Nội dung</summary><div style="white-space:pre-line;overflow-wrap:anywhere">${esc([x.detail, x.link].filter(Boolean).join("\n"))}</div></details>` : ""}
      </div></div></div>`;
}
function importHtml() {
  if (IN.busy) return `<div class="empty" role="status">${esc(IN.busy)}</div>`;
  if (IN.drafts) {
    const n = IN.drafts.filter((x) => x.pick).length;
    return `${IN.warnings.length ? `<div class="banner warn" style="margin-bottom:10px"><div><b>Cần kiểm tra</b>${IN.warnings.map((w) => `<div class="small">• ${esc(w)}</div>`).join("")}</div></div>` : ""}
      <p class="small muted">Tìm được ${IN.drafts.length} mục (${IN.by}). Kiểm tra ngày giờ, bỏ tick mục không cần rồi bấm tạo.</p>
      ${IN.drafts.length ? `<div class="stack" style="gap:8px">${IN.drafts.map(draftCard).join("")}</div>` : `<div class="empty">Không tìm thấy việc nào có hạn. Thử dán thêm nội dung hoặc bấm ＋ Thêm để nhập tay.</div>`}
      <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap">${IN.drafts.length ? `<button class="btn primary" type="button" data-in="create">✅ Tạo <span data-n>${n}</span> mục và báo quản lý</button>` : ""}<button class="btn ghost" type="button" data-in="back">← Quay lại</button></div>`;
  }
  return `<div class="card" data-drop><div class="card-h"><h3>📥 Có triển khai mới? Dán hoặc úp file vào đây</h3></div>
    <textarea data-in="text" rows="8" style="width:100%" placeholder="Dán tin nhắn Zalo / email / nội dung họp… (dán được cả ảnh chụp màn hình)">${esc(IN.text)}</textarea>
    ${IN.files.length ? `<div class="chips" style="margin-top:8px">${IN.files.map((f, i) => `<button type="button" class="chip on" data-in="rm" data-k="${i}" aria-label="Bỏ ${esc(f.name)}">📎 ${esc(f.name.slice(0, 40))} ✕</button>`).join("")}</div>` : ""}
    <div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap"><label class="btn" style="cursor:pointer">📎 Chọn file<input type="file" data-in="file" multiple accept=".xlsx,.xls,.xlsm,.docx,.pptx,.pdf,.txt,.csv,image/*" hidden></label><button class="btn primary" type="button" data-in="go">🤖 Đọc và tạo việc</button></div>
    <p class="tiny muted">Đọc được Excel, Word, PowerPoint, PDF, ảnh, tin nhắn. Nội dung được gửi cho AI (Google Gemini) để đọc, đừng úp file có thông tin khách hàng. Tool tìm việc và deadline, bạn xem lại rồi mới tạo.</p></div>`;
}

// ---------- Google Calendar / Gmail ----------
async function loadCfg() {
  const r = await sb.from("mplan_cfg").select("key,value");
  if (r.error) throw r.error;
  const get = (k) => (r.data || []).find((x) => x.key === k)?.value;
  cfg = { emails: get("emails") || [], token: get("feed_token") || "" };
}
export const calEmails = () => cfg?.emails || [];
const saveCfg = async (key, value) => { const r = await sb.from("mplan_cfg").upsert({ key, value, updated_by: S.me.email, updated_at: new Date().toISOString() }, { onConflict: "key" }); if (r.error) throw r.error; };
const newToken = () => [...crypto.getRandomValues(new Uint8Array(32))].map((n) => n.toString(16).padStart(2, "0")).join("");
function calHtml() {
  if (!cfg) return `<div class="empty">Đang tải…</div>`;
  return `<div class="card" style="margin-bottom:12px"><div class="card-h"><h3>① Gmail nhận nhắc thêm</h3></div>
      <textarea data-in="emails" rows="3" style="width:100%" placeholder="vidu1@gmail.com, vidu2@gmail.com">${esc(cfg.emails.join("\n"))}</textarea>
      <div class="row" style="gap:8px;margin-top:8px"><button class="btn primary" type="button" data-in="saveemails">💾 Lưu email</button></div>
      <p class="tiny muted">Mỗi dòng 1 email (tối đa 20). Chỉ thêm người được phép xem kế hoạch quản lý. Các email này được mời vào lịch của việc 1 lần, nhận bản tin mỗi sáng và thư báo khi có việc mới.</p></div>
    <div class="card" style="margin-bottom:12px"><div class="card-h"><h3>② Tự đồng bộ Google Calendar (cài 1 lần)</h3></div>
      <ol class="small" style="padding-left:18px;margin:0 0 8px;line-height:1.7">
        <li>Bấm <b>📋 Copy mã script</b> bên dưới.</li>
        <li>Mở <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">script.google.com → dự án mới</a>, đăng nhập Gmail muốn dùng làm lịch chính.</li>
        <li>Xoá hết chữ có sẵn, dán mã, bấm 💾 Lưu.</li>
        <li>Chọn hàm <b>caiDat</b> → <b>▷ Chạy</b> → <b>Xem lại quyền</b> → chọn Gmail → Nâng cao → Đi tới dự án → <b>Cho phép</b>.</li>
        <li>Mở Google Calendar: có lịch <b>“Kế hoạch quản lý”</b>. Tool tự cập nhật 15 phút / lần.</li>
      </ol>
      <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn primary" type="button" data-in="copygas">📋 Copy mã script</button>${cfg.token ? `<button class="btn ghost danger" type="button" data-in="newtoken">🔄 Đổi mã (ngắt script cũ)</button>` : ""}</div>
      <p class="tiny muted">Mã script chứa khoá riêng để đọc kế hoạch: không gửi cho người khác. Lịch nhắc trước 1 ngày, 2 giờ, 30 phút; việc 🔴 gấp kèm email.</p></div>
    <div class="card"><div class="card-h"><h3>③ Chưa cài? Thêm nhanh từng việc</h3></div><p class="small muted" style="margin:0">Ở mỗi việc bấm <b>📅 Calendar</b> → Google Calendar mở sẵn tiêu đề, hạn và các email ở mục ① → bấm Lưu.</p></div>`;
}

// ---------- gắn vào trang Kế hoạch ----------
export function mount(box, kind, hooks) {
  ctx = { ...hooks, box, kind };
  paint();
  box.onclick = onClick; box.oninput = onInput; box.onchange = onChange;
  box.onpaste = (e) => { const f = [...(e.clipboardData?.files || [])]; if (ctx.kind === "in" && f.length) { e.preventDefault(); addFiles(f); } };
  box.ondragover = (e) => { if (ctx.kind === "in") e.preventDefault(); };
  box.ondrop = (e) => { if (ctx.kind !== "in" || !e.dataTransfer?.files?.length) return; e.preventDefault(); addFiles(e.dataTransfer.files); };
  if (kind === "gcal") loadCfg().then(paint).catch((e) => { box.innerHTML = `<div class="banner bad"><div>${esc(errMsg(e))}</div></div>`; });
}
export const preload = () => loadCfg().catch(() => {});
function paint() { if (ctx?.box?.isConnected) ctx.box.innerHTML = ctx.kind === "in" ? importHtml() : calHtml(); }
function onInput(e) {
  const t = e.target;
  if (t.dataset.in === "text") IN.text = t.value;
  else if (t.dataset.f && t.dataset.f !== "pick") { const x = IN.drafts[t.dataset.i], f = t.dataset.f; x[f] = f === "prio" ? Number(t.value) : t.value || (f === "due_date" ? null : f === "due_hm" ? "17:00" : ""); }
}
function onChange(e) {
  const t = e.target;
  if (t.dataset.in === "file") { const f = [...t.files]; t.value = ""; return addFiles(f); }
  if (!t.dataset.f) return;
  const x = IN.drafts[t.dataset.i];
  if (t.dataset.f === "pick") x.pick = t.checked;
  else { onInput(e); if (t.dataset.f === "due_date" && x.due_date) { x.pick = true; x.note = x.due_date < vnToday() ? "Hạn đã qua" : ""; } else return; }
  paint();
}
async function onClick(e) {
  const b = e.target.closest("button[data-in]"); if (!b) return;
  const a = b.dataset.in;
  try {
    if (a === "go") return await analyze();
    if (a === "rm") { IN.files.splice(Number(b.dataset.k), 1); return paint(); }
    if (a === "back") { IN.drafts = null; return paint(); }
    if (a === "create") { b.disabled = true; return await create(); }
    if (a === "saveemails") {
      const list = parseEmails(ctx.box.querySelector("[data-in=emails]").value);
      await saveCfg("emails", list); cfg.emails = list; paint();
      return toast(list.length ? `Đã lưu ${list.length} email` : "Đã lưu: không có email nhận thêm", 3000);
    }
    if (a === "copygas") {
      if (!cfg.token) { const t = newToken(); await saveCfg("feed_token", t); cfg.token = t; paint(); }
      const ok = await copyText(gasScript(`${SUPABASE_URL}/functions/v1/advisor`, cfg.token));
      return toast(ok ? "Đã copy mã — dán vào script.google.com" : "Không copy được trên trình duyệt này", 3500);
    }
    if (a === "newtoken") {
      if (!(await confirmBox("Đổi mã đọc kế hoạch?", "Script đang chạy sẽ ngừng đồng bộ cho tới khi bạn dán mã mới.", "Đổi mã", true))) return;
      const t = newToken(); await saveCfg("feed_token", t); cfg.token = t; paint(); return toast("Đã đổi mã. Copy mã script mới và dán lại.", 4000);
    }
  } catch (err) { IN.busy = ""; paint(); toast(errMsg(err), 4500); }
}
