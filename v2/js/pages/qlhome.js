// D124 (19/12/2026) Trang Hôm nay của QL, làm lại theo 20/80 — thứ tự chủ quản chốt:
//   1. Mỗi siêu thị hôm nay cần bán bao nhiêu để về đích (115% tháng 12/2026, các tháng sau 130%)
//   2. Môn thi đua: Giữ trên 100% · Kéo lên 100%   3. NV đang dưới mức min   4. Nhắc việc   5. Việc trong ngày
// Số BI tải 1 lần dùng cho cả trang; có ảnh BI mới (kể cả từ máy khác) thì tự vẽ lại.
import { esc, vnToday, addDays, dm, dow, shortName, toast, copyText } from "../ui.js";
import { sb, S, callFn, errMsg, isManager, onChange, setting, staffById, visibleStaff } from "../store.js";
import { loadBi } from "../bi.js";
import { revGoal, aim, minOf } from "../goal.js";
import { groupMon } from "../lib-mon.js";
import { briefParts, tr } from "../bi-brief.js";
import { render as dayList } from "../../../v3/js/pages/qlday.js";

export const CHN = { TGD: "TGDĐ", AAR: "Topzone" };
const CHS = ["TGD", "AAR"], POLL_MS = 90000;
const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const pct = (v) => (num(v) === null ? "—" : Math.round(Number(v)) + "%");
// "115 tr" / "1,49 tỷ" → tách số và đơn vị để số được in to
const big = (v) => { const [n, u] = tr(v).split(" "); return `${n}${u ? `<small>${u}</small>` : ""}`; };
const hm = (iso) => new Date(Date.parse(iso) + 7 * 36e5).toISOString().slice(11, 16);

// ---------- 1. Doanh thu từng siêu thị ----------
export function storePlan(p, goal) {
  if (!p?.target) return null;
  const to = aim(p.target, goal), gap = Math.max(0, to - p.actual), need = p.left ? gap / p.left : gap;
  const st = !gap ? "done" : p.fcPct === null ? "" : p.fcPct >= goal ? "ok" : p.fcPct >= goal * 0.9 ? "warn" : "bad";
  return { to, gap, need, st };
}
const ST = { done: ["ok", "Đã về đích"], ok: ["ok", "Đủ nhịp"], warn: ["warn", "Cần đẩy thêm"], bad: ["bad", "Đang chậm"], "": ["", ""] };
function storeCard(ch, bi, goal) {
  const p = bi.rev?.[ch], g = storePlan(p, goal);
  if (!g) return `<article class="hn-goal"><div class="hn-gh"><b>${CHN[ch]}</b></div><p class="hn-none">Chưa có ảnh Doanh thu tháng này.</p></article>`;
  const [cls, label] = ST[g.st], day = bi.day?.stores?.[ch], sold = num(day?.dt_qd), more = p.pace === null ? null : g.need - p.pace;
  const sub = !g.gap ? `Vượt đích ${tr(p.actual - g.to)}, giữ nhịp ${tr(p.pace)}/ngày`
    : more === null ? "" : more > 0 ? `Đang bán ${tr(p.pace)}/ngày, cần thêm ${tr(more)} mỗi ngày` : `Đang bán ${tr(p.pace)}/ngày, đủ nhịp về đích`;
  return `<article class="hn-goal ${cls}"><div class="hn-gh"><b>${CHN[ch]}</b>${label ? `<span class="hn-st ${cls}">${label}</span>` : ""}</div>
    <p class="hn-cap">Hôm nay cần bán</p><p class="hn-big">${g.gap ? big(g.need) : "0<small>tr</small>"}</p><p class="hn-sub">${sub}</p>
    ${sold !== null ? `<div class="hn-day"><div class="hn-bar"><i style="width:${g.need ? Math.min(100, (sold * 100) / g.need) : 100}%"></i></div><p>Đã bán <b>${tr(sold)}</b>${day.at ? ` lúc ${hm(day.at)}` : ""}${g.need > sold ? `, còn <b>${tr(g.need - sold)}</b>` : ", đủ số hôm nay"}</p></div>` : ""}
    <div class="hn-month"><div class="hn-bar" title="Vạch đậm: mức cần có tới hết ngày ${p.el}"><i style="width:${Math.min(100, (p.actual * 100) / g.to)}%"></i><u style="left:${Math.min(100, (p.el * 100) / p.tot)}%"></u></div>
      <dl><div><dt>Đã bán</dt><dd>${tr(p.actual)}</dd></div><div><dt>Còn thiếu</dt><dd>${g.gap ? tr(g.gap) : "0"}</dd></div><div><dt>Đích ${pct(goal)}</dt><dd>${tr(g.to)}</dd></div><div><dt>Dự kiến</dt><dd>${pct(p.fcPct)}</dd></div></dl></div></article>`;
}

