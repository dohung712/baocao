// 06/12/2026 Mẫu C (làm lại): Nhắc việc cho QL — việc có màu theo tình trạng, nhãn nguồn, giờ + còn/quá bao lâu, thẻ ngày kèm số việc, bấm vào xem chi tiết / cập nhật.
import { esc, vnToday, addDays, dm, dmy, dow, modal, toast, copyText } from "../../../v2/js/ui.js";
import { sb, S, isManager, visibleStaff, errMsg } from "../../../v2/js/store.js";
import { occurrences, buckets, leftText, GROUPS, STATUS, storeText, repeatText } from "../../../v2/js/lib-plan.js";
import { stateOf } from "../../../v2/js/jobs-common.js";

const start = (d) => new Date(d + "T00:00:00+07:00").toISOString();
const hm = (ms) => new Date(ms + 7 * 36e5).toISOString().slice(11, 16);
const dayOf = (ms) => new Date(ms + 7 * 36e5).toISOString().slice(0, 10);
const grp = (g) => (GROUPS.find((x) => x[0] === g) || [g, g])[1];
const links = (s) => esc(s).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">🔗 ${u.replace(/^https?:\/\/(www\.)?/, "").slice(0, 40)}…</a>`);
const diffDays = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);
// Tình trạng → màu: bad đỏ (quá hạn) · warn cam (hôm nay / sắp hạn) · info xanh dương (sắp tới) · ok xanh lá (xong) · mute xám
const ST = { over: ["bad", "Quá hạn"], soon: ["warn", "Sắp hạn"], today: ["warn", "Hôm nay"], later: ["info", "Sắp tới"], done: ["ok", "Xong"], blocked: ["bad", "Vướng"], late: ["warn", "Nộp trễ"], miss: ["mute", "Bỏ lỡ"] };

