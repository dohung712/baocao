// D44 🗂️ Công việc (01/12/2026, chủ quản yêu cầu) — trang riêng của QL:
//  • 🔗 Link quan trọng phục vụ công việc: thêm / sửa / xoá / sắp xếp, chia nhóm, tìm nhanh (bảng ql_links)
//  • 📎 Ảnh & file: dán (Ctrl+V / giữ → Dán), kéo thả, chọn file → Google Drive "Tool Báo Cáo / Công việc" (bảng ql_files)
//  • Đồng bộ Drive: mọi file nằm trong thư mục đó; danh sách link được ghi thành "Link công việc.html" cùng thư mục (tự cập nhật khi đổi link)
import { $, esc, toast, confirmBox, modal } from "../ui.js";
import { sb, S, callFn, setting, loadSettings, isManager, errMsg } from "../store.js";
import { compress } from "../photos.js";

let L = { links: [], files: [], q: "", grp: "" }, VIEW = null, syncT = null, pasteBound = null;
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const isUrl = (s) => /^https?:\/\/\S+$/i.test(String(s || "").trim());
const kb = (n) => (!n ? "" : n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
const when = (iso) => { const d = new Date(Date.parse(iso) + 7 * 36e5).toISOString(); return `${d.slice(11, 16)} ${d.slice(8, 10)}/${d.slice(5, 7)}`; };
const ICON = (m, n) => /^image\//.test(m) ? "🖼️" : /pdf/.test(m) || /\.pdf$/i.test(n) ? "📕" : /sheet|excel|csv/.test(m) || /\.(xlsx?|csv)$/i.test(n) ? "📊" : /word|document/.test(m) || /\.docx?$/i.test(n) ? "📝" : /presentation|powerpoint/.test(m) || /\.pptx?$/i.test(n) ? "📽️" : /zip|rar|7z/.test(m) || /\.(zip|rar|7z)$/i.test(n) ? "🗜️" : /video/.test(m) ? "🎬" : "📄";
const b64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = () => rej(new Error("Không đọc được file")); r.readAsDataURL(blob); });

export async function render(view) {
  VIEW = view;
  if (!isManager()) { view.innerHTML = `<div class="empty">Trang này chỉ dành cho quản lý.</div>`; return; }
  view.innerHTML = `<div class="page-h"><div><h1>🗂️ Công việc</h1><p>Link quan trọng + ảnh, file công việc của QL · tất cả lưu trên Google Drive “Tool Báo Cáo / Công việc”</p></div>
      <div class="row" id="qwTop"></div></div>
    <div class="card" style="margin-bottom:14px"><div class="card-h"><h3>🔗 Link quan trọng</h3><button class="btn small primary" type="button" id="qwAdd">＋ Thêm link</button></div>
      <div class="row" style="gap:6px;margin-bottom:8px"><input id="qwQ" type="search" placeholder="🔎 Tìm link (tên, ghi chú, nhóm)" style="flex:1;min-width:160px"><div class="chips" id="qwGrps"></div></div>
      <div id="qwLinks"><div class="empty">Đang tải…</div></div><p class="tiny muted" id="qwSync" style="margin:8px 0 0"></p></div>
    <div class="card"><div class="card-h"><h3>📎 Ảnh & file</h3><label class="btn small primary" for="qwFile">📁 Chọn file</label><input type="file" id="qwFile" multiple hidden></div>
      <div class="qw-drop" id="qwDrop" tabindex="0"><b>📋 Dán ảnh / file vào đây</b><span class="small muted">Máy tính: Ctrl+V hoặc kéo thả · Điện thoại: chạm giữ ô này → Dán, hoặc bấm 📁 Chọn file · tối đa 10MB / file</span><span class="small" id="qwMsg"></span></div>
      <div id="qwFiles" style="margin-top:10px"></div></div>`;
  $("#qwAdd").onclick = () => editLink();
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
    const t = e.target, typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA") && t.id !== "qwDrop";
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) { e.preventDefault(); return upload(files); }
    const txt = e.clipboardData?.getData("text") || "";
    if (!typing && isUrl(txt)) { e.preventDefault(); return editLink({ url: txt.trim() }); }
    if (t === drop || drop.contains(t)) e.preventDefault();
  };
  document.addEventListener("paste", pasteBound);
  VIEW.onclick = onClick;
  await load();
  return () => { document.removeEventListener("paste", pasteBound); clearTimeout(syncT); };
}