// ---------- 2. Môn thi đua ----------
const amt = (x, v) => (x.qty ? String(v).replace(".", ",") : tr(v));
export function monRow(x) {
  if (x.g === "giu") return `<div class="hn-row"><div class="hn-t"><b>${esc(x.name)}</b><small>Dự kiến ${pct(x.fc)}, không bán thêm thì mai còn ${pct(x.zero)}</small></div><div class="hn-n"><b>${amt(x, x.need)}</b><small>tối thiểu hôm nay</small></div></div>`;
  if (x.g === "keo") return `<div class="hn-row"><div class="hn-t"><b>${esc(x.name)}</b><small>Dự kiến ${pct(x.fc)}, còn thiếu ${amt(x, Math.max(0, x.target - x.actual))} để đủ tháng</small></div><div class="hn-n"><b>${amt(x, x.per)}</b><small>mỗi ngày</small></div></div>`;
  return `<div class="hn-row"><div class="hn-t"><b>${esc(x.name)}</b><small>Đã ${amt(x, x.actual)} / ${amt(x, x.target)}</small></div><div class="hn-n"><b>${pct(x.fc)}</b><small>dự kiến</small></div></div>`;
}
// Nhóm môn của 1 siêu thị từ số BI đã tải; null = chưa có ảnh Thi đua đọc được
export function monOf(bi, ch, today) {
  const f = bi?.contest?.[ch]; if (!f) return null;
  return groupMon((bi.contestRows || []).filter((r) => r.branch === ch), f.data_through, today);
}
export const lateNote = (through, yesterday) => (through && through < yesterday ? `Số tới hết ${dm(through)}, chưa có ${dm(yesterday)}` : `Số tới hết ${dm(through)}`);
function monCard(ch, bi, today, yesterday) {
  const m = monOf(bi, ch, today);
  if (!m) return `<article class="hn-card"><div class="hn-h"><h3>${CHN[ch]}</h3></div><p class="hn-none">Chưa đọc được ảnh Thi đua ${CHN[ch]} tháng này.</p></article>`;
  const giu = m.giu.slice(0, 3), keo = m.keo.slice(0, 3), old = m.through < yesterday;
  return `<article class="hn-card"><div class="hn-h"><h3>${CHN[ch]}</h3><span${old ? ' class="warn"' : ""}>${lateNote(m.through, yesterday)}</span></div>
    ${giu.length ? `<h4>Giữ trên 100%</h4>${giu.map(monRow).join("")}` : ""}
    ${keo.length ? `<h4>Kéo lên 100%</h4>${keo.map(monRow).join("")}` : ""}
    ${giu.length + keo.length ? "" : '<p class="hn-none">Hôm nay không có môn nào sát mốc 100%.</p>'}
    <p class="hn-note">${m.ok}/${m.total} môn dự kiến từ 100%</p></article>`;
}

// ---------- 3. Nhân viên dưới mức min ----------
export function staffGaps(bi, ym) {
  const on = new Set(visibleStaff().map((s) => String(s.id)));
  return (bi?.cards || []).filter((r) => r.staff_id && on.has(String(r.staff_id))).map((r) => {
    const s = r.data?.staff || {}, a = num(s.revenue_qd) || 0, t = num(s.revenue_target), el = num(r.data?.days_elapsed) ?? bi.days.el, tot = num(r.data?.days_total) ?? bi.days.tot;
    if (!t || !el || !tot) return null;
    const min = minOf(r.staff_id, ym), fc = (((a * 100) / t) * tot) / el, need = Math.max(0, (t * min) / 100 - a) / Math.max(1, tot - el);
    return { id: r.staff_id, name: staffById(r.staff_id)?.name || s.name || r.staff_id, dept: staffById(r.staff_id)?.dept || "", min, fc, need, pace: a / el, actual: a, target: t, left: tot - el, through: r.data_through, low: fc < min };
  }).filter(Boolean).sort((a, b) => a.fc / a.min - b.fc / b.min);
}

// Ảnh số tới hết hôm qua còn thiếu loại nào (tính từ số BI đã tải, không gọi thêm máy chủ)
export function missing(bi, yesterday) {
  const fresh = (r) => (r?.data_through || "") >= yesterday, out = [];
  for (const c of CHS) if (!fresh(bi?.rev?.[c]?.row)) out.push(`Doanh thu ${CHN[c]}`);
  for (const c of CHS) if (!fresh(bi?.contest?.[c])) out.push(`Thi đua ${CHN[c]}`);
  const have = new Set((bi?.cards || []).filter(fresh).map((r) => String(r.staff_id)));
  const nv = visibleStaff().filter((s) => (s.dept === "TGDĐ" || s.dept === "Topzone") && !have.has(String(s.id)));
  if (nv.length) out.push(nv.length <= 3 ? `thẻ ${nv.map((s) => shortName(s.name)).join(", ")}` : `${nv.length} thẻ nhân viên`);
  return out;
}

