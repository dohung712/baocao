// D124 (19/12/2026) Trang Hôm nay của QL, làm lại theo 20/80 — thứ tự chủ quản chốt:
//   1. Mỗi siêu thị hôm nay cần bán bao nhiêu (mục tiêu ngày, week-lib.js dayGoal)
//   2. Môn thi đua: Giữ trên 100% · Kéo lên 100%   3. NV đang dưới mức min   4. Nhắc việc   5. Việc trong ngày
// Số BI tải 1 lần dùng cho cả trang; có ảnh BI mới (kể cả từ máy khác) thì tự vẽ lại.
import { esc, vnToday, addDays, dm, dow, shortName, toast, copyText } from "../ui.js";
import { sb, S, callFn, errMsg, isManager, onChange, setting, staffById, visibleStaff } from "../store.js";
import { loadBi } from "../bi.js";
import { revGoal, minOf } from "../goal.js";
import { dayGoal } from "../week-lib.js";
import { briefParts, tr } from "../bi-brief.js";
import { CHN, num, pct, hm, storePlan, storeCard, monRow, monOf, lateNote } from "../hn.js";
import { loadTeamDay, teamLine } from "../day-commit.js";   // D126
import { pinBoard, editPins, runTool } from "../tools.js";   // D183
import { render as dayList } from "../../../v3/js/pages/qlday.js";

export { CHN, storePlan, monRow, monOf, lateNote };
const CHS = ["TGD", "AAR"], POLL_MS = 90000;

