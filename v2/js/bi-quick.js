// D53 📊 Cập nhật số hằng ngày (QL): 1 nút mở hộp tải ảnh BI → lưu thẳng vào thư mục Drive 00 + AI đọc luôn.
//  • Chọn / kéo thả / dán (Ctrl+V) nhiều ảnh · xem hôm nay đã có loại ảnh nào · mở thẳng thư mục trên Drive
import { $, esc, toast, modal, vnToday } from "./ui.js";
import { sb, callFn, errMsg, isManager, setting } from "./store.js";
import { uploadBi } from "./bi.js";

const KIND = [["store_revenue", "📈", "Doanh thu siêu thị"], ["store_contest", "🏁", "Thi đua siêu thị"], ["staff_card", "👤", "Thẻ nhân viên"]];
const hm = (iso) => new Date(Date.parse(iso) + 7 * 36e5).toISOString().slice(11, 16);

// Ảnh tool đọc được trong ngày hôm nay, gom theo loại
export async function biToday() {
  const { data, error } = await sb.from("bi_files").select("kind,status,processed_at").gte("processed_at", vnToday() + "T00:00:00+07:00").order("processed_at", { ascending: false }).limit(300);
  if (error) throw error;
  const out = { errors: (data || []).filter((r) => r.status === "error").length };
  for (const [k] of KIND) { const l = (data || []).filter((r) => r.kind === k && r.status === "ok"); out[k] = { n: l.length, at: l[0]?.processed_at || null }; }
  return out;
}
const pills = (t) => KIND.map(([k, i, l]) => `<span class="pill ${t[k].n ? "ok" : "warn"}">${i} ${l}: ${t[k].n ? `${t[k].n} ảnh · ${hm(t[k].at)}` : "chưa có"}</span>`).join(" ") + (t.errors ? ` <span class="pill bad">${t.errors} ảnh lỗi</span>` : "");

// Thẻ trên trang Hôm nay / Siêu thị
export async function biQuickCard(el, done) {
  if (!el || !isManager()) return;
  el.innerHTML = `<div class="card bq-card"><div class="bq-h"><div><b>📊 Cập nhật số hôm nay</b><div class="bq-st small muted">Đang xem ảnh đã có…</div></div><button class="btn primary" type="button" data-bq>📤 Tải ảnh lên</button></div></div>`;
  el.querySelector("[data-bq]").onclick = async (e) => { e.stopPropagation(); if (await openBiQuick()) { done?.(); biQuickCard(el, done); } };
  try { const t = await biToday(), st = el.querySelector(".bq-st"); if (st) st.innerHTML = pills(t); }
  catch (x) { const st = el.querySelector(".bq-st"); if (st) st.textContent = errMsg(x); }
}

// Trả về true nếu đã tải ít nhất 1 ảnh
export async function openBiQuick() {
  if (!isManager()) { toast("Chỉ quản lý cập nhật số BI"); return false; }
  let busy = false, sent = 0;
  const url = () => setting("BI_FOLDER", null)?.url || "";
  const html = `<div id="bqWrap"><h3>📊 Cập nhật số hôm nay</h3>
    <div id="bqSt" class="bq-st" style="margin-bottom:10px"></div>
    <label class="bq-drop" id="bqDrop" tabindex="0"><span class="bq-big">📷</span><b>Chọn ảnh chụp app BI</b><span class="small muted">Chọn nhiều ảnh một lần · kéo thả vào đây · hoặc dán bằng Ctrl+V</span><input type="file" id="bqFile" accept="image/*" multiple hidden></label>
    <div id="bqMsg" class="small" style="min-height:1.4em;margin-top:8px"></div><div id="bqRes"></div>
    <p class="tiny muted" style="margin:8px 0 0">Ảnh lưu vào Drive, thư mục <b>00 - Nhập doanh thu và thi đua</b>. Tool đọc số rồi cập nhật ngay.</p>
    <div class="modal-actions"><a class="btn" id="bqLink" target="_blank" rel="noopener" ${url() ? `href="${esc(url())}"` : "hidden"}>📁 Mở thư mục Drive</a><button class="btn" type="button" data-v="cancel">Đóng</button></div></div>`;
  const onPaste = (e) => { const f = [...(e.clipboardData?.files || [])].filter((x) => x.type.startsWith("image/")); if (f.length && $("#bqWrap")) { e.preventDefault(); send(f); } };
  const st = () => biToday().then((t) => { const el = $("#bqSt"); if (el) el.innerHTML = pills(t); }).catch(() => {});
  async function send(files) {
    if (busy) return toast("Đang tải, chờ xong rồi thêm ảnh");
    files = files.filter((f) => f.type.startsWith("image/")).slice(0, 20); if (!files.length) return;
    busy = true; const msg = (t) => { const m = $("#bqMsg"); if (m) m.textContent = t; };
    try {
      const r = await uploadBi(files, msg); sent += r.saved;
      const box = $("#bqRes");
      if (box) box.innerHTML = r.files.map((x) => { const k = KIND.find((z) => z[0] === x.kind); return `<div class="bq-r">${x.error ? "⚠️" : x.hold ? "🔎" : "✅"} <b>${esc(x.name)}</b> <span class="muted">${esc(x.error || (x.hold ? "số nghi sai — xem lại ở trang Siêu thị" : k ? k[2] : "không phải ảnh số BI"))}</span></div>`; }).join("");
      msg(`Xong: đọc được ${r.done}/${files.length} ảnh`); toast(`📤 Đã tải ${r.saved} ảnh lên Drive`); st();
    } catch (x) { msg("⚠️ " + errMsg(x)); }
    busy = false;
  }
  document.addEventListener("paste", onPaste);
  await modal(html, { onOpen(mb) {
    const w = mb.querySelector("#bqWrap"), d = w.querySelector("#bqDrop"), inp = w.querySelector("#bqFile");
    inp.onchange = () => { const f = [...inp.files]; inp.value = ""; send(f); };
    d.ondragover = (e) => { e.preventDefault(); d.classList.add("on"); }; d.ondragleave = () => d.classList.remove("on");
    d.ondrop = (e) => { e.preventDefault(); d.classList.remove("on"); send([...e.dataTransfer.files]); };
    st();
    if (!url()) callFn("bi", { mode: "folder" }).then((r) => { const a = $("#bqLink"); if (a && r.url) { a.href = r.url; a.hidden = false; } }).catch(() => {});
  } });
  document.removeEventListener("paste", onPaste);
  return sent > 0;
}