export async function render(view, _p, ctx = {}) {
  if (!isManager()) { view.textContent = "Chỉ quản lý được truy cập."; return; }
  const today = vnToday(), yesterday = addDays(today, -1), ym = today.slice(0, 7), dayN = Number(today.slice(8));
  let dead = false, bi = null, err = "", busy = false, stamp = null, stopDay = null;
  const alive = () => !dead && view.isConnected;
  view.innerHTML = `<div class="hn">
    <header class="hn-top"><div><h1>${dow(today) === "CN" ? "Chủ nhật" : "Thứ " + dow(today).slice(1)}, ${dm(today)}</h1><p data-k="src">Đang đọc số BI…</p></div><button type="button" class="btn primary" data-act="up">Úp ảnh BI</button></header>
    <div data-k="warn"></div>
    <section class="hn-goals" data-k="goals"><div class="hn-goal hn-skel"></div><div class="hn-goal hn-skel"></div></section>
    <p class="hn-total" data-k="total"></p>
    <button type="button" class="hn-approve" data-page="duyet" data-k="approve" hidden></button>
    <section data-k="mon"></section>
    <div class="hn-2"><section class="hn-card" data-k="staff" hidden></section><section class="hn-card" data-k="remind"></section></div>
    <section class="hn-card" data-k="day"><div class="hn-h"><h2>Việc trong ngày</h2><button type="button" class="hn-link" data-page="work">Mở tab Việc</button></div><div data-k="list"></div></section>
    <footer class="hn-acts"><button type="button" class="btn" data-act="copy">Chép bản tin gửi nhóm</button><button type="button" class="btn" data-act="sync">Đọc ảnh trong Drive</button><button type="button" class="btn" data-act="shot">Ảnh tổng kết 22:00</button></footer>
    <section data-k="shot" hidden></section></div>`;
  const k = (n) => view.querySelector(`[data-k="${n}"]`);

  const approve = () => {
    const P = S.pending || {}, n = (P.proposals || 0) + (P.changes || 0) + (P.hot || 0) + (P.agent || 0), b = k("approve"); if (!b) return;
    b.hidden = !n; b.innerHTML = `<b>${n}</b><span>mục đang chờ bạn duyệt</span><i aria-hidden="true">›</i>`;
  };

  function draw() {
    if (!alive()) return;
    const goal = revGoal(), has = bi && (bi.total || (bi.contestRows || []).length || bi.cards?.length);
    if (!has) {
      k("src").textContent = err || `Chưa có số BI tháng ${Number(ym.slice(5))}`;
      k("goals").innerHTML = `<div class="hn-goal hn-empty"><p>${err ? "Không đọc được số BI. Kiểm tra mạng rồi mở lại trang." : "Úp ảnh Doanh thu của 2 siêu thị để biết hôm nay cần bán bao nhiêu."}</p></div>`;
      for (const n of ["warn", "total", "mon"]) k(n).innerHTML = ""; k("staff").hidden = true;
      return;
    }
    const days = bi.days || {}, miss = missing(bi, yesterday), held = bi.held?.length || 0, errs = (bi.errors || []).length;
    k("src").textContent = `Số BI tới hết ${dm(bi.through)}${days.left !== null ? `, còn ${days.left} ngày bán` : ""}${bi.revAt ? `. Đọc lúc ${hm(bi.revAt)} ${dm(new Date(Date.parse(bi.revAt) + 7 * 36e5).toISOString().slice(0, 10))}` : ""}`;
    k("warn").innerHTML = miss.length || held || errs ? `<div class="hn-warn">${miss.length ? `<p>Thiếu số ${dm(yesterday)}: ${esc(miss.join(", "))}</p>` : ""}${held + errs ? `<p>${held + errs} ảnh đọc chưa được, cần bạn xem lại <button type="button" class="hn-link" data-page="store">Xem ảnh</button></p>` : ""}</div>` : "";
    k("goals").innerHTML = CHS.map((c) => storeCard(c, bi, goal)).join("");
    const g = storePlan(bi.total, goal);
    k("total").innerHTML = g && bi.rev.TGD && bi.rev.AAR ? `Cả 2 siêu thị: cần <b>${tr(CHS.reduce((a, c) => a + (storePlan(bi.rev[c], goal)?.need || 0), 0))}</b> hôm nay, đã bán ${tr(bi.total.actual)} / ${tr(g.to)}, dự kiến <b>${pct(bi.total.fcPct)}</b>` : "";
    k("mon").innerHTML = `<div class="hn-h hn-sec"><h2>Môn thi đua cần chạy hôm nay</h2><button type="button" class="hn-link" data-page="mon">Xem tất cả môn</button></div><div class="hn-2">${CHS.map((c) => monCard(c, bi, today, yesterday)).join("")}</div>`;
    const all = staffGaps(bi, ym), low = all.filter((x) => x.low), box = k("staff");
    box.hidden = !all.length;
    box.innerHTML = `<div class="hn-h"><h2>Nhân viên dưới mức min</h2><span>${low.length}/${all.length} bạn</span></div>
      ${low.slice(0, 5).map((x) => `<div class="hn-row"><div class="hn-t"><b>${esc(shortName(x.name))}</b><small>${x.dept ? esc(x.dept) + ", " : ""}dự kiến ${pct(x.fc)}, min ${pct(x.min)}${x.through && x.through < yesterday ? `, số tới ${dm(x.through)}` : ""}</small></div><div class="hn-n"><b>${tr(x.need)}</b><small>cần mỗi ngày</small></div></div>`).join("") || '<p class="hn-none">Tất cả đang đạt mức min.</p>'}
      <div class="hn-foot"><button type="button" class="hn-link" data-page="nvtrack">Xem từng người</button><button type="button" class="hn-link" data-page="minset">Đặt mức min</button></div>`;
  }

  async function peek() {   // true = có ảnh BI mới từ lần xem trước
    const { data } = await sb.from("bi_files").select("processed_at").order("processed_at", { ascending: false }).limit(1);
    const s = data?.[0]?.processed_at || null, ch = stamp !== null && s !== stamp; stamp = s; return ch;
  }
  async function load() {
    if (busy || !alive()) return; busy = true;
    try { bi = await loadBi(today, dayN + 1); err = ""; stamp = bi.last; } catch (e) { err = errMsg(e); }
    busy = false; draw();
  }
  async function poll() { if (!alive()) return stop(); if (document.hidden || busy) return; try { if (await peek()) await load(); } catch { /* lần sau thử lại */ } }

  async function act(b) {
    const a = b.dataset.act;
    if (a === "copy") { const t = bi ? briefParts(bi, Date.now(), { goal: revGoal() }).text : ""; toast(t && (await copyText(t)) ? "Đã chép bản tin" : "Chưa chép được"); return; }
    if (a === "shot") { const { mountDayShot } = await import("../dayshot.js"), el = k("shot"); await mountDayShot(el); if (el.hidden) toast("Chưa có ảnh tổng kết hôm nay / hôm qua"); else el.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    if (a === "up") { const { openBiQuick } = await import("../bi-quick.js"); if (await openBiQuick({ onSent: load })) await load(); return; }
    if (a === "sync") {
      const old = b.textContent; let read = 0, stopped = "";
      try {
        for (let i = 0; i < 25; i++) { b.textContent = `Đang đọc… (${read} ảnh)`; const r = await callFn("bi", { mode: "sync" }); read += r.read; stopped = r.stopped || ""; if (!r.remaining || (!r.read && !r.errors)) break; }
        toast(read ? `Đã đọc ${read} ảnh mới` : stopped || "Không có ảnh mới hôm nay trong Drive", 3500);
      } finally { b.textContent = old; }
      await load();
    }
  }
  view.onclick = async (e) => {
    const b = e.target.closest("[data-act]"); if (!b || b.disabled) return;
    b.disabled = true; try { await act(b); } catch (x) { toast(errMsg(x), 4500); } b.disabled = false;
  };

  const off = onChange((w) => { if (!alive()) return; if (w === "pending") approve(); if (w === "settings") draw(); if (w === "contest") poll(); });
  const timer = setInterval(poll, POLL_MS);
  function stop() { if (dead) return; dead = true; clearInterval(timer); view.onclick = null; try { off?.(); } catch { /* bỏ qua */ } try { stopDay?.(); } catch { /* bỏ qua */ } }

  approve();
  // Phần nhắc việc nạp riêng: lỗi thì chỉ ẩn thẻ này, số mục tiêu vẫn lên
  import("../job-board.js").then((m) => { if (alive()) return m.remindCard(k("remind"), { ...ctx, lite: true, max: 3 }); }).catch((e) => { console.warn("Nhắc việc:", e); const b = k("remind"); if (b) b.hidden = true; });
  dayList(k("list"), null, ctx, { embed: true, lite: true }).then((c) => { if (dead) c?.(); else stopDay = c; }).catch((e) => { console.warn("Việc trong ngày:", e); });
  load();
  return stop;
}