// ---------- 2. Môn thi đua ----------
function monCard(ch, bi, today, yesterday) {
  const m = monOf(bi, ch, today);
  if (!m) return `<article class="hn-card"><div class="hn-h"><h3>${CHN[ch]}</h3></div><p class="hn-none">Chưa đọc được ảnh Thi đua ${CHN[ch]} tháng này.</p></article>`;
  const giu = m.giu.slice(0, 3), keo = m.keo.slice(0, 3), old = m.through < yesterday;
  return `<article class="hn-card"><div class="hn-h"><h3>${CHN[ch]}</h3><span${old ? ' class="warn"' : ""}>${lateNote(m.through, yesterday, m.live)}</span></div>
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
    const min = minOf(r.staff_id, ym), fc = (((a * 100) / t) * tot) / el, need = dayGoal({ a, t, el, tot }, min).need;
    return { id: r.staff_id, name: staffById(r.staff_id)?.name || s.name || r.staff_id, dept: staffById(r.staff_id)?.dept || "", min, fc, need, pace: a / el, actual: a, target: t, el, tot, left: tot - el, through: r.data_through, low: fc < min };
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
  let dead = false, bi = null, err = "", busy = false, stamp = null, stopDay = null, team = null;
  const alive = () => !dead && view.isConnected;
  view.innerHTML = `<div class="hn">
    <header class="hn-top"><div><h1>${dow(today) === "CN" ? "Chủ nhật" : "Thứ " + dow(today).slice(1)}, ${dm(today)}</h1><p data-k="src">Đang đọc số BI…</p></div><button type="button" class="btn primary" data-act="up">Úp ảnh BI</button></header>
    <section class="hn-card tb" data-k="tools" aria-label="Công cụ"></section>
    <div data-k="warn"></div>
    <button type="button" class="hn-approve hn-late" data-act="late" data-k="late" hidden></button>
    <section class="hn-goals" data-k="goals"><div class="hn-goal hn-skel"></div><div class="hn-goal hn-skel"></div></section>
    <p class="hn-total" data-k="total"></p>
    <button type="button" class="hn-approve" data-page="duyet" data-k="approve" hidden></button>
    <section data-k="mon"></section>
    <button type="button" class="hn-approve" data-page="dayrep">Báo cáo cuối ngày của từng nhân viên</button>
    <div class="hn-2"><section class="hn-card" data-k="staff" hidden></section><section class="hn-card" data-k="remind"></section></div>
    <section class="hn-card gr" data-k="greview" hidden></section>
    <section class="hn-card" data-k="day"><div class="hn-h"><h2>Việc trong ngày</h2><button type="button" class="hn-link" data-page="work">Mở tab Việc</button></div><div data-k="list"></div></section>
    <footer class="hn-acts"><button type="button" class="btn" data-act="copy">Chép bản tin gửi nhóm</button><button type="button" class="btn" data-act="sync">Đọc ảnh trong Drive</button><button type="button" class="btn" data-act="shot">Ảnh tổng kết 22:00</button></footer>
    <section data-k="shot" hidden></section></div>`;
  const k = (n) => view.querySelector(`[data-k="${n}"]`);

  const drawTools = () => { const b = k("tools"); if (b) b.innerHTML = pinBoard(); };   // D183 bảng công cụ, chọn được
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
      ${teamLine(team)}
      <div class="hn-foot"><button type="button" class="hn-link" data-page="dt">Xem tất cả</button><button type="button" class="hn-link" data-page="minset">Đặt mức min</button></div>`;
  }

  async function peek() {   // true = có ảnh BI mới từ lần xem trước
    const { data } = await sb.from("bi_files").select("processed_at").order("processed_at", { ascending: false }).limit(1);
    const s = data?.[0]?.processed_at || null, ch = stamp !== null && s !== stamp; stamp = s; return ch;
  }
  async function load() {
    if (busy || !alive()) return; busy = true;
    try { bi = await loadBi(today, dayN + 1); err = ""; stamp = bi.last; } catch (e) { err = errMsg(e); }
    busy = false; draw();
    loadTeamDay().then((x) => { team = x; draw(); }).catch(() => {});   // D126 ai đã nhận cam kết hôm nay
  }
  async function poll() { if (!alive()) return stop(); if (document.hidden || busy) return; try { if (Date.now() - lateAt > 3e5) late(); if (await peek()) await load(); } catch { /* lần sau thử lại */ } }

  // D136: việc NV đang trễ (cả hôm trước), 1 dòng đầu trang (D149: luôn hiện)
  let lateAt = 0, openLate = () => {};
  function late() {
    lateAt = Date.now();
    import("../jobs-late.js").then(async (m) => { openLate = m.openLate; const l = await m.loadLate(), el = k("late"); if (!alive() || !el) return; el.innerHTML = m.lateLine(l); el.classList.toggle("ok", !l.over.length); el.hidden = false; }).catch((e) => console.warn("Việc trễ:", e));
  }

  async function act(b) {
    const a = b.dataset.act;
    if (a === "pins") return editPins(drawTools);
    if (a === "late") return openLate(ctx.go || ((id) => { location.hash = id; }));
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
    const t = e.target.closest("[data-tool]"); if (t) return runTool(t.dataset.tool, ctx.go).catch((x) => toast(errMsg(x), 4500));
    const b = e.target.closest("[data-act]"); if (!b || b.disabled) return;
    b.disabled = true; try { await act(b); } catch (x) { toast(errMsg(x), 4500); } b.disabled = false;
  };

  const off = onChange((w) => { if (!alive()) return; if (w === "wake") { late(); remind(); load(); } if (w === "pending") { approve(); drawTools(); } if (w === "jobs") late(); if (w === "settings") draw(); if (w === "contest") poll(); });
  const timer = setInterval(poll, POLL_MS);
  function stop() { if (dead) return; dead = true; clearInterval(timer); view.onclick = null; try { off?.(); } catch { /* bỏ qua */ } try { stopDay?.(); } catch { /* bỏ qua */ } }

  drawTools(); approve(); late(); remind();
  // Phần nhắc việc nạp riêng: lỗi thì chỉ ẩn thẻ này, số mục tiêu vẫn lên
  function remind() { import("../job-board.js").then((m) => { if (alive()) return m.remindCard(k("remind"), { ...ctx, lite: true, max: 3 }); }).catch((e) => { console.warn("Nhắc việc:", e); const b = k("remind"); if (b) b.hidden = true; }); }
  import("../greview.js").then((m) => { if (alive()) return m.mountMgr(k("greview")); }).catch((e) => console.warn("Đánh giá Google:", e));   // D137
  dayList(k("list"), null, ctx, { embed: true, lite: true }).then((c) => { if (dead) c?.(); else stopDay = c; }).catch((e) => { console.warn("Việc trong ngày:", e); });
  load();
  return stop;
}
