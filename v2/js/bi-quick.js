// D53 📊 Cập nhật số hằng ngày (QL): 1 nút mở hộp tải ảnh BI → lưu thẳng vào thư mục Drive 00 + AI đọc luôn.
//  • 4 mục Doanh thu / Thi đua / Nhân viên / Khác, mỗi mục nhiều ảnh (chọn / kéo thả / Ctrl+V) · xem hôm nay đã có loại ảnh nào · mở thẳng thư mục trên Drive
import { $, esc, toast, modal, vnToday, addDays, dm } from "./ui.js";
import { sb, callFn, errMsg, isManager, setting, visibleStaff } from "./store.js";
import { doneDay, uploadBi } from "./bi.js";

const KIND = [["store_revenue", "📈", "Doanh thu siêu thị"], ["store_contest", "🏁", "Thi đua siêu thị"], ["staff_card", "👤", "Thẻ nhân viên"]];
const hm = (iso) => new Date(Date.parse(iso) + 7 * 36e5).toISOString().slice(11, 16);

// Ảnh tool đọc được trong ngày hôm nay, gom theo loại
export async function biToday() {
  const { data, error } = await sb.from("bi_files").select("kind,status,data_through,processed_at").gte("processed_at", vnToday() + "T00:00:00+07:00").order("processed_at", { ascending: false }).limit(300);
  if (error) throw error;
  const out = { errors: (data || []).filter((r) => r.status === "error").length };
  for (const [k] of KIND) { const l = (data || []).filter((r) => r.kind === k && r.status === "ok"); out[k] = { n: l.length, at: l[0]?.processed_at || null, thr: l.map((r) => r.data_through || "").sort().pop() || null }; }
  const c = out.staff_card; c.old = !!c.thr && c.thr < addDays(vnToday(), -1);   // ảnh úp hôm nay nhưng BI chưa lên số hôm qua
  return out;
}
export const pills = (t) => KIND.map(([k, i, l]) => `<span class="pill ${t[k].n && !t[k].old ? "ok" : "warn"}">${i} ${l}: ${t[k].n ? `${t[k].n} ảnh · ${hm(t[k].at)}${t[k].old ? ` · số mới tới ${dm(t[k].thr)}` : ""}` : "chưa có"}</span>`).join(" ") + (t.errors ? ` <span class="pill bad">${t.errors} ảnh lỗi</span>` : "");

