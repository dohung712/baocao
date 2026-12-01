// D44 🗂️ Công việc (01/12/2026, chủ quản yêu cầu) — trang riêng của QL:
//  • 🔗 Link quan trọng phục vụ công việc: thêm / sửa / xoá / sắp xếp, chia nhóm, tìm nhanh (bảng ql_links)
//  • 📎 Ảnh & file: dán (Ctrl+V / giữ → Dán), kéo thả, chọn file → Google Drive "Tool Báo Cáo / Công việc" (bảng ql_files)
//  • Đồng bộ Drive: mọi file nằm trong thư mục đó; danh sách link được ghi thành "Link công việc.html" cùng thư mục (tự cập nhật khi đổi link)
//  • D44b 📌 Triển khai công việc (01/12/2026): dán nguyên văn triển khai + ảnh (dán / kéo thả / chọn) → bài triển khai (bảng ql_posts, ảnh lên Drive);
//    QL xếp ưu tiên 🔴 Gấp / 🟡 Quan trọng / ⚪ Thường, kéo thả hoặc ↑ ↓ đổi vị trí, đánh dấu ✅ xong, 📋 copy để gửi Zalo / Telegram;
//    danh sách ghi thành "Triển khai công việc.html" trong thư mục Drive. Dán đoạn chữ dài ở bất kỳ đâu trên trang → mở khung thêm triển khai.
import { $, esc, toast, confirmBox, modal } from "../ui.js";
import { sb, S, callFn, setting, loadSettings, isManager, errMsg } from "../store.js";
import { compress } from "../photos.js";
import { parseDeadline } from "../quick.js";   // D46 đọc hạn từ chữ dán

let L = { links: [], files: [], posts: [], q: "", grp: "", showDone: false }, VIEW = null, syncT = null, syncPT = null, pasteBound = null, dragId = null;
const PRIO = { 1: ["🔴", "Gấp", "bad"], 2: ["🟡", "Quan trọng", "warn"], 3: ["⚪", "Thường", "mute"] };
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const isUrl = (s) => /^https?:\/\/\S+$/i.test(String(s || "").trim());
const kb = (n) => (!n ? "" : n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
const when = (iso) => { const d = new Date(Date.parse(iso) + 7 * 36e5).toISOString(); return `${d.slice(11, 16)} ${d.slice(8, 10)}/${d.slice(5, 7)}`; };
const ICON = (m, n) => /^image\//.test(m) ? "🖼️" : /pdf/.test(m) || /\.pdf$/i.test(n) ? "📕" : /sheet|excel|csv/.test(m) || /\.(xlsx?|csv)$/i.test(n) ? "📊" : /word|document/.test(m) || /\.docx?$/i.test(n) ? "📝" : /presentation|powerpoint/.test(m) || /\.pptx?$/i.test(n) ? "📽️" : /zip|rar|7z/.test(m) || /\.(zip|rar|7z)$/i.test(n) ? "🗜️" : /video/.test(m) ? "🎬" : "📄";
const b64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = () => rej(new Error("Không đọc được file")); r.readAsDataURL(blob); });