// 08/12/2026: opt.embed = nhúng vào 🏠 Hôm nay (không có tiêu đề riêng)
// D124: "Quá hạn" chỉ đếm việc CÒN LÀM ĐƯỢC; việc đã khoá (bỏ lỡ) vào mục lịch sử. opt.lite = bản gọn: 4 ô đếm làm nút chọn, hiện 5 việc đầu
export async function render(view, _p, ctx = {}, opt = {}) {
  if (!isManager()) { view.textContent = "Chỉ quản lý được truy cập."; return; }
  const today = vnToday(); let disposed = false, tab = "today", pick = addDays(today, 1), P = null, J = null, jobErr = false, full = false;
  const LITE = opt.lite ? 5 : 0;
  view.innerHTML = `${opt.embed ? "" : `<div class="v3-masthead"><div><h1>Nhắc việc</h1><p>Việc trong ngày, nguồn và giờ hạn</p></div><div class="v3-actions"><button class="btn" type="button" data-page="plan">Kế hoạch đầy đủ</button><button class="btn" type="button" data-page="jobs">Giao việc</button></div></div>`}
    <div id="qdSum" class="qlsum"></div>
    <div class="qlseg" id="qdSeg"${LITE ? " hidden" : ""}><button type="button" class="btn on" data-m="today">Hôm nay</button><button type="button" class="btn" data-m="over">Quá hạn</button><button type="button" class="btn" data-m="next">Sắp tới</button></div>
    <div id="qdBody"><div class="empty">Đang tải…</div></div>`;
  const body = view.querySelector("#qdBody"), alive = () => !disposed && view.isConnected;
  const name = (id) => (S.allStaff || S.staff || []).find((s) => String(s.id) === String(id))?.name || id;
  const scope = new Set(visibleStaff().map((s) => String(s.id)));

  async function load() {
    const [pl, jb] = await Promise.allSettled([
      import("../../../v2/js/pages/plan.js").then((m) => m.fetchPlan()),
      sb.from("jobs").select("id,staff_id,title,due_at,status,late_min,excused").gte("due_at", start(addDays(today, -2))).lt("due_at", start(addDays(today, 8))).order("due_at").limit(2000),
    ]);
    P = pl.status === "fulfilled" ? pl.value : null;
    J = jb.status === "fulfilled" && !jb.value.error ? (jb.value.data || []) : null; jobErr = J === null;
  }
  function mapPlan(o, now = Date.now()) {
    const it = o.it, blocked = it.repeat === "once" && it.status === "blocked";
    const st = o.done ? "done" : blocked ? "blocked" : o.at < now ? "over" : o.at - now <= 2 * 36e5 ? "soon" : o.d === today ? "today" : "later";
    let step = "";
    if (it.repeat === "daily" && it.start_date && it.due_date) step = `Ngày ${diffDays(it.start_date, o.d) + 1}/${diffDays(it.start_date, it.due_date) + 1} (${dm(it.start_date)}–${dm(it.due_date)})`;
    return { kind: "plan", it, o, at: o.at, d: o.d, st, title: it.title, tags: [grp(it.grp), "Kế hoạch QL", ...(it.src ? [it.src] : [])], who: [it.pic, it.store && "[" + it.store + "]"].filter(Boolean).join(" "), step };
  }
  // Việc quá hạn: gồm cả việc 1 lần trễ hơn 2 ngày (buckets) để không sót
  function overdue() {
    const base = items(addDays(today, -2), today).filter((x) => x.st === "over" || x.st === "blocked");
    if (!P) return base;
    const seen = new Set(base.filter((x) => x.kind === "plan").map((x) => x.it.id + "|" + x.d));
    const extra = buckets(P.items.filter((i) => i.kind === "task"), P.done, today).over.filter((o) => !seen.has(o.it.id + "|" + o.d)).map((o) => mapPlan(o));
    return [...base, ...extra].sort((a, b) => a.at - b.at);
  }
  // Gom việc Kế hoạch + Giao việc thành 1 danh sách thống nhất
  function items(from, to) {
    const now = Date.now(), out = [];
    if (P) for (const o of occurrences(P.items.filter((i) => i.kind === "task"), P.done, from, to)) out.push(mapPlan(o, now));
    for (const j of J || []) {
      if (j.excused || !scope.has(String(j.staff_id))) continue;
      const at = Date.parse(j.due_at), d = dayOf(at); if (d < from || d > to) continue;
      const s = stateOf(j, now), st = { done: "done", late: "late", missed: "miss", over: "over", soon: "soon", todo: d === today ? "today" : "later" }[s] || "later";
      out.push({ kind: "job", j, at, d, st, title: j.title, tags: ["Nhân viên", "Giao việc NV"], who: name(j.staff_id), step: "" });
    }
    return out.sort((a, b) => a.at - b.at);
  }
  const timeText = (x) => x.st === "done" || x.st === "late" ? "đã xong" : x.st === "miss" ? "đã khoá, không nộp được nữa" : leftText(x.at);
  const card = (x, withDate) => {
    const c = ST[x.st] || ["mute", ""];
    return `<div class="qlc ${c[0]}" data-open="${x.kind}|${x.kind === "plan" ? x.it.id : x.kind === "grp" ? encodeURIComponent(x.key) : x.j.id}|${x.d}"><div class="qlt"><b>${hm(x.at)}</b>${withDate ? `<small>${dow(x.d)} ${dm(x.d)}</small>` : ""}</div>
      <div class="qlm"><div class="qlh">${esc(x.title)}</div><div class="qltags">${x.tags.map((t, i) => `<span class="qltag${i === 0 ? " g" : ""}">${esc(t)}</span>`).join("")}</div>
      <div class="qls">${x.who ? esc(x.who) + " · " : ""}<b>${esc(timeText(x))}</b>${x.step ? " · " + esc(x.step) : ""}</div></div><span class="pill ${c[0]}">${esc(c[1])}</span></div>`;
  };
  // 08/12/2026: gộp việc giao NV cùng tên + cùng giờ thành 1 dòng ("5/7 người xong · còn: …"); việc đã xong xuống cuối, thu gọn
  const RANK = { over: 0, blocked: 1, soon: 2, today: 3, later: 4, miss: 5, late: 6, done: 7 };
  const isDone = (x) => x.st === "done" || x.st === "late" || x.st === "miss";   // không còn gì để làm
  function group(list) {
    const out = [], m = new Map();
    for (const x of list) {
      if (x.kind !== "job") { out.push(x); continue; }
      const k = x.d + "|" + hm(x.at) + "|" + x.title;
      let g = m.get(k);
      if (!g) { g = { kind: "grp", key: k, d: x.d, at: x.at, title: x.title, tags: x.tags, list: [] }; m.set(k, g); out.push(g); }
      g.list.push(x);
    }
    for (const g of m.values()) {
      const open = g.list.filter((x) => !isDone(x));
      const miss = g.list.filter((x) => x.st === "miss");
      g.st = open.length ? open.reduce((a, x) => (RANK[x.st] < RANK[a] ? x.st : a), "later") : miss.length ? "miss" : g.list.some((x) => x.st === "late") ? "late" : "done";
      g.who = `${g.list.length - open.length - miss.length}/${g.list.length} người xong` + (open.length ? " · còn: " + open.map((x) => x.who).join(", ") : "") + (miss.length ? " · bỏ lỡ: " + miss.map((x) => x.who).join(", ") : "");
      if (g.list.length === 1) Object.assign(g, { who: g.list[0].who });
    }
    return out;
  }
  function listHtml(list, withDate) {
    const g = group(list), todo = g.filter((x) => !isDone(x)), done = g.filter(isDone);
    if (LITE) {
      const l = tab === "done" ? done : todo, show = full ? l : l.slice(0, LITE);
      return `<div class="qllist">${show.map((x) => card(x, withDate)).join("") || `<div class="hn-none">${tab === "done" ? "Chưa có việc nào xong." : "Không còn việc chưa xong."}</div>`}</div>
        ${l.length > LITE ? `<button type="button" class="hn-link" data-full>${full ? "Thu gọn" : `Xem thêm ${l.length - LITE} việc`}</button>` : ""}`;
    }
    return `<div class="qllist">${todo.map((x) => card(x, withDate)).join("") || '<div class="empty">Không còn việc chưa xong.</div>'}</div>
      ${done.length ? `<details class="qldone"><summary>✅ Đã xong ${done.length} việc · bấm để xem</summary><div class="qllist" style="margin-top:8px">${done.map((x) => card(x, withDate)).join("")}</div></details>` : ""}`;
  }
  // D124: việc NV đã bỏ lỡ 3 ngày gần nhất (không nộp được nữa) — chỉ để xem lại
  function missedHtml() {
    const l = items(addDays(today, -2), today).filter((x) => x.st === "miss"); if (!l.length) return "";
    const by = new Map(); for (const x of l) by.set(x.who, (by.get(x.who) || 0) + 1);
    return `<details class="qldone"><summary>Đã bỏ lỡ 3 ngày qua: ${l.length} lượt việc (không nộp được nữa)</summary>${[...by].sort((a, b) => b[1] - a[1]).map(([n, k]) => `<div class="qlrow"><div class="t">${esc(n)}</div><span class="small muted">${k} lượt</span></div>`).join("")}</details>`;
  }
  function summary() {
    const l = group(items(today, today)), od = group(overdue()), n = (f) => l.filter(f).length;
    const nextN = group(items(addDays(today, 1), addDays(today, 7))).filter((x) => !isDone(x)).length;
    if (LITE) {
      view.querySelector("#qdSum").innerHTML = [["over", "Quá hạn", od.length, "bad"], ["today", "Hôm nay", n((x) => x.d === today && !isDone(x))], ["next", "7 ngày tới", nextN], ["done", "Đã xong", n((x) => x.d === today && (x.st === "done" || x.st === "late"))]]
        .map(([k, t, v, c]) => `<button type="button" class="hn-chip${k === tab ? " on" : ""}${c && v ? " " + c : ""}" data-m="${k}"><b>${v}</b><span>${t}</span></button>`).join("");
      return;
    }
    view.querySelector("#qdSum").innerHTML = [["bad", "Quá hạn", od.length], ["warn", "Hôm nay còn", n((x) => x.d === today && !isDone(x))], ["ok", "Đã xong", n((x) => x.d === today && isDone(x))], ["info", "Sắp tới", nextN]]
      .map(([c, t, v]) => `<div class="qlchip ${c}"><b>${v}</b><span>${t}</span></div>`).join("");
  }
  function draw() {
    summary();
    if (tab === "today" || tab === "done") {
      const l = items(today, today);
      body.innerHTML = (l.length ? listHtml(l) : '<div class="empty">Hôm nay không có việc.</div>') + notice();
    } else if (tab === "over") {
      const l = overdue();
      const miss = new Map(); for (const x of l.filter((x) => x.kind === "job")) miss.set(x.j.staff_id, (miss.get(x.j.staff_id) || 0) + 1);
      body.innerHTML = `${l.length ? listHtml(l, true) : LITE ? '<div class="hn-none">Không có việc quá hạn.</div>' : '<div class="empty">Không có việc quá hạn.</div>'}${missedHtml()}
        ${miss.size && !LITE ? `<section class="card"><div class="card-h"><h2>Ai chưa nộp việc</h2><span class="small muted">${miss.size} người</span></div>${[...miss].map(([id, k]) => `<div class="qlrow"><div class="t">${esc(name(id))}</div><span class="pill bad">${k} việc</span></div>`).join("")}</section>` : ""}${notice()}`;
    } else {
      const days = Array.from({ length: 7 }, (_, i) => addDays(today, i + 1));
      const all = items(days[0], days[6]).filter((x) => !isDone(x));
      const cnt = (d) => group(all.filter((x) => x.d === d)).length;
      const l = all.filter((x) => x.d === pick);
      body.innerHTML = `<div class="qldays">${days.map((d, i) => `<button type="button" class="qlday${d === pick ? " on" : ""}${cnt(d) ? "" : " zero"}" data-day="${d}"><small>${i === 0 ? "Mai" : dow(d)}</small><b>${dm(d)}</b><span>${cnt(d)}</span></button>`).join("")}</div>
        <div class="small muted" style="margin:4px 2px 8px">${dow(pick)} ${dmy(pick)} · ${group(l).length} việc</div>
        ${l.length ? listHtml(l) : '<div class="empty">Ngày này chưa có việc.</div>'}${notice()}`;
    }
  }
  const notice = () => (P === null ? '<p class="small muted">Không đọc được Kế hoạch.</p>' : "") + (jobErr ? '<p class="small muted">Không đọc được Giao việc.</p>' : "");

  async function write(q, msg) { const r = await q; if (r.error) { toast(errMsg(r.error), 4500); return false; } toast(msg || "Đã lưu", 1800); await load(); if (alive()) draw(); return true; }
  const stamp = () => ({ updated_by: S.me.email, updated_at: new Date().toISOString() });
  const setOnce = (it, patch) => write(sb.from("mplan_item").update({ ...patch, done_at: patch.status === "done" ? new Date().toISOString() : null, done_by: patch.status === "done" ? S.me.email : null, ...stamp() }).eq("id", it.id));
  const setDay = (it, d, done, note) => write(done ? sb.from("mplan_done").upsert({ item_id: it.id, d, note, by_email: S.me.email, at: new Date().toISOString() }, { onConflict: "item_id,d" }) : sb.from("mplan_done").delete().eq("item_id", it.id).eq("d", d));

  async function open(kind, id, d) {
    if (kind === "grp") {
      const key = decodeURIComponent(id), seen = new Set(), pool = [...items(d, d), ...overdue()].filter((x) => { const k = x.kind === "job" ? "j" + x.j.id : "p" + x.it.id + x.d; return !seen.has(k) && seen.add(k); });
      const g = group(pool).find((y) => y.kind === "grp" && y.key === key); if (!g) return;
      const open = g.list.filter((x) => !isDone(x));
      const v = await modal(`<h3>${esc(g.title)}</h3><div class="small muted" style="margin-bottom:8px">Hạn ${hm(g.at)} ${dow(g.d)} ${dmy(g.d)} · ${esc(g.who.split(" · ")[0])}</div>
        ${g.list.slice().sort((a, b) => RANK[a.st] - RANK[b.st]).map((x) => { const c = ST[x.st] || ["mute", ""]; return `<div class="qlrow"><div class="t">${esc(x.who)}</div><span class="pill ${c[0]}">${esc(c[1])}</span></div>`; }).join("")}
        <div class="modal-actions"><button class="btn" type="button" data-v="cancel">Đóng</button>${open.length ? `<button class="btn" type="button" data-v="copy">📋 Copy nhắc ${open.length} người</button>` : ""}<button class="btn primary" type="button" data-v="jobs">Mở Giao việc</button></div>`);
      if (v === "copy") toast((await copyText(`Nhắc ${open.map((x) => x.who).join(", ")}: "${g.title}" hạn ${hm(g.at)} ${dm(g.d)} (${leftText(g.at)}). Các bạn nộp ảnh giúp mình nhé.`)) ? "Đã copy tin nhắc" : "Không copy được", 2500);
      if (v === "jobs") ctx.go?.("jobs");
      return;
    }
    if (kind === "job") {
      const x = items(d, d).find((y) => y.kind === "job" && String(y.j.id) === String(id)); if (!x) return;
      const c = ST[x.st] || ["mute", ""];
      const v = await modal(`<h3>${esc(x.title)}</h3><div class="qltags" style="margin-bottom:8px">${x.tags.map((t) => `<span class="qltag">${esc(t)}</span>`).join("")}</div>
        <div class="qlrow"><div class="t">Giờ hạn<small>${dow(x.d)} ${dmy(x.d)} · ${hm(x.at)}</small></div><b>${esc(timeText(x))}</b></div>
        <div class="qlrow"><div class="t">Người làm<small>${esc(x.who)}</small></div><span class="pill ${c[0]}">${esc(c[1])}</span></div>
        <div class="modal-actions"><button class="btn" type="button" data-v="cancel">Đóng</button><button class="btn" type="button" data-v="copy">📋 Copy nhắc</button><button class="btn primary" type="button" data-v="jobs">Mở Giao việc</button></div>`);
      if (v === "copy") toast((await copyText(`Nhắc ${x.who}: "${x.title}" hạn ${hm(x.at)} ${dm(x.d)} (${timeText(x)}). Bạn nộp ảnh giúp mình nhé.`)) ? "Đã copy tin nhắc" : "Không copy được", 2500);
      if (v === "jobs") ctx.go?.("jobs");
      return;
    }
    const x = items(d, d).find((y) => y.kind === "plan" && String(y.it.id) === String(id)) || overdue().find((y) => y.kind === "plan" && String(y.it.id) === String(id) && y.d === d); if (!x) return;
    const it = x.it, rec = it.repeat !== "once", c = ST[x.st] || ["mute", ""];
    const v = await modal(`<h3>${esc(it.title)}</h3><div class="qltags" style="margin-bottom:8px">${x.tags.map((t, i) => `<span class="qltag${i === 0 ? " g" : ""}">${esc(t)}</span>`).join("")}<span class="pill ${c[0]}">${esc(c[1])}</span></div>
      <div class="qlrow"><div class="t">Thời gian<small>${rec ? `Lần ${dow(d)} ${dmy(d)} · ` : ""}hạn ${hm(x.at)} ${dow(d)} ${dm(d)}${x.step ? " · " + esc(x.step) : ""}</small></div><b>${esc(timeText(x))}</b></div>
      <div class="qlrow"><div class="t">Phụ trách<small>${esc(it.pic || "QL")} · ${esc(storeText(it.store))}</small></div><div class="small muted">${esc(rec ? repeatText(it) : "1 lần")}</div></div>
      ${it.detail ? `<div class="qlbox">${links(it.detail).replace(/\n/g, "<br>")}</div>` : '<div class="small muted" style="margin:6px 0">Chưa có hướng dẫn chi tiết.</div>'}
      ${it.link ? `<div class="small">${links(it.link)}</div>` : ""}
      <form class="stack" style="margin-top:8px"><label>Trạng thái<select name="status">${Object.entries(STATUS).filter(([k]) => !rec || k === "todo" || k === "done").map(([k, n]) => `<option value="${k}" ${(rec ? (x.o.done ? "done" : "todo") : it.status) === k ? "selected" : ""}>${n}</option>`).join("")}</select></label>
        ${rec ? "" : `<label>Hạn<input type="date" name="due_date" value="${esc(it.due_date || d)}"></label>`}
        <label>Kết quả thực tế / vướng mắc<textarea name="note" rows="3" maxlength="1500">${esc(x.o.note || "")}</textarea></label></form>
      <div class="modal-actions"><button class="btn" type="button" data-v="cancel">Đóng</button><button class="btn" type="button" data-v="copy">📋 Copy nhắc</button><button class="btn primary" type="button" data-v="submit">💾 Lưu</button></div>`);
    if (v === "copy") return void toast((await copyText(`Nhắc ${it.pic || "QL"}: "${it.title}" hạn ${hm(x.at)} ${dm(d)} (${timeText(x)}).${it.detail ? "\n" + it.detail : ""}`)) ? "Đã copy tin nhắc" : "Không copy được", 2500);
    if (!v || typeof v !== "object") return;
    const note = String(v.note || "").trim();
    if (!rec) return setOnce(it, { status: v.status, result: note, ...(v.due_date && v.due_date !== it.due_date ? { due_date: v.due_date } : {}) });
    if (v.status !== "done" && note) return toast("Việc định kỳ: chọn “Đã xong” để lưu ghi chú", 4000);
    return setDay(it, d, v.status === "done", note);
  }

  view.querySelector("#qdSeg").onclick = (e) => { const b = e.target.closest("[data-m]"); if (!b) return; tab = b.dataset.m; view.querySelectorAll("#qdSeg .btn").forEach((y) => y.classList.toggle("on", y === b)); draw(); };
  if (LITE) view.querySelector("#qdSum").onclick = (e) => { const b = e.target.closest("[data-m]"); if (!b) return; tab = b.dataset.m; full = false; draw(); };
  body.onclick = (e) => {
    if (e.target.closest("[data-full]")) { full = !full; return draw(); }
    const dy = e.target.closest("[data-day]"); if (dy) { pick = dy.dataset.day; return draw(); }
    const o = e.target.closest("[data-open]"); if (o) { const [k, id, d] = o.dataset.open.split("|"); open(k, id, d); }
  };
  await load();
  if (!alive()) return () => {};
  draw();
  return () => { disposed = true; };
}