// D63 ✅ Bảng kiểm mỗi sáng: số đến hết HÔM QUA đã vào đủ chưa, ảnh nào lỗi / bị giữ, NV nào thiếu thẻ
// late: hôm nay đã úp thẻ, tool đọc được, nhưng số in trên thẻ chưa tới hôm qua (BI lên số thẻ NV trễ) → khác với chưa úp ảnh
export function biCheck(rows, staff, yesterday) {
  const from = Date.parse(addDays(yesterday, 1) + "T00:00:00+07:00");
  const okRows = rows.filter((r) => r.status === "ok" && !r.data?._check?.hold);
  const has = (f) => okRows.some((r) => ((r.kind === "store_contest" ? doneDay(r.data_through, r.captured_at) : r.data_through) || "") >= yesterday && f(r));
  const stores = [["TGD", "TGDĐ"], ["AAR", "Topzone"]];
  const rev = stores.map(([c, l]) => [l, has((r) => r.kind === "store_revenue" && r.channel === c)]);
  const con = stores.map(([c, l]) => [l, has((r) => r.kind === "store_contest" && r.channel === c && (r.data?.programs || []).length > 0)]);
  const nv = staff.filter((s) => s.dept === "TGDĐ" || s.dept === "Topzone");
  const lack = nv.filter((s) => !has((r) => r.kind === "staff_card" && r.staff_id === s.id));
  const thr = (s) => okRows.filter((r) => r.kind === "staff_card" && r.staff_id === s.id && r.data_through && Date.parse(r.processed_at) >= from).map((r) => r.data_through).sort().pop();
  const late = lack.map((s) => ({ name: s.name, thr: thr(s) })).filter((x) => x.thr), missing = lack.filter((s) => !thr(s)).map((s) => s.name);
  return { rev, con, total: nv.length, missing, late, errors: rows.filter((r) => r.status === "error").length, held: rows.filter((r) => r.status === "ok" && r.data?._check?.hold).length };
}
export async function loadCheck() {
  const { data, error } = await sb.from("bi_files").select("kind,status,channel,staff_id,data_through,captured_at,processed_at,data").gte("processed_at", new Date(Date.now() - 3 * 864e5).toISOString()).order("processed_at", { ascending: false }).limit(500);
  if (error) throw error;
  return biCheck(data || [], visibleStaff(), addDays(vnToday(), -1));
}
export function checkHtml(c) {
  const line = (label, list) => `<div><b>${label}:</b> ${list.map(([l, ok]) => `<span class="pill ${ok ? "ok" : "warn"}">${ok ? "✅" : "⚠️ thiếu"} ${l}</span>`).join(" ")}</div>`;
  const yest = addDays(vnToday(), -1), lack = c.missing.length + c.late.length, days = [...new Set(c.late.map((x) => x.thr))].sort();
  return `<div class="small" style="margin-top:8px;display:grid;gap:4px"><div class="tiny muted">Bảng kiểm: số đến hết ${dm(yest)}</div>
    ${line("📈 Doanh thu", c.rev)}${line("🏁 Thi đua", c.con)}
    <div><b>👤 Thẻ NV:</b> <span class="pill ${lack ? "warn" : "ok"}">${c.total - lack}/${c.total}</span>${c.missing.length ? ` <span class="muted">chưa có số: ${esc(c.missing.join(", "))}</span>` : ""}</div>
    ${days.map((d) => { const l = c.late.filter((x) => x.thr === d); return `<div>⏳ <b>Đã đọc ${l.length} thẻ, nhưng số trên thẻ mới tới ${dm(d)}</b> <span class="muted">(${esc(l.map((x) => x.name).join(", "))}). Lúc chụp, BI chưa lên số ${dm(yest)}: mở lại BI, thẻ ghi tới ${dm(yest)} thì chụp và úp lại.</span></div>`; }).join("")}
    ${c.errors || c.held ? `<div><span class="pill bad">${c.errors ? `${c.errors} ảnh lỗi` : ""}${c.errors && c.held ? " · " : ""}${c.held ? `${c.held} ảnh số nghi sai` : ""}</span> <a href="#store" class="linkish">xem ở Siêu thị</a></div>` : ""}</div>`;
}

// Thẻ trên trang Hôm nay / Siêu thị
export async function biQuickCard(el, done) {
  if (!el || !isManager()) return;
  el.innerHTML = `<div class="card bq-card"><div class="bq-h"><div><b>📊 Cập nhật số hôm nay</b><div class="bq-st small muted">Đang xem ảnh đã có…</div></div><button class="btn primary" type="button" data-bq>📤 Tải ảnh lên</button></div><div class="bq-ck"></div></div>`;
  el.querySelector("[data-bq]").onclick = async (e) => { e.stopPropagation(); if (await openBiQuick()) { done?.(); biQuickCard(el, done); } };
  try { const t = await biToday(), st = el.querySelector(".bq-st"); if (st) st.innerHTML = pills(t); }
  catch (x) { const st = el.querySelector(".bq-st"); if (st) st.textContent = errMsg(x); }
  try { const c = await loadCheck(), box = el.querySelector(".bq-ck"); if (box) box.innerHTML = checkHtml(c); } catch { /* không có bảng kiểm thì thôi */ }
}