export async function render(view) {
  VIEW = view;
  if (!isManager()) { view.innerHTML = `<div class="empty">Trang này chỉ dành cho quản lý.</div>`; return; }
  view.innerHTML = `<div class="page-h"><div><h1>🗂️ Công việc</h1><p>Triển khai công việc + link quan trọng + ảnh, file của QL · tất cả lưu trên Google Drive “Tool Báo Cáo / Công việc”</p></div>
      <div class="row" id="qwTop"></div></div>
    <div class="card" style="margin-bottom:14px"><div class="card-h"><h3>📌 Triển khai công việc</h3><button class="btn small primary" type="button" id="qwPost">＋ Thêm triển khai</button></div>
      <p class="tiny muted" style="margin:-4px 0 8px">📲 Việc có deadline: dán vào bot Telegram kèm <b>#quantrong</b> → tự vào đây (🔴 Gấp) và nhắc mỗi ngày tới khi bấm ✅. Copy nguyên văn triển khai (Zalo, Telegram, email…) rồi dán vào trang này — tool tự mở khung thêm. Kéo thả ⠿ hoặc ↑ ↓ để đổi vị trí, bấm mức ưu tiên để đổi 🔴 / 🟡 / ⚪.</p>
      <div id="qwPosts"><div class="empty">Đang tải…</div></div><p class="tiny muted" id="qwPSync" style="margin:8px 0 0"></p></div>
    <div class="card" style="margin-bottom:14px"><div class="card-h"><h3>🔗 Link quan trọng</h3><button class="btn small primary" type="button" id="qwAdd">＋ Thêm link</button></div>
      <div class="row" style="gap:6px;margin-bottom:8px"><input id="qwQ" type="search" placeholder="🔎 Tìm link (tên, ghi chú, nhóm)" style="flex:1;min-width:160px"><div class="chips" id="qwGrps"></div></div>
      <div id="qwLinks"><div class="empty">Đang tải…</div></div><p class="tiny muted" id="qwSync" style="margin:8px 0 0"></p></div>
    <div class="card"><div class="card-h"><h3>📎 Ảnh & file</h3><label class="btn small primary" for="qwFile">📁 Chọn file</label><input type="file" id="qwFile" multiple hidden></div>
      <div class="qw-drop" id="qwDrop" tabindex="0"><b>📋 Dán ảnh / file vào đây</b><span class="small muted">Máy tính: Ctrl+V hoặc kéo thả · Điện thoại: chạm giữ ô này → Dán, hoặc bấm 📁 Chọn file · tối đa 10MB / file</span><span class="small" id="qwMsg"></span></div>
      <div id="qwFiles" style="margin-top:10px"></div></div>`;
  $("#qwAdd").onclick = () => editLink();
  $("#qwPost").onclick = () => editPost();
  bindDrag();
  $("#qwQ").oninput = (e) => { L.q = e.target.value.trim(); drawLinks(); };
  $("#qwFile").onchange = (e) => { const f = [...e.target.files]; e.target.value = ""; upload(f); };
  const drop = $("#qwDrop");
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("on"); };
  drop.ondragleave = () => drop.classList.remove("on");
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove("on"); upload([...(e.dataTransfer?.files || [])]); };
  drop.contentEditable = "true";   // điện thoại: chạm giữ → Dán
  drop.oninput = () => { drop.querySelectorAll("img, br").forEach((x) => x.remove()); };
  // Dán ở bất kỳ đâu trên trang (trừ khi đang gõ trong ô nhập): ảnh / file → tải lên; chữ là link → mở form thêm link
  pasteBound = (e) => {
    if (!$("#qwDrop")) return;
    if (e.target?.closest?.("#modal") && !$("#modal").hidden) return;   // đang ở khung soạn → khung tự xử lý
    const t = e.target, typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA") && t.id !== "qwDrop";
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) { e.preventDefault(); return upload(files); }
    const txt = e.clipboardData?.getData("text") || "";
    if (!typing && isUrl(txt)) { e.preventDefault(); return editLink({ url: txt.trim() }); }
    if (!typing && txt.trim().length >= 25 && t !== drop && !drop.contains(t)) { e.preventDefault(); return editPost({ body: txt.trim() }); }   // dán nguyên văn triển khai
    if (t === drop || drop.contains(t)) e.preventDefault();
  };
  document.addEventListener("paste", pasteBound);
  VIEW.onclick = onClick;
  await load();
  // D46 📥 Dán nhanh chuyển sang: mở khung thêm triển khai đã điền sẵn
  try { const pre = JSON.parse(sessionStorage.getItem("qlwork-prefill") || "null"); if (pre) { sessionStorage.removeItem("qlwork-prefill"); setTimeout(() => editPost({ ...pre, deadline: pre.deadline ? new Date(pre.deadline + ":00+07:00").toISOString() : null, _new: true }), 50); } } catch { /* bỏ qua */ }
  return () => { document.removeEventListener("paste", pasteBound); clearTimeout(syncT); clearTimeout(syncPT); };
}

