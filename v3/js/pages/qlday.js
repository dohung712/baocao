// 06/12/2026 Mẫu C: Nhắc việc & Giao việc trong ngày — dòng thời gian, ai chưa nộp việc, tiến độ phướn.
import { esc, vnToday, addDays, vnHM } from "../../../v2/js/ui.js";
import { sb, S, isManager, visibleStaff } from "../../../v2/js/store.js";
import { occurrences } from "../../../v2/js/lib-plan.js";
import { stateOf } from "../../../v2/js/jobs-common.js";

const start = (d) => new Date(d + "T00:00:00+07:00").toISOString();
const hm = (ms) => new Date(ms + 7 * 36e5).toISOString().slice(11, 16);
export async function render(view, _p, ctx = {}) {
  if (!isManager()) { view.textContent = "Chỉ quản lý được truy cập."; return; }
  const today = vnToday(); let disposed = false, mode = "today";
  view.innerHTML = `<div class="v3-masthead"><div><h1>Nhắc việc</h1><p>Việc trong ngày và ai chưa nộp</p></div><div class="v3-actions"><button class="btn" type="button" data-page="plan">Kế hoạch đầy đủ</button><button class="btn" type="button" data-page="jobs">Giao việc</button></div></div>
    <div class="qlseg" id="qdSeg"><button type="button" class="btn on" data-m="today">Hôm nay</button><button type="button" class="btn" data-m="over">Quá hạn</button><button type="button" class="btn" data-m="week">Tuần</button></div>
    <div id="qdBody"><div class="empty">Đang tải…</div></div>`;
  const body = view.querySelector("#qdBody"), alive = () => !disposed && view.isConnected;
  const name = (id) => (S.allStaff || S.staff || []).find((s) => String(s.id) === String(id))?.name || id;
  const [pl, jb] = await Promise.allSettled([
    import("../../../v2/js/pages/plan.js").then((m) => m.fetchPlan()),
    sb.from("jobs").select("id,staff_id,title,due_at,status,late_min,excused").gte("due_at", start(addDays(today, -2))).lt("due_at", start(addDays(today, 8))).order("due_at").limit(2000),
  ]);
  if (!alive()) return () => {};
  const P = pl.status === "fulfilled" ? pl.value : null;
  const J = jb.status === "fulfilled" && !jb.value.error ? (jb.value.data || []) : null;
  const scope = new Set(visibleStaff().map((s) => String(s.id)));
  const now = Date.now();
  const pill = (c, t) => `<span class="pill ${c}">${esc(t)}</span>`;
  function draw() {
    const to = mode === "week" ? addDays(today, 7) : today, from = mode === "over" ? addDays(today, -2) : today;
    const occ = P ? occurrences(P.items.filter((i) => i.kind === "task"), P.done, from, to).filter((o) => mode === "over" ? !o.done && o.at < now : true) : [];
    const jobs = (J || []).filter((j) => !j.excused && scope.has(String(j.staff_id)) && Date.parse(j.due_at) >= Date.parse(start(from)) && Date.parse(j.due_at) < Date.parse(start(addDays(to, 1))));
    const jobRows = jobs.filter((j) => mode === "over" ? ["over", "missed"].includes(stateOf(j, now)) : true);
    const items = [
      ...occ.map((o) => ({ at: o.at, t: o.it.title, s: [o.it.pic, o.it.store && "[" + o.it.store + "]"].filter(Boolean).join(" "), st: o.done ? ["ok", "Xong"] : o.at < now ? ["bad", "Quá hạn"] : ["warn", "Sắp tới"] })),
      ...jobRows.map((j) => ({ at: Date.parse(j.due_at), t: j.title, s: "Giao việc · " + name(j.staff_id), st: { done: ["ok", "Đã nộp"], late: ["warn", "Nộp trễ"], missed: ["bad", "Bỏ lỡ"], over: ["bad", "Chưa nộp"], soon: ["warn", "Sắp hạn"], todo: ["", "Chưa tới"] }[stateOf(j, now)] || ["", ""] })),
    ].sort((a, b) => a.at - b.at).slice(0, 60);
    const tl = items.map((x) => `<div class="qlrow"><b>${mode === "week" ? esc(new Date(x.at + 7 * 36e5).toISOString().slice(5, 10).split("-").reverse().join("/")) + " " : ""}${hm(x.at)}</b><div class="t">${esc(x.t)}<small>${esc(x.s)}</small></div>${pill(x.st[0], x.st[1])}</div>`).join("");
    const miss = new Map();
    for (const j of (J || []).filter((j) => !j.excused && scope.has(String(j.staff_id)) && ["over", "missed"].includes(stateOf(j, now)) && Date.parse(j.due_at) >= Date.parse(start(addDays(today, -2))))) { const a = miss.get(String(j.staff_id)) || []; a.push(j); miss.set(String(j.staff_id), a); }
    const who = [...miss.entries()].map(([id, a]) => `<div class="qlrow"><div class="t">${esc(name(id))}<small>${esc(a[0].title)}${a.length > 1 ? " · +" + (a.length - 1) + " việc" : ""}</small></div>${pill("bad", a.length + " chưa nộp")}</div>`).join("");
    body.innerHTML = `<section class="card" style="margin-bottom:12px"><div class="card-h"><h2>Dòng thời gian</h2><span class="small muted">${items.length} việc</span></div>${tl || '<div class="empty">Không có việc trong khoảng này.</div>'}${P === null ? '<p class="small muted">Không đọc được Kế hoạch.</p>' : ""}${J === null ? '<p class="small muted">Không đọc được Giao việc.</p>' : ""}</section>
      <section class="card"><div class="card-h"><h2>Ai chưa nộp việc</h2><span class="small muted">${miss.size} người · 3 ngày gần nhất</span></div>${who || '<div class="empty">Không ai trễ việc.</div>'}</section>`;
  }
  view.querySelector("#qdSeg").onclick = (e) => { const b = e.target.closest("[data-m]"); if (!b) return; mode = b.dataset.m; view.querySelectorAll("#qdSeg .btn").forEach((x) => x.classList.toggle("on", x === b)); draw(); };
  draw();
  return () => { disposed = true; };
}