async function load() {
  const [l, f] = await Promise.all([sb.from("ql_links").select("*").order("grp").order("sort").order("id"), sb.from("ql_files").select("*").order("created_at", { ascending: false }).limit(300)]);
  if (l.error || f.error) { $("#qwLinks").innerHTML = `<div class="banner bad"><div>${esc(errMsg(l.error || f.error))}</div></div>`; return; }
  L.links = l.data || []; L.files = f.data || [];
  drawTop(); drawLinks(); drawFiles();
}
function drawTop() {
  const fo = setting("QL_WORK_FOLDER", null), lf = setting("QL_LINKS_FILE", null);
  $("#qwTop").innerHTML = `${fo?.url ? `<a class="btn small" href="${esc(fo.url)}" target="_blank" rel="noopener">📁 Thư mục Drive</a>` : ""}${lf?.url ? `<a class="btn small ghost" href="${esc(lf.url)}" target="_blank" rel="noopener">📄 File link trên Drive</a>` : ""}`;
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
      <span class="qw-l-act"><button type="button" class="btn small ghost" data-cp="${x.id}" title="Copy link">📋</button>${i > 0 ? `<button type="button" class="btn small ghost" data-up="${x.id}" title="Lên trên">↑</button>` : ""}<button type="button" class="btn small ghost" data-ed="${x.id}" title="Sửa">✏️</button><button type="button" class="btn small ghost danger" data-del="${x.id}" title="Xoá">🗑️</button></span></div>`).join("")}</div>`).join("");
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

async function onClick(e) {
  const g = e.target.closest("[data-grp]"); if (g) { L.grp = g.dataset.grp; return drawLinks(); }
  const find = (id) => L.links.find((x) => String(x.id) === id);
  const cp = e.target.closest("[data-cp]"); if (cp) { const x = find(cp.dataset.cp); try { await navigator.clipboard.writeText(x.url); toast("Đã copy link", 1500); } catch { toast(x.url, 4000); } return; }
  const ed = e.target.closest("[data-ed]"); if (ed) return editLink(find(ed.dataset.ed));
  const up = e.target.closest("[data-up]");
  if (up) {
    const x = find(up.dataset.up), same = L.links.filter((y) => (y.grp || "") === (x.grp || "")), i = same.indexOf(x); if (i < 1) return;
    const order = [...same]; [order[i - 1], order[i]] = [order[i], order[i - 1]];
    await Promise.all(order.map((y, k) => sb.from("ql_links").update({ sort: k + 1 }).eq("id", y.id)));
    await load(); return syncLinks();
  }
  const del = e.target.closest("[data-del]");
  if (del) { const x = find(del.dataset.del); if (!(await confirmBox("Xoá link?", x.title, "Xoá", true))) return; const r = await sb.from("ql_links").delete().eq("id", x.id); if (r.error) return toast(errMsg(r.error), 4000); await load(); return syncLinks(); }
  const fd = e.target.closest("[data-fdel]");
  if (fd) { const f = L.files.find((x) => String(x.id) === fd.dataset.fdel); if (!(await confirmBox("Xoá file?", `${f.name} — chuyển vào thùng rác Google Drive (khôi phục được trong 30 ngày).`, "Xoá", true))) return;
    try { await callFn("tasks", { mode: "ql_delete", id: f.id }); toast("Đã xoá file", 2000); await load(); } catch (x) { toast(errMsg(x), 4000); } }
}