async function load() {
  const [l, f, p] = await Promise.all([sb.from("ql_links").select("*").order("grp").order("sort").order("id"), sb.from("ql_files").select("*").order("created_at", { ascending: false }).limit(300),
    sb.from("ql_posts").select("*").order("done").order("prio").order("sort").order("id")]);
  if (l.error || f.error) { $("#qwLinks").innerHTML = `<div class="banner bad"><div>${esc(errMsg(l.error || f.error))}</div></div>`; return; }
  L.links = l.data || []; L.files = f.data || []; L.posts = p.error ? [] : p.data || [];
  if (p.error && $("#qwPosts")) $("#qwPosts").innerHTML = `<div class="banner bad"><div>${esc(errMsg(p.error))}</div></div>`;
  drawTop(); drawLinks(); drawFiles(); if (!p.error) drawPosts();
}
function drawTop() {
  const fo = setting("QL_WORK_FOLDER", null), lf = setting("QL_LINKS_FILE", null);
  $("#qwTop").innerHTML = `${fo?.url ? `<a class="btn small" href="${esc(fo.url)}" target="_blank" rel="noopener">📁 Thư mục Drive</a>` : ""}${lf?.url ? `<a class="btn small ghost" href="${esc(lf.url)}" target="_blank" rel="noopener">📄 File link trên Drive</a>` : ""}`;
  const pf = setting("QL_POSTS_FILE", null), ps = $("#qwPSync");
  if (ps) ps.innerHTML = pf?.at ? `☁️ Đã lưu lên Drive lúc ${when(pf.at)} (${pf.n ?? "?"} bài) — <a href="${esc(pf.url)}" target="_blank" rel="noopener">file “Triển khai công việc.html”</a>` : "☁️ Thêm bài triển khai đầu tiên — tool tự ghi lên Drive.";
  const s = $("#qwSync"); if (s) s.innerHTML = lf?.at ? `☁️ Danh sách link đã lưu lên Drive lúc ${when(lf.at)} (${lf.n ?? "?"} link) — file “Link công việc.html” trong thư mục Công việc` : "☁️ Thêm link đầu tiên — tool tự ghi danh sách lên Drive.";
}
const groups = () => [...new Set(L.links.map((x) => x.grp || "Chung"))];
function drawLinks() {
  const el = $("#qwLinks"); if (!el) return;
  const gs = groups(); if (L.grp && !gs.includes(L.grp)) L.grp = "";
  $("#qwGrps").innerHTML = gs.length > 1 ? ["", ...gs].map((g) => `<button type="button" class="chip ${L.grp === g ? "on" : ""}" data-grp="${esc(g)}">${g ? esc(g) : "Tất cả"}</button>`).join("") : "";
  const q = L.q.toLowerCase(), list = L.links.filter((x) => (!L.grp || (x.grp || "Chung") === L.grp) && (!q || [x.title, x.note, x.grp, x.url].join(" ").toLowerCase().includes(q)));
  if (!L.links.length) { el.innerHTML = `<div class="empty">Chưa có link nào. Bấm ＋ Thêm link, hoặc copy 1 đường link rồi dán (Ctrl+V) trên trang này.</div>`; return; }
  if (!list.length) { el.innerHTML = `<div class="empty">Không có link khớp “${esc(L.q)}”.</div>`; return; }
  const by = new Map(); for (const x of list) by.set(x.grp || "Chung", [...(by.get(x.grp || "Chung") || []), x]);
  el.innerHTML = [...by.entries()].map(([g, l]) => `<div class="qw-grp"><div class="td-sec" style="margin:10px 2px 6px">${esc(g)} · ${l.length}</div>${l.map((x, i) => `
    <div class="qw-link"><a class="qw-l-main" href="${esc(x.url)}" target="_blank" rel="noopener"><img src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(host(x.url))}&sz=32" alt="" loading="lazy" width="20" height="20"><span><b>${esc(x.title)}</b><small>${esc(x.note || host(x.url))}</small></span></a>
      <span class="qw-l-act"><button type="button" class="btn small ghost" data-cp="${x.id}" title="Copy link">📋</button>${i > 0 ? `<button type="button" class="btn small ghost" data-up="${x.id}" title="Lên trên">↑</button>` : ""}${i < l.length - 1 ? `<button type="button" class="btn small ghost" data-dn="${x.id}" title="Xuống dưới">↓</button>` : ""}<button type="button" class="btn small ghost" data-ed="${x.id}" title="Sửa">✏️</button><button type="button" class="btn small ghost danger" data-del="${x.id}" title="Xoá">🗑️</button></span></div>`).join("")}</div>`).join("");
}
function drawFiles() {
  const el = $("#qwFiles"); if (!el) return;
  if (!L.files.length) { el.innerHTML = `<p class="small muted">Chưa có file nào.</p>`; return; }
  el.innerHTML = `<div class="qw-files">${L.files.map((f) => `<div class="qw-file"><a href="${esc(f.url)}" target="_blank" rel="noopener" class="qw-f-th">${/^image\//.test(f.mime) ? `<img src="https://drive.google.com/thumbnail?id=${encodeURIComponent(f.file_id)}&sz=w300" alt="" loading="lazy">` : `<span>${ICON(f.mime, f.name)}</span>`}</a>
    <div class="qw-f-b"><a href="${esc(f.url)}" target="_blank" rel="noopener" class="qw-f-n">${esc(f.name)}</a><small>${esc(kb(f.size))}${f.size ? " · " : ""}${when(f.created_at)} · ${esc(String(f.created_by || "").split("@")[0])}</small>${f.note ? `<small>📝 ${esc(f.note)}</small>` : ""}</div>
    <button type="button" class="btn small ghost danger" data-fdel="${f.id}" title="Xoá (chuyển vào thùng rác Drive)">🗑️</button></div>`).join("")}</div>`;
}

// ---------- link ----------
async function editLink(x = {}) {
  const gs = groups();
  const v = await modal(`<h3>${x.id ? "✏️ Sửa link" : "＋ Thêm link"}</h3><form onsubmit="return false">
      <label>Link<input name="url" type="url" required value="${esc(x.url || "")}" placeholder="https://…"></label>
      <label>Tên hiển thị<input name="title" value="${esc(x.title || "")}" placeholder="VD: Báo cáo doanh thu BI"></label>
      <label>Nhóm<input name="grp" list="qwGl" value="${esc(x.grp || L.grp || "")}" placeholder="VD: Báo cáo, HRM, Trưng bày… (trống = Chung)"><datalist id="qwGl">${gs.map((g) => `<option value="${esc(g)}">`).join("")}</datalist></label>
      <label>Ghi chú<input name="note" value="${esc(x.note || "")}" placeholder="Dùng khi nào, ai cần…"></label></form>
    <div class="modal-actions"><button class="btn" type="button" data-v="cancel">Huỷ</button><button class="btn primary" type="button" data-v="submit">💾 Lưu</button></div>`, { onOpen(b) { b.querySelector(x.url ? "[name=title]" : "[name=url]")?.focus(); } });
  if (!v) return;
  const url = String(v.url || "").trim(); if (!isUrl(url)) return toast("Link phải bắt đầu bằng http:// hoặc https://", 3500);
  const row = { url, title: String(v.title || "").trim() || host(url) || url, grp: String(v.grp || "").trim(), note: String(v.note || "").trim(), updated_at: new Date().toISOString() };
  const r = x.id ? await sb.from("ql_links").update(row).eq("id", x.id)
    : await sb.from("ql_links").insert({ ...row, sort: Math.max(0, ...L.links.filter((y) => (y.grp || "") === row.grp).map((y) => y.sort || 0)) + 1, created_by: S.me.email });
  if (r.error) return toast(errMsg(r.error), 4000);
  toast(x.id ? "Đã sửa link" : "Đã thêm link", 2000); await load(); syncLinks();
}
// Ghi danh sách link lên Drive (gom nhiều lần sửa liên tiếp thành 1 lần)
function syncLinks() {
  clearTimeout(syncT); const s = $("#qwSync"); if (s) s.textContent = "☁️ Đang lưu danh sách link lên Drive…";
  syncT = setTimeout(async () => {
    try { await callFn("tasks", { mode: "ql_links_sync" }); await loadSettings(); drawTop(); }
    catch (e) { const s2 = $("#qwSync"); if (s2) s2.textContent = "⚠️ Chưa lưu được lên Drive: " + errMsg(e); }
  }, 1500);
}

// ---------- file ----------
async function upload(files) {
  files = files.filter(Boolean); if (!files.length) return;
  const msg = (t) => { const m = $("#qwMsg"); if (m) m.textContent = t; };
  let ok = 0;
  for (const [i, f] of files.slice(0, 15).entries()) {
    try {
      const img = /^image\/(jpeg|png|webp|heic|heif)$/i.test(f.type) && f.size > 400 * 1024;
      msg(`⏳ Đang tải ${i + 1}/${Math.min(files.length, 15)}: ${f.name || "ảnh dán"}…`);
      const blob = img ? await compress(f, 2400, 0.88) : f;
      if (blob.size > 10 * 1048576) throw new Error("quá 10MB");
      const base = (f.name || `anh-dan-${new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 16).replace(/[-:T]/g, "")}.png`);
      const name = img ? base.replace(/\.\w+$/, "") + ".jpg" : base;
      await callFn("tasks", { mode: "ql_upload", name, mime: img ? "image/jpeg" : (f.type || "application/octet-stream"), data: await b64(blob) });
      ok++;
    } catch (e) { toast(`${f.name || "File"}: ${errMsg(e)}`, 5000); }
  }
  msg(ok ? `✅ Đã lưu ${ok} file lên Drive` : ""); if (ok) { await loadSettings(); await load(); }
}

// ---------- 📌 triển khai ----------
// D44c ⏰ hạn + 🔔 nhắc hằng ngày (việc từ Telegram #quantrong hoặc QL tự đặt)
const toLocal = (iso) => (iso ? new Date(Date.parse(iso) + 7 * 36e5).toISOString().slice(0, 16) : "");
function dlBadge(x) {
  if (!x.deadline) return x.remind && !x.done ? `<span class="pill info">🔔 nhắc hằng ngày</span>` : "";
  const ms = Date.parse(x.deadline), d = toLocal(x.deadline), today = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10), n = Math.round((Date.parse(d.slice(0, 10)) - Date.parse(today)) / 864e5);
  const left = x.done ? "" : ms < Date.now() ? " · ⛔ QUÁ HẠN" : n === 0 ? " · 🔥 hôm nay" : n === 1 ? " · ngày mai" : ` · còn ${n} ngày`;
  return `<span class="pill ${x.done ? "mute" : ms < Date.now() || n <= 0 ? "bad" : n <= 2 ? "warn" : "info"}">⏰ ${d.slice(11, 16)} ${d.slice(8, 10)}/${d.slice(5, 7)}${left}</span>${x.remind && !x.done ? `<span class="pill info" title="Tool nhắc mỗi ngày (Telegram + thông báo) tới khi bấm ✅">🔔</span>` : ""}`;
}
const firstLine = (s) => String(s || "").split(/\n/).map((x) => x.trim()).find(Boolean) || "";
// 01/12: nội dung triển khai → link bấm được, đầu mục / tiêu đề in đậm, thông tin quan trọng (hạn, ngày giờ, tiền, lưu ý…) tô nổi
const URL_RE = /(https?:\/\/[^\s<>"'）)\]]+|www\.[^\s<>"'）)\]]+|\b(?:bit\.ly|tinyurl\.com|forms\.gle|goo\.gl|t\.me|zalo\.me|drive\.google\.com|docs\.google\.com)\/[^\s<>"'）)\]]+)/gi;
const HI_RE = /(lưu ý|chú ý|quan trọng|bắt buộc|khẩn|gấp|deadline|hạn chót|hạn nộp|chậm nhất|trước \d{1,2}(?:[:h]\d{0,2})?\s*(?:giờ|h)?|nghiêm cấm|không được|cấm|phạt|cảnh cáo|trừ điểm|100%)/gi;
const DT_RE = /(\b\d{1,2}[\/\-.]\d{4}\b|\btháng\s?\d{1,2}\b|\b\d{1,2}[\/\-.]\d{1,2}(?:[\/\-.]\d{2,4})?\b|\b\d{1,2}[:h]\d{2}\b|\b\d{1,2}h\b|\b(?:thứ\s?[2-7]|t[2-7]|chủ nhật|cn|hôm nay|ngày mai)\b)/gi;
const MONEY_RE = /(\b\d{1,3}(?:[.,]\d{3})+\s*(?:đ|vnđ|vnd|đồng)?|\b\d+(?:[.,]\d+)?\s*(?:k|tr|triệu|nghìn|ngàn|đ|đồng)\b)/gi;
function hiText(s) {   // s: văn bản thô (không có link) → HTML đã escape + tô nổi
  let h = esc(s);
  h = h.replace(HI_RE, '<mark class="qw-hi">$1</mark>');
  h = h.replace(MONEY_RE, '<b class="qw-mn">$1</b>');
  h = h.replace(DT_RE, (m) => `<b class="qw-dt">${m}</b>`);
  return h;
}
function richInline(s) {
  let out = "", last = 0;
  for (const m of String(s).matchAll(URL_RE)) {
    let u = m[0].replace(/[.,;:!?]+$/, ""); const i = m.index;
    out += hiText(s.slice(last, i));
    const href = /^https?:/i.test(u) ? u : "https://" + u, show = u.replace(/^https?:\/\/(www\.)?/i, "");
    out += `<a class="qw-a" draggable="false" href="${esc(href)}" target="_blank" rel="noopener" title="${esc(href)}">🔗 ${esc(show.length > 60 ? show.slice(0, 57) + "…" : show)}</a>`;
    last = i + u.length;
  }
  return out + hiText(s.slice(last));
}
function rich(body) {
  return String(body || "").split("\n").map((raw) => {
    const t = raw.trim();
    if (!t) return `<div class="qsp"></div>`;
    const letters = t.replace(/[^A-Za-zÀ-ỹĐđ]/g, "");
    const num = t.match(/^((?:[IVX]{1,4}|\d{1,2}(?:\.\d{1,2})*|[A-ZĐa-z])[.)]|Bước\s*\d+[:.]?|Phần\s*[\dIVX]+[:.]?)\s+/);
    const bul = t.match(/^([-–•*+▪●✔✅☑➤►→👉]\s*)/u);
    const caps = letters.length >= 4 && letters === letters.toUpperCase() && t.length <= 100;
    const head = caps || (t.length <= 90 && /:\s*$/.test(t)) || (num && t.length <= 90 && !/[.;]\s*$/.test(t)) || /^#+\s/.test(t) || /^\*\*.+\*\*$/.test(t);
    const clean = t.replace(/^#+\s*/, "").replace(/^\*\*(.+)\*\*$/, "$1");
    if (head) return `<div class="qh">${richInline(clean)}</div>`;
    // "Nhãn: nội dung" → nhãn in đậm
    const pre = num ? num[0] : bul ? bul[0] : "", rest = t.slice(pre.length);
    const kv = rest.match(/^([^:\n]{2,40}?):\s+(.+)$/);
    const body2 = kv && !/https?$/i.test(kv[1]) ? `<b class="qk">${esc(kv[1])}:</b> ${richInline(kv[2])}` : richInline(rest);
    if (num) return `<div class="ql qn"><b class="qno">${esc(num[1])}</b> ${body2}</div>`;
    if (bul) return `<div class="ql qb">${body2}</div>`;
    return `<div class="ql">${body2}</div>`;
  }).join("");
}
function drawPosts() {
  const el = $("#qwPosts"); if (!el) return;
  const open = L.posts.filter((x) => !x.done), done = L.posts.filter((x) => x.done);
  if (!L.posts.length) { el.innerHTML = `<div class="empty">Chưa có bài triển khai nào. Bấm ＋ Thêm triển khai, hoặc copy nội dung triển khai rồi dán (Ctrl+V) trên trang này.</div>`; return; }
  const card = (x, i, list) => { const pr = PRIO[x.prio] || PRIO[3], same = list.filter((y) => y.prio === x.prio), k = same.indexOf(x);
    // tiêu đề lấy từ dòng đầu → không lặp lại dòng đó trong nội dung
    const shown = x.title && firstLine(x.body) === x.title ? String(x.body).replace(/^\s*[^\n]*\n?/, "").trim() : String(x.body || ""), long = shown.length > 500 || shown.split("\n").length > 9;
    return `<div class="qw-post p${x.prio}${x.done ? " done" : ""}" draggable="${x.done ? "false" : "true"}" data-pid="${x.id}">
      <div class="qw-p-h">${x.done ? "" : `<span class="qw-drag" title="Kéo để đổi vị trí">⠿</span>`}<span class="qw-p-n">${i + 1}</span><button type="button" class="pill ${pr[2]}" data-prio="${x.id}" title="Bấm để đổi mức ưu tiên">${pr[0]} ${pr[1]}</button>
        <b class="qw-p-t">${richInline(x.title || firstLine(x.body).slice(0, 90) || "(không tiêu đề)")}</b>${dlBadge(x)}${x.src === "tg" ? `<span class="tiny muted" title="Gửi từ Telegram #quantrong">📲</span>` : ""}</div>
      ${shown ? `<div class="qw-p-b${long ? " clamp" : ""}">${rich(shown)}</div>${long ? `<button type="button" class="linkish tiny" data-more="${x.id}">Xem thêm ▾</button>` : ""}` : ""}
      ${(x.images || []).length ? `<div class="jb-photos" style="margin-top:6px">${x.images.map((f) => `<span class="jb-th"><a href="${esc(f.url)}" target="_blank" rel="noopener"><img src="https://drive.google.com/thumbnail?id=${encodeURIComponent(f.file_id)}&sz=w300" alt="" loading="lazy"></a></span>`).join("")}</div>` : ""}
      <div class="qw-p-f"><small class="muted">${esc(String(x.updated_by || x.created_by || "").split("@")[0])} · ${when(x.updated_at || x.created_at)}</small><span class="qw-l-act">
        ${!x.done && k > 0 ? `<button type="button" class="btn small ghost" data-pup="${x.id}" title="Lên trên">↑</button>` : ""}${!x.done && k < same.length - 1 ? `<button type="button" class="btn small ghost" data-pdn="${x.id}" title="Xuống dưới">↓</button>` : ""}
        <button type="button" class="btn small ghost" data-pcp="${x.id}" title="Copy nội dung để gửi">📋</button><button type="button" class="btn small ghost" data-pdone="${x.id}" title="${x.done ? "Mở lại" : "Đánh dấu đã xong"}">${x.done ? "↩️" : "✅"}</button>
        <button type="button" class="btn small ghost" data-ped="${x.id}" title="Sửa">✏️</button><button type="button" class="btn small ghost danger" data-pdel="${x.id}" title="Xoá">🗑️</button></span></div></div>`; };
  el.innerHTML = `<div class="qw-posts">${open.map((x, i) => card(x, i, open)).join("") || `<p class="small muted">Không còn bài nào đang triển khai 🎉</p>`}</div>
    ${done.length ? `<button type="button" class="linkish small" data-showdone style="margin-top:8px">${L.showDone ? "▴ Ẩn" : "▾ Xem"} ${done.length} bài đã xong</button>${L.showDone ? `<div class="qw-posts" style="margin-top:6px">${done.map((x, i) => card(x, i, done)).join("")}</div>` : ""}` : ""}`;
}
function syncPosts() {
  clearTimeout(syncPT); const s = $("#qwPSync"); if (s) s.textContent = "☁️ Đang lưu triển khai lên Drive…";
  syncPT = setTimeout(async () => {
    try { await callFn("tasks", { mode: "ql_posts_sync" }); await loadSettings(); drawTop(); }
    catch (e) { const s2 = $("#qwPSync"); if (s2) s2.textContent = "⚠️ Chưa lưu được lên Drive: " + errMsg(e); }
  }, 1500);
}
// Lưu thứ tự: list = danh sách bài theo thứ tự mới (cùng 1 mức ưu tiên hoặc đổi mức khi kéo sang nhóm khác)
async function saveOrder(list) {
  const r = await Promise.all(list.map((y, k) => sb.from("ql_posts").update({ sort: k + 1, prio: y.prio }).eq("id", y.id)));
  const bad = r.find((x) => x.error); if (bad) toast(errMsg(bad.error), 4000);
  await load(); syncPosts();
}
function bindDrag() {
  const box = $("#qwPosts"); if (!box) return;
  box.addEventListener("dragstart", (e) => { const c = e.target.closest?.("[data-pid]"); if (!c) return; dragId = c.dataset.pid; c.classList.add("dragging"); e.dataTransfer.effectAllowed = "move"; });
  box.addEventListener("dragend", () => { dragId = null; box.querySelectorAll(".dragging,.drop-on").forEach((x) => x.classList.remove("dragging", "drop-on")); });
  box.addEventListener("dragover", (e) => { const c = e.target.closest?.("[data-pid]"); if (!dragId || !c || c.classList.contains("done")) return; e.preventDefault(); box.querySelectorAll(".drop-on").forEach((x) => x.classList.remove("drop-on")); c.classList.add("drop-on"); });
  box.addEventListener("drop", async (e) => {
    const c = e.target.closest?.("[data-pid]"); if (!dragId || !c || c.dataset.pid === dragId) return; e.preventDefault();
    const open = L.posts.filter((x) => !x.done), from = open.find((x) => String(x.id) === dragId), to = open.find((x) => String(x.id) === c.dataset.pid); if (!from || !to) return;
    const order = open.filter((x) => x !== from); order.splice(order.indexOf(to), 0, { ...from, prio: to.prio });   // thả lên bài nào → đứng trước bài đó, nhận mức ưu tiên của bài đó
    await saveOrder(order.filter((x) => x.prio === to.prio).concat(from.prio !== to.prio ? open.filter((x) => x.prio === from.prio && x !== from) : []));
  });
}
async function editPost(x = {}) {
  const pending = [], keep = [...(x.images || [])];
  const thumbs = (b) => { const el = b.querySelector("#qpImgs"); if (!el) return;
    el.innerHTML = keep.map((f, i) => `<span class="jb-th"><img src="https://drive.google.com/thumbnail?id=${encodeURIComponent(f.file_id)}&sz=w200" alt=""><button type="button" data-rk="${i}" title="Bỏ ảnh">✕</button></span>`).join("")
      + pending.map((f, i) => `<span class="jb-th new"><img src="${URL.createObjectURL(f)}" alt=""><button type="button" data-rp="${i}" title="Bỏ ảnh">✕</button></span>`).join(""); };
  const add = (b, files) => { for (const f of files) if (/^image\//.test(f.type) && pending.length + keep.length < 12) pending.push(f); thumbs(b); };
  const v = await modal(`<div id="qpWrap"><h3>${x.id ? "✏️ Sửa triển khai" : "📌 Thêm triển khai công việc"}</h3><form onsubmit="return false">
      <label>Nội dung triển khai (dán nguyên văn)<textarea name="body" rows="9" placeholder="Dán nội dung triển khai vào đây (Ctrl+V)… Dán ảnh vào ô này cũng được.">${esc(x.body || "")}</textarea></label>
      <label>Tiêu đề <span class="tiny muted">(trống = lấy dòng đầu)</span><input name="title" value="${esc(x.title || "")}" placeholder="VD: Triển khai trưng bày Tết"></label>
      <div class="row" style="gap:10px;align-items:flex-end"><label style="flex:1">Mức ưu tiên<select name="prio">${[1, 2, 3].map((k) => `<option value="${k}" ${(x.prio || 3) === k ? "selected" : ""}>${PRIO[k][0]} ${PRIO[k][1]}</option>`).join("")}</select></label>
        <label style="flex:1">⏰ Hạn (deadline)<input type="datetime-local" name="dl" value="${esc(toLocal(x.deadline))}"></label></div>
      <label class="chk" style="display:flex;gap:8px;align-items:center;margin-top:6px"><input type="checkbox" name="remind" ${x.remind ? "checked" : ""}> 🔔 Nhắc hằng ngày (Telegram + thông báo) tới khi bấm ✅ xong</label></form>
    <div class="row" style="gap:6px;margin-top:6px"><label class="btn small" for="qpFile">🖼️ Thêm ảnh</label><input type="file" id="qpFile" accept="image/*" multiple hidden><span class="tiny muted">hoặc dán / kéo thả ảnh vào khung · tối đa 12 ảnh</span></div>
    <div class="jb-photos" id="qpImgs" style="margin-top:8px"></div>
    <div class="modal-actions"><button class="btn" type="button" data-v="cancel">Huỷ</button><button class="btn primary" type="button" data-v="submit">💾 Lưu & đồng bộ Drive</button></div></div>`, { onOpen(mb) {
      const b = mb.querySelector("#qpWrap");   // khung mới mỗi lần mở → sự kiện không cộng dồn
      thumbs(b); const ta = b.querySelector("[name=body]"); ta?.focus();
      // D46: dán / gõ nội dung có hạn → tự điền ô ⏰ Hạn + bật 🔔 nhắc (nếu ô hạn còn trống)
      ta?.addEventListener("input", () => { const dl = b.querySelector("[name=dl]"); if (dl && !dl.value) { const d = parseDeadline(ta.value); if (d) { dl.value = d; const rm = b.querySelector("[name=remind]"); if (rm) rm.checked = true; b.querySelector("[name=prio]").value = "1"; } } });
      b.addEventListener("paste", (e) => { const fs = [...(e.clipboardData?.files || [])].filter((f) => /^image\//.test(f.type)); if (fs.length) { e.preventDefault(); add(b, fs); } });
      b.addEventListener("dragover", (e) => e.preventDefault());
      b.addEventListener("drop", (e) => { const fs = [...(e.dataTransfer?.files || [])]; if (fs.length) { e.preventDefault(); add(b, fs); } });
      b.querySelector("#qpFile").onchange = (e) => { add(b, [...e.target.files]); e.target.value = ""; };
      b.addEventListener("click", (e) => { const rk = e.target.closest("[data-rk]"), rp = e.target.closest("[data-rp]"); if (rk) { keep.splice(+rk.dataset.rk, 1); thumbs(b); } if (rp) { pending.splice(+rp.dataset.rp, 1); thumbs(b); } });
    } });
  if (!v) return;
  const body = String(v.body || "").trim(), title = String(v.title || "").trim() || firstLine(body).slice(0, 90), prio = Number(v.prio) || 3;
  if (!body && !pending.length && !keep.length) return toast("Chưa có nội dung hay ảnh", 3000);
  const msg = (t) => { const s = $("#qwPSync"); if (s) s.textContent = t; };
  const imgs = [...keep];
  for (const [i, f] of pending.entries()) {
    try {
      msg(`⏳ Đang tải ảnh ${i + 1}/${pending.length} lên Drive…`);
      const blob = f.size > 400 * 1024 ? await compress(f, 2400, 0.88) : f;
      const name = `trien-khai_${new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 16).replace(/[-:T]/g, "")}_${i + 1}.jpg`;
      const r = await callFn("tasks", { mode: "ql_upload", name, mime: blob.type && blob.type !== "image/png" ? blob.type : "image/jpeg", data: await b64(blob), note: "📌 " + title.slice(0, 120) });
      imgs.push({ file_id: r.file.file_id, url: r.file.url, name: r.file.name });
    } catch (e) { toast(`Ảnh ${i + 1}: ${errMsg(e)}`, 5000); }
  }
  const row = { title, body, prio, images: imgs, deadline: v.dl ? new Date(v.dl + ":00+07:00").toISOString() : null, remind: !!v.remind, updated_by: S.me.email, updated_at: new Date().toISOString() };
  const same = L.posts.filter((y) => !y.done && y.prio === prio && y.id !== x.id);
  const r = x.id ? await sb.from("ql_posts").update(x.prio !== prio ? { ...row, sort: 0 } : row).eq("id", x.id)
    : await sb.from("ql_posts").insert({ ...row, sort: Math.min(0, ...same.map((y) => y.sort || 0)) - 1, created_by: S.me.email });   // bài mới đứng đầu nhóm ưu tiên
  if (r.error) return toast(errMsg(r.error), 4500);
  toast(x.id ? "Đã sửa triển khai" : "Đã thêm triển khai", 2000); await loadSettings(); await load(); syncPosts();
}

async function onClick(e) {
  const fp = (id) => L.posts.find((x) => String(x.id) === id);
  if (e.target.closest("[data-showdone]")) { L.showDone = !L.showDone; return drawPosts(); }
  const mo = e.target.closest("[data-more]"); if (mo) { const b = mo.previousElementSibling; b?.classList.toggle("clamp"); mo.textContent = b?.classList.contains("clamp") ? "Xem thêm ▾" : "Thu gọn ▴"; return; }
  const pr = e.target.closest("[data-prio]"); if (pr) { const x = fp(pr.dataset.prio); const np = x.prio === 1 ? 3 : x.prio - 1; const r = await sb.from("ql_posts").update({ prio: np, sort: 0 }).eq("id", x.id); if (r.error) return toast(errMsg(r.error), 4000); toast(`${PRIO[np][0]} ${PRIO[np][1]}`, 1200); await load(); return syncPosts(); }
  const pu = e.target.closest("[data-pup]"), pdn = e.target.closest("[data-pdn]");
  if (pu || pdn) { const x = fp((pu || pdn).dataset.pup || (pu || pdn).dataset.pdn), same = L.posts.filter((y) => !y.done && y.prio === x.prio), i = same.indexOf(x), j = pu ? i - 1 : i + 1; if (j < 0 || j >= same.length) return;
    const order = [...same]; [order[i], order[j]] = [order[j], order[i]]; return saveOrder(order); }
  const pc = e.target.closest("[data-pcp]"); if (pc) { const x = fp(pc.dataset.pcp); const txt = [x.title && x.title !== firstLine(x.body) ? x.title : "", x.body, ...(x.images || []).map((f) => f.url)].filter(Boolean).join("\n");
    try { await navigator.clipboard.writeText(txt); toast("Đã copy nội dung — dán vào Zalo / Telegram để gửi", 2500); } catch { toast("Không copy được trên trình duyệt này", 3000); } return; }
  const pdo = e.target.closest("[data-pdone]"); if (pdo) { const x = fp(pdo.dataset.pdone); const r = await sb.from("ql_posts").update({ done: !x.done, done_at: x.done ? null : new Date().toISOString(), done_by: x.done ? null : S.me.email, sort: 0, updated_by: S.me.email, updated_at: new Date().toISOString() }).eq("id", x.id); if (r.error) return toast(errMsg(r.error), 4000); toast(x.done ? "Đã mở lại" : "✅ Đã xong", 1500); await load(); return syncPosts(); }
  const pe = e.target.closest("[data-ped]"); if (pe) return editPost(fp(pe.dataset.ped));
  const pdl = e.target.closest("[data-pdel]"); if (pdl) { const x = fp(pdl.dataset.pdel); if (!(await confirmBox("Xoá bài triển khai?", `${x.title || firstLine(x.body)} — ảnh vẫn giữ trong mục 📎 Ảnh & file trên Drive.`, "Xoá", true))) return;
    const r = await sb.from("ql_posts").delete().eq("id", x.id); if (r.error) return toast(errMsg(r.error), 4000); await load(); return syncPosts(); }
  const g = e.target.closest("[data-grp]"); if (g) { L.grp = g.dataset.grp; return drawLinks(); }
  const find = (id) => L.links.find((x) => String(x.id) === id);
  const cp = e.target.closest("[data-cp]"); if (cp) { const x = find(cp.dataset.cp); try { await navigator.clipboard.writeText(x.url); toast("Đã copy link", 1500); } catch { toast(x.url, 4000); } return; }
  const ed = e.target.closest("[data-ed]"); if (ed) return editLink(find(ed.dataset.ed));
  const up = e.target.closest("[data-up]"), dn = e.target.closest("[data-dn]");
  if (up || dn) {
    const x = find((up || dn).dataset.up || (up || dn).dataset.dn), same = L.links.filter((y) => (y.grp || "") === (x.grp || "")), i = same.indexOf(x), j = up ? i - 1 : i + 1; if (j < 0 || j >= same.length) return;
    const order = [...same]; [order[i], order[j]] = [order[j], order[i]];
    await Promise.all(order.map((y, k) => sb.from("ql_links").update({ sort: k + 1 }).eq("id", y.id)));
    await load(); return syncLinks();
  }
  const del = e.target.closest("[data-del]");
  if (del) { const x = find(del.dataset.del); if (!(await confirmBox("Xoá link?", x.title, "Xoá", true))) return; const r = await sb.from("ql_links").delete().eq("id", x.id); if (r.error) return toast(errMsg(r.error), 4000); await load(); return syncLinks(); }
  const fd = e.target.closest("[data-fdel]");
  if (fd) { const f = L.files.find((x) => String(x.id) === fd.dataset.fdel); if (!(await confirmBox("Xoá file?", `${f.name} — chuyển vào thùng rác Google Drive (khôi phục được trong 30 ngày).`, "Xoá", true))) return;
    try { await callFn("tasks", { mode: "ql_delete", id: f.id }); toast("Đã xoá file", 2000); await load(); } catch (x) { toast(errMsg(x), 4000); } }
}
