// 06/12/2026 CV Quản Lý: việc tạo nhanh (có nhắc, lưu vào Kế hoạch) · link/file Drive của QL · ghi chú chung cho QL.
import { esc, vnToday, addDays, dm, dow, modal, confirmBox, toast } from "../../../v2/js/ui.js";
import { sb, S, isManager, errMsg } from "../../../v2/js/store.js";
import { parseDeadline } from "../../../v2/js/quick.js";
import { leftText, occurrences, grpText } from "../../../v2/js/lib-plan.js";

const SRC = "CV Quản Lý";
const pad = (n) => String(n).padStart(2, "0");
const links = (s) => esc(s).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">🔗 ${u.replace(/^https?:\/\/(www\.)?/, "").slice(0, 42)}…</a>`).replace(/\n/g, "<br>");
const atMs = (d, hm) => Date.parse(`${d}T${hm}:00+07:00`);
function defDue() { const n = new Date(Date.now() + 7 * 36e5), d = n.toISOString().slice(0, 10), h = n.getUTCHours(); return h < 16 ? `${d}T17:00` : `${addDays(d, 1)}T08:00`; }

export async function render(view, _p, ctx = {}) {
  if (!isManager()) { view.textContent = "Chỉ quản lý được truy cập."; return; }
  let disposed = false, tab = "quick", T = [], N = [], L = { links: [], files: [] }, prefill = null, dueTouched = false, who = "", P = null;
  view.innerHTML = `<div class="v3-masthead"><div><h1>CV Quản Lý</h1><p>Việc nhanh, tài liệu Drive và ghi chú của quản lý</p></div><div class="v3-actions"><button class="btn" type="button" data-page="qlday">Nhắc việc</button><button class="btn" type="button" data-page="qlwork">Tài liệu triển khai</button></div></div>
    <div class="qlseg" id="cvSeg"><button type="button" class="btn on" data-t="quick">⚡ Việc nhanh</button><button type="button" class="btn" data-t="drive">📎 Drive</button><button type="button" class="btn" data-t="note">📝 Ghi chú</button></div>
    <div id="cvBody"><div class="empty">Đang tải…</div></div>`;
  const body = view.querySelector("#cvBody"), alive = () => !disposed && view.isConnected;
  const stamp = () => ({ updated_by: S.me.email, updated_at: new Date().toISOString() });

  async function load() {
    const [t, n, l, f] = await Promise.allSettled([
      import("../../../v2/js/pages/plan.js").then((m) => m.fetchPlan()),
      sb.from("mplan_item").select("*").eq("kind", "info").order("sort").order("id").limit(300),
      sb.from("ql_links").select("*").order("grp").order("sort").order("id").limit(500),
      sb.from("ql_files").select("*").order("created_at", { ascending: false }).limit(100),
    ]);
    const ok = (r) => (r.status === "fulfilled" && !r.value.error ? r.value.data || [] : null);
    P = t.status === "fulfilled" ? t.value : null; T = P ? P.items.filter((x) => x.kind === "task") : null; N = ok(n); L = { links: ok(l), files: ok(f) };
  }
  const bad = (x) => (x === null ? '<p class="small muted">Không đọc được dữ liệu.</p>' : "");

  function drawQuick() {
    const v = prefill || { title: "", link: "" }, now = Date.now(), today = vnToday();
    const now2 = Date.now(), pics = [...new Set((T || []).map((x) => x.pic).filter(Boolean))].sort();
    const all = P ? occurrences(T.filter((x) => !who || (who === "__me" ? x.src === SRC : x.pic === who)), P.done, addDays(today, -30), addDays(today, 14)) : [];
    const open = all.filter((o) => !o.done && o.d <= addDays(today, 7)).sort((a, b) => a.at - b.at), done = all.filter((o) => o.done && o.d === today).length;
    const cls = (o) => { const x = o.it; return x.status === "blocked" || o.at < now2 ? "bad" : o.d === today || o.at - now2 <= 2 * 36e5 ? "warn" : "info"; };
    body.innerHTML = `<section class="card" style="margin-bottom:12px"><form id="cvF" class="stack">
        <label>Việc cần làm<input id="cvT" maxlength="200" required placeholder="VD: Gọi nhà cung cấp phướn 17h mai" value="${esc(v.title)}"></label>
        <label>Hạn<input id="cvD" type="datetime-local" required value="${esc(v.due || defDue())}"></label>
        <label>Link (nếu có)<input id="cvL" maxlength="500" placeholder="https://…" value="${esc(v.link)}"></label>
        <button class="btn primary" type="submit">＋ Tạo việc (có nhắc tự động)</button>
        <p class="small muted" id="cvHint" style="margin:0">Gõ “17h mai”, “thứ 6”, “10/12” … tool tự điền hạn; sửa lại ở ô Hạn nếu sai.</p></form></section>
      <section><div class="card-h" style="padding:0 2px"><h2>Việc của tôi</h2><span class="small muted">${open.length} chưa xong · ${done} xong hôm nay</span></div>
      <select id="cvW" style="margin:4px 0 8px;width:100%"><option value="">Tất cả người phụ trách</option><option value="__me"${who === "__me" ? " selected" : ""}>Việc tạo nhanh ở đây</option>${pics.map((p) => `<option${who === p ? " selected" : ""}>${esc(p)}</option>`).join("")}</select>
      <div class="qllist" id="cvList">${open.map((o) => { const x = o.it, c = cls(o); return `<div class="qlc ${c}"><div class="qlt"><b>${esc(x.due_hm || "17:00")}</b><small>${dow(o.d)} ${dm(o.d)}</small></div><div class="qlm"><div class="qlh">${esc(x.title)}</div>
        <div class="qltags"><span class="qltag g">${esc(grpText(x.grp))}</span>${x.src ? `<span class="qltag">${esc(x.src)}</span>` : ""}${x.pic ? `<span class="qltag">👤 ${esc(x.pic)}</span>` : ""}${x.link ? `<span class="qltag">${links(x.link)}</span>` : ""}</div><div class="qls"><b>${esc(leftText(o.at))}</b></div></div>
        <div style="display:flex;flex-direction:column;gap:4px"><button class="btn small" type="button" data-done="${x.id}|${o.d}">✔ Xong</button>${x.src === SRC ? `<button class="btn small" type="button" data-del="${x.id}">🗑</button>` : ""}</div></div>`; }).join("") || '<div class="empty">Không có việc nào trong 7 ngày tới.</div>'}</div></section>${bad(T)}`;
    const t = body.querySelector("#cvT"), d = body.querySelector("#cvD");
    d.oninput = () => { dueTouched = true; };
    t.oninput = () => { if (dueTouched) return; const p = parseDeadline(t.value); if (p) { d.value = p; body.querySelector("#cvHint").textContent = "Đã đọc hạn: " + p.slice(8, 10) + "/" + p.slice(5, 7) + " " + p.slice(11) + " — sửa ở ô Hạn nếu sai."; } };
    body.querySelector("#cvF").onsubmit = async (e) => {
      e.preventDefault();
      const title = t.value.trim(), due = d.value; if (!title || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(due)) return toast("Nhập việc và hạn.");
      const r = await sb.from("mplan_item").insert({ kind: "task", grp: "vh", title, detail: "", pic: "", store: "", repeat: "once", due_date: due.slice(0, 10), due_hm: due.slice(11, 16), prio: 2, remind: true, src: SRC, link: body.querySelector("#cvL").value.trim(), created_by: S.me.email, ...stamp() });
      if (r.error) return toast(errMsg(r.error), 4500);
      toast("Đã tạo việc, sẽ được nhắc", 2000); prefill = null; dueTouched = false; await load(); if (alive()) drawQuick();
    };
    body.querySelector("#cvW").onchange = (e) => { who = e.target.value; drawQuick(); };
    body.querySelector("#cvList").onclick = async (e) => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.done) { b.disabled = true; const [id, d] = b.dataset.done.split("|"), it = T.find((x) => String(x.id) === id); const r = !it ? { error: { message: "Không thấy việc" } } : it.repeat === "once" ? await sb.from("mplan_item").update({ status: "done", done_at: new Date().toISOString(), done_by: S.me.email, ...stamp() }).eq("id", id) : await sb.from("mplan_done").upsert({ item_id: it.id, d, note: "", by_email: S.me.email, at: new Date().toISOString() }, { onConflict: "item_id,d" }); if (r.error) return toast(errMsg(r.error), 4500); }
      else if (b.dataset.del) { if (!(await confirmBox("Xoá việc?", "Việc sẽ bị xoá khỏi Kế hoạch.", "Xoá", true))) return; const r = await sb.from("mplan_item").delete().eq("id", b.dataset.del); if (r.error) return toast(errMsg(r.error), 4500); }
      await load(); if (alive()) drawQuick();
    };
  }
  function drawDrive() {
    const groups = new Map(); for (const x of L.links || []) { const g = x.grp || "Khác"; groups.set(g, [...(groups.get(g) || []), x]); }
    body.innerHTML = `<p class="small muted">Link và file QL đã lưu ở “Tài liệu triển khai” (thư mục Drive “Tool Báo Cáo / Công việc”). Bấm <b>＋ Việc</b> để biến thành việc có hạn.</p>
      ${[...groups].map(([g, a]) => `<section class="card" style="margin-bottom:10px"><div class="card-h"><h2>${esc(g)}</h2></div>${a.map((x) => `<div class="qlrow"><div class="t"><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a>${x.note ? `<small>${esc(x.note)}</small>` : ""}</div><button class="btn small" type="button" data-mk="${esc(x.title)}|${esc(x.url)}">＋ Việc</button></div>`).join("")}</section>`).join("") || (L.links ? '<div class="empty">Chưa có link nào.</div>' : "")}
      <section class="card"><div class="card-h"><h2>📎 File gần đây</h2></div>${(L.files || []).slice(0, 30).map((f) => `<div class="qlrow"><div class="t"><a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.name)}</a>${f.note ? `<small>${esc(f.note)}</small>` : ""}</div><button class="btn small" type="button" data-mk="${esc(f.name)}|${esc(f.url)}">＋ Việc</button></div>`).join("") || '<div class="empty">Chưa có file.</div>'}</section>${bad(L.links)}${bad(L.files)}
      <button class="btn block" type="button" data-page="qlwork" style="margin-top:10px">Quản lý link / file ›</button>`;
    body.onclick = (e) => { const b = e.target.closest("[data-mk]"); if (!b) return; const k = b.dataset.mk.lastIndexOf("|"), title = b.dataset.mk.slice(0, k), url = b.dataset.mk.slice(k + 1); prefill = { title: "Xử lý: " + title, link: url, due: defDue() }; dueTouched = false; tab = "quick"; setSeg(); drawQuick(); };
  }
  function drawNote() {
    body.innerHTML = `<button class="btn primary block" type="button" id="cvNew">＋ Thêm ghi chú</button><p class="small muted" style="margin:6px 2px">Ghi chú chung cho các quản lý, nhân viên không thấy. Dùng chung mục “Thông tin cần nhớ” của Kế hoạch.</p>
      <div class="qllist" style="margin-top:8px">${(N || []).map((x) => `<div class="qlc info" data-n="${x.id}"><div class="qlm"><div class="qlh">${esc(x.title)}</div>${x.detail ? `<div class="qlbox">${links(x.detail)}</div>` : ""}${x.link ? `<div class="small">${links(x.link)}</div>` : ""}</div><div style="display:flex;flex-direction:column;gap:4px"><button class="btn small" type="button" data-ed="${x.id}">✏️</button><button class="btn small" type="button" data-rm="${x.id}">🗑</button></div></div>`).join("") || '<div class="empty">Chưa có ghi chú.</div>'}</div>${bad(N)}`;
    const edit = async (x = {}) => {
      const v = await modal(`<h3>${x.id ? "✏️ Sửa ghi chú" : "＋ Ghi chú mới"}</h3><form class="stack"><label>Tiêu đề<input name="title" required maxlength="200" value="${esc(x.title || "")}"></label><label>Nội dung<textarea name="detail" rows="6" maxlength="4000">${esc(x.detail || "")}</textarea></label></form><div class="modal-actions"><button class="btn" type="button" data-v="cancel">Huỷ</button><button class="btn primary" type="button" data-v="submit">💾 Lưu</button></div>`);
      if (!v) return;
      const row = { title: String(v.title || "").trim(), detail: String(v.detail || "").trim() }; if (!row.title) return;
      const r = x.id ? await sb.from("mplan_item").update({ ...row, ...stamp() }).eq("id", x.id) : await sb.from("mplan_item").insert({ ...row, kind: "info", grp: "vh", pic: "", store: "", repeat: "once", prio: 2, remind: false, src: SRC, created_by: S.me.email, ...stamp() });
      if (r.error) return toast(errMsg(r.error), 4500);
      toast("Đã lưu", 1500); await load(); if (alive()) drawNote();
    };
    body.querySelector("#cvNew").onclick = () => edit();
    body.onclick = async (e) => {
      const ed = e.target.closest("[data-ed]"), rm = e.target.closest("[data-rm]");
      if (ed) return edit(N.find((x) => String(x.id) === ed.dataset.ed));
      if (rm) { if (!(await confirmBox("Xoá ghi chú?", "Ghi chú sẽ bị xoá cho mọi quản lý.", "Xoá", true))) return; const r = await sb.from("mplan_item").delete().eq("id", rm.dataset.rm); if (r.error) return toast(errMsg(r.error), 4500); await load(); if (alive()) drawNote(); }
    };
  }
  const setSeg = () => view.querySelectorAll("#cvSeg .btn").forEach((b) => b.classList.toggle("on", b.dataset.t === tab));
  const draw = () => { body.onclick = null; tab === "quick" ? drawQuick() : tab === "drive" ? drawDrive() : drawNote(); };
  view.querySelector("#cvSeg").onclick = (e) => { const b = e.target.closest("[data-t]"); if (!b) return; tab = b.dataset.t; setSeg(); draw(); };
  await load();
  if (!alive()) return () => {};
  draw();
  return () => { disposed = true; };
}