// D54: 4 mục, mỗi mục nhiều ảnh — chọn mục nào thì AI chỉ đọc đúng loại đó (nhanh hơn); Khác = tool tự nhận
const BOX = [["store_revenue", "📈", "Doanh thu", "Màn hình Doanh thu hợp nhất"], ["store_contest", "🏁", "Thi đua", "Bảng BC Thi đua lũy kế"], ["staff_card", "👤", "Nhân viên", "Thẻ từng nhân viên"], ["", "🗂️", "Khác", "Không rõ loại — tool tự nhận"]];
const MAX = 20;
const boxName = (k) => BOX.find((b) => b[0] === k)?.[2] || "Khác";

// Trả về true nếu đã tải ít nhất 1 ảnh
export async function openBiQuick({ onSent } = {}) {   // onSent: gọi ngay khi 1 lượt tải ảnh xong (trang phía sau cập nhật số)
  if (!isManager()) { toast("Chỉ quản lý cập nhật số BI"); return false; }
  let busy = false, sent = 0, active = 0, today = null;
  const Q = BOX.map(() => []), R = BOX.map(() => []), thumb = new Map();   // ảnh chờ tải · kết quả · ảnh thu nhỏ
  const url = () => setting("BI_FOLDER", null)?.url || "", total = () => Q.reduce((a, l) => a + l.length, 0);
  const pic = (f) => { if (!thumb.has(f)) thumb.set(f, URL.createObjectURL(f)); return thumb.get(f); };
  const html = `<div id="bqWrap"><h3>📊 Cập nhật số hôm nay</h3>
    <p class="small muted" style="margin:-4px 0 10px">Bấm từng mục để chọn ảnh (chọn được nhiều ảnh), rồi bấm Tải lên.</p>
    <div class="bq-grid" id="bqGrid">${BOX.map((b, i) => `<div class="bq-box" data-box="${i}"></div>`).join("")}</div>
    <div id="bqMsg" class="small" style="min-height:1.4em;margin-top:8px"></div>
    <div class="modal-actions"><button class="btn" type="button" data-v="phone">📱 Gõ lưng iPhone</button><a class="btn" id="bqLink" target="_blank" rel="noopener" ${url() ? `href="${esc(url())}"` : "hidden"}>📁 Thư mục Drive</a><button class="btn" type="button" data-v="cancel">Đóng</button><button class="btn primary" type="button" id="bqSend" disabled>📤 Tải lên</button></div></div>`;
  const resTxt = (x, want) => x.error ? x.error : x.dup ? "ảnh này đã đọc trước đó" : x.kind === "other" ? "đã lưu Drive, không thấy số BI" : `${x.hold ? "số nghi sai, xem lại ở trang Siêu thị" : "đã đọc"}${want && x.kind !== want ? ` · đây là ảnh ${boxName(x.kind)}, tool đã ghi đúng mục` : want ? "" : ` · ${boxName(x.kind)}`}`;
  function draw() {
    const g = $("#bqGrid"); if (!g) return;
    g.querySelectorAll(".bq-box").forEach((el, i) => {
      const [k, ic, name, sub] = BOX[i], t = k && today ? today[k] : null;
      el.classList.toggle("on", i === active);
      el.innerHTML = `<label class="bq-pick"><span class="bq-ic">${ic}</span><span class="bq-nm"><b>${name}</b><small>${esc(sub)}</small></span><span class="btn small">＋ Ảnh</span><input type="file" accept="image/*" multiple hidden data-in="${i}" ${busy ? "disabled" : ""}></label>
        ${t ? `<span class="pill ${t.n ? "ok" : "warn"}">${t.n ? `Hôm nay: ${t.n} ảnh · ${hm(t.at)}` : "Hôm nay chưa có"}</span>` : ""}
        ${Q[i].length ? `<div class="bq-th">${Q[i].map((f, n) => `<span><img src="${pic(f)}" alt="">${busy ? "" : `<button type="button" data-rm="${i}:${n}" aria-label="Bỏ ảnh">✕</button>`}</span>`).join("")}</div>` : ""}
        ${R[i].map((x) => `<div class="bq-r">${x.error ? "⚠️" : x.hold ? "🔎" : "✅"} ${esc(x.src?.name || x.name)} <span class="muted">— ${esc(resTxt(x, k))}</span></div>`).join("")}`;
    });
    const b = $("#bqSend"); if (b) { b.disabled = busy || !total(); b.textContent = busy ? "⏳ Đang tải…" : total() ? `📤 Tải lên ${total()} ảnh` : "📤 Tải lên"; }
  }
  function add(i, files) {
    if (busy) return toast("Đang tải, chờ xong rồi thêm ảnh");
    const ok = files.filter((f) => f.type.startsWith("image/")), room = MAX - Q[i].length;
    if (ok.length > room) toast(`Mỗi mục tối đa ${MAX} ảnh một lần`);
    Q[i].push(...ok.slice(0, room)); active = i; draw();
  }
  const st = () => biToday().then((t) => { today = t; draw(); }).catch(() => {});
  async function send() {
    if (busy || !total()) return;
    busy = true; const msg = (t) => { const m = $("#bqMsg"); if (m) m.textContent = t; };
    const flat = Q.flatMap((l, i) => l.map((f) => [f, i])), where = new Map(flat);
    R.forEach((l) => { l.length = 0; }); draw();
    try {
      const r = await uploadBi(flat.map((x) => x[0]), msg, (f) => BOX[where.get(f)][0]); sent += r.saved;
      Q.forEach((l) => { l.length = 0; });
      for (const x of r.files) { const i = where.get(x.src) ?? 3; R[i].push(x); if (x.lost || x.saved === false) Q[i].push(x.src); }   // chưa lưu được → giữ lại để bấm tải lại
      msg(`Xong: lưu Drive ${r.saved}/${flat.length} ảnh · đọc được ${r.done}${total() ? ` · còn ${total()} ảnh chưa tải được, bấm Tải lên lần nữa` : ""}`); toast(`📤 Đã tải ${r.saved} ảnh lên Drive`);
      if (r.done || r.saved) try { onSent?.(r); } catch { /* trang phía sau tự lo */ }
    } catch (x) { msg("⚠️ " + errMsg(x)); }
    busy = false; draw(); st();
  }
  const onPaste = (e) => { const f = [...(e.clipboardData?.files || [])].filter((x) => x.type.startsWith("image/")); if (f.length && $("#bqWrap")) { e.preventDefault(); add(active, f); } };
  document.addEventListener("paste", onPaste);
  const act = await modal(html, { onOpen(mb) {
    const w = mb.querySelector("#bqWrap"), g = w.querySelector("#bqGrid"), boxOf = (e) => e.target.closest("[data-box]");
    g.addEventListener("change", (e) => { const i = e.target.dataset?.in; if (i !== undefined) add(Number(i), [...e.target.files]); });
    g.addEventListener("click", (e) => {
      const rm = e.target.closest("[data-rm]");
      if (rm) { const [i, n] = rm.dataset.rm.split(":").map(Number); Q[i].splice(n, 1); draw(); return; }
      const b = boxOf(e); if (b) { active = Number(b.dataset.box); g.querySelectorAll(".bq-box").forEach((x) => x.classList.toggle("on", x === b)); }
    });
    g.addEventListener("dragover", (e) => { if (boxOf(e)) e.preventDefault(); });
    g.addEventListener("drop", (e) => { const b = boxOf(e); if (!b) return; e.preventDefault(); add(Number(b.dataset.box), [...e.dataTransfer.files]); });
    w.querySelector("#bqSend").onclick = send;
    draw(); st();
    if (!url()) callFn("bi", { mode: "folder" }).then((r) => { const a = $("#bqLink"); if (a && r.url) { a.href = r.url; a.hidden = false; } }).catch(() => {});
  } });
  document.removeEventListener("paste", onPaste);
  thumb.forEach((u) => URL.revokeObjectURL(u));
  if (act === "phone") try { await (await import("./bi-phone.js")).openBiPhone(); } catch (x) { toast(errMsg(x)); }   // D152
  return sent > 0;
}
