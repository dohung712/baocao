// D149 (24/12/2026) VIỆC CỦA NHÂN VIÊN: tải riêng và hiện trước mọi số khác. Trước đây 13 câu hỏi phải xong hết mới vẽ: 1 câu lỗi hay treo là cả trang trống.
//   loadWork: việc chưa làm (cũ mấy ngày cũng lấy) + việc đã xong từ hôm qua, rồi tới phần phụ (lịch ca, Tiếng Anh, việc trễ 7 ngày): phần phụ lỗi thì vẫn thấy việc
//   workParts: thẻ "Việc hôm nay": 4 ô đếm · Đang trễ · Trong hôm nay · Đã xong hôm nay · Sắp tới · Việc trễ 7 ngày qua (không trễ cũng ghi rõ)
import { esc, vnToday, addDays, dow, dm, shortName } from "./ui.js";
import { sb, S, rpc, errMsg } from "./store.js";
import { loadTypes, jobCard, stateOf, vnAt, whenTxt, minsTxt, typeOf } from "./jobs-common.js";
import { splitCombo, comboCard, CARDS } from "./combo.js";
import { enCard, enLeft, isLearner, setEnDue } from "./en-card.js";
import { keepTodo } from "./simplify.js";
import { pendingFix } from "./shift-fix.js";
import { pause, within, rows } from "./feed.js";
import { setWork } from "./work-badge.js";
import { loadGate, dayCards } from "./work-gate.js";   // D169

const HIST = 7;
const NEW = () => ({ jobs: null, at: 0, hist: null, histBad: false, shifts: null, pend: null, legacy: [], en: null });
export const W = { key: "", ...NEW() };
const keyNow = () => (S.me?.staff_id || "") + "|" + vnToday();
// Đổi người (Xem như) hoặc sang ngày mới: bỏ dữ liệu cũ, không bao giờ vẽ việc của hôm qua thành việc hôm nay
export function fit() { const k = keyNow(); if (W.key !== k) Object.assign(W, { key: k, ...NEW() }); return k; }
export const forget = () => { W.key = ""; };

const far = () => new Date(Date.now() + 15 * 864e5).toISOString(), at = (d) => `${d}T00:00:00+07:00`;
// Lần 1 bỏ lỡ nhưng đã báo lần 2 / cho nộp bù thì việc mới thay cho nó → không đếm 2 lần (giống mục Việc trễ của QL)
const again = (j) => j.status === "missed" && /đã báo lần 2|Cho nộp bù/i.test(j.note || ""), other = (j) => !!j.done_staff && j.done_staff !== j.staff_id;

export async function loadWork(live, paint) {
  const me = S.me.staff_id, today = vnToday(), k = fit(), ok = () => live() && W.key === k && keyNow() === k, first = !W.jobs;
  let shown = false;
  const soft = (name, p, set, miss) => within(p, 15e3).then((v) => { if (ok()) { set(v); if (shown) paint(); } }).catch((e) => { console.warn(`Việc hôm nay, ${name}:`, errMsg(e)); if (miss && ok()) { miss(); if (shown) paint(); } });
  const core = Promise.all([
    rows(sb.from("jobs").select("*").eq("staff_id", me).eq("status", "todo").lte("due_at", far()).order("due_at").limit(500)),   // chưa làm: không cắt theo ngày, việc nợ 4–5 ngày vẫn phải thấy
    rows(sb.from("jobs").select("*").eq("staff_id", me).neq("status", "todo").gte("due_at", at(addDays(today, -1))).lte("due_at", far()).order("due_at").limit(500)),
  ]);
  const extra = Promise.all([
    soft("việc có hạn", loadGate(), () => {}),   // D169 cam kết, báo cáo ngày, truyền thông
    soft("loại việc", loadTypes(), () => {}),
    soft("lịch ca", rows(sb.from("shifts").select("d,slots,hours,ranges,fixed_at").eq("staff_id", me).gte("d", today).lte("d", addDays(today, 6)).order("d")), (v) => { W.shifts = v; }),
    soft("sửa ca", pendingFix(me), (v) => { W.pend = v; }),
    soft("việc khác", rpc("todo_list", { p_staff: me, p_date: today }), (v) => { W.legacy = keepTodo((Array.isArray(v) ? v : []).filter((x) => !["cv:rs", "cv:flyer"].includes(x.go))); }),
    isLearner() ? soft("Tiếng Anh", rpc("en_state"), (v) => { W.en = v; setEnDue(v); }) : null,   // D139
    soft("việc trễ", rows(sb.from("jobs").select("id,staff_id,title,due_at,status,late_min,penalty,combo,done_staff,note").eq("staff_id", me).eq("excused", false).eq("info", false)
      .gte("due_at", at(addDays(today, 1 - HIST))).lt("due_at", new Date().toISOString()).or("status.eq.missed,late_min.gt.0").order("due_at", { ascending: false }).limit(300)), (v) => { W.hist = v.filter((j) => !again(j) && !other(j)); W.histBad = false; }, () => { W.histBad = true; }),
  ]);
  const [a, b] = await core; if (!ok()) return;
  W.jobs = [...a, ...b]; W.at = Date.now();
  if (first) await Promise.race([extra, pause(1200)]);   // lần đầu chờ phần phụ thêm chút cho khỏi vẽ 2 lần; không kịp thì hiện việc trước
  shown = true;
}

// Chia việc: trễ · hôm nay · sắp tới · xong hôm nay
export function pick(list, now = Date.now()) {
  const today = vnToday(), sp = splitCombo(list), byDue = (a, b) => Date.parse(a.due_at) - Date.parse(b.due_at);
  const all = [...sp.rest, ...sp.cards].map((j) => ({ ...j, _st: stateOf(j, now), _d: vnAt(j.due_at).date, _do: j.status === "todo" && !j.excused }));
  const late = (j) => Date.parse(j.due_at) < now, doneDay = (j) => (j.done_at ? vnAt(j.done_at).date : j._d);
  return {
    over: all.filter((j) => j._do && late(j)).sort(byDue), overNotes: sp.notes.filter(late),
    open: all.filter((j) => j._do && !late(j) && j._d === today).sort(byDue), notes: sp.notes.filter((j) => !late(j)),
    next: all.filter((j) => j._do && j._d > today).sort(byDue),
    done: all.filter((j) => !j._do && j.status !== "missed" && (doneDay(j) === today || j._d === today)).sort((a, b) => Date.parse(b.done_at || b.due_at) - Date.parse(a.done_at || a.due_at)),
  };
}
const nBadge = (p) => p.over.length + p.overNotes.length + p.open.length + p.notes.length;
export async function countWork() {
  setWork(nBadge(pick(await rows(sb.from("jobs").select("id,staff_id,title,due_at,start_at,status,combo,excused,checklist,done_staff,done_at,late_min,penalty,seen_at").eq("staff_id", S.me.staff_id).eq("status", "todo").lte("due_at", far()).order("due_at").limit(500)))));
}

// ---------- vẽ ----------
const row = (attr, name, sub, pill) => `<${attr ? `button type="button" class="hn-row hn-nav ev-r" ${attr}` : 'div class="hn-row ev-r"'}><span class="hn-t"><b>${name}</b><small>${sub}</small></span>${pill}</${attr ? "button" : "div"}>`;
const PILL = (cls, t) => `<span class="pill ${cls}">${t}</span>`;
const whoDid = (j) => (other(j) ? shortName((String(j.note || "").match(/^(?:Đã có )?(.+?) (?:đã làm|nộp) cho cả ca/) || [])[1] || "") || "bạn cùng ca" : "");
function doneRow(j) {
  const card = j._card, l = card ? j.items : [j], who = [...new Set(l.map(whoDid).filter(Boolean))], mine = l.some((x) => x.status === "done" && !other(x)), late = card || !other(j) ? Number(j.late_min) || 0 : 0;
  const sub = [card ? `${j.nDone}/${j.n} mục` : "", j.excused ? j.note || "Được miễn" : j.done_at ? `xong ${whenTxt(j.done_at)}` : "", late ? `trễ ${minsTxt(late)}` : "", who.length ? `${who.slice(0, 2).join(", ")} làm ${mine ? "phần chung" : "cho cả ca"}` : ""].filter(Boolean).join(", ");
  return row(card ? `data-combo="${esc(j.key)}"` : `data-job="${j.id}"`, card ? `${CARDS[j.k][0]} ${CARDS[j.k][1]}` : `${typeOf(j.type_id)?.icon || "📌"} ${esc(j.title)}`, esc(sub), j.excused ? PILL("mute", "Được miễn") : late ? PILL("warn", "Xong, trễ") : PILL("ok", "Đã xong"));
}
// Việc trễ 7 ngày: 1 thẻ nhiều mục trễ trong ngày = 1 dòng
function histRows(list) {
  const by = new Map();
  for (const j of list) {
    const d = vnAt(j.due_at).date, c = CARDS[j.combo?.k], k = c ? j.combo.k + d : "j" + j.id, g = by.get(k) || { name: c ? `${c[0]} ${c[1]}` : esc(j.title), d, due: j.due_at, late: 0, nl: 0, nm: 0, pen: 0 };
    if (j.status === "missed") g.nm++; else { g.nl++; g.late = Math.max(g.late, Number(j.late_min) || 0); }
    g.pen += Number(j.penalty) || 0; if (j.due_at < g.due) g.due = j.due_at; by.set(k, g);
  }
  return [...by.values()].sort((a, b) => Date.parse(b.due) - Date.parse(a.due));
}
const histRow = (g) => { const t = vnAt(g.due); return row("", g.name, [`hạn ${t.hm} ${g.d === vnToday() ? "hôm nay" : `${dow(g.d)} ${dm(g.d)}`}`, g.nl ? `nộp trễ ${g.nm ? g.nl + " mục, lâu nhất " : ""}${minsTxt(Math.max(1, g.late))}` : "", g.nm ? `bỏ lỡ${g.nl || g.nm > 1 ? ` ${g.nm} mục` : ""}` : "", g.pen ? `trừ ${g.pen} sao` : ""].filter(Boolean).join(", "), g.nm ? PILL("bad", "Bỏ lỡ") : PILL("warn", "Nộp trễ")); };
const leg = (x) => `<button type="button" class="jb-card leg lv-${esc(x.lv || "info")}" data-go="${esc(x.go || "")}"><span class="jb-ic">${esc(x.icon || "📌")}</span><span class="jb-main"><b>${esc(x.t)}</b>${x.d ? `<span class="jb-meta">${esc(x.d)}</span>` : ""}</span><span class="pill ${x.lv === "bad" ? "bad" : x.lv === "warn" ? "warn" : "info"}">Mở ›</span></button>`;
const wc = (x, late) => `<button type="button" class="jb-card st-${late ? "over" : "soon"}" data-wc="${esc(x.k)}" data-wt="${esc(x.tab || "")}"><span class="jb-ic">${{ commit: "🎯", report: "📝", media: "📣" }[x.k] || "📌"}</span><span class="jb-main"><b>${esc(x.title)}</b><span class="jb-meta">hạn ${vnAt(x.due).hm}${x.sub ? ` · ${esc(x.sub)}` : ""}${late ? ` · <span class="jb-x">trễ ${minsTxt(Math.max(1, Math.floor((Date.now() - Date.parse(x.due)) / 6e4)))}</span>` : ""}</span></span><span class="pill ${late ? "bad" : "info"}">${late ? "Quá hạn" : "Mở ›"}</span></button>`;
const noteBtn = (j, late) => `<button type="button" class="btn block e-nhac${late ? " bad" : ""}" data-job="${j.id}">${esc(j.title.startsWith("🧹") ? j.title : "Nhớ: " + j.title)}${late ? `, trễ ${minsTxt(Math.max(1, Math.floor((Date.now() - Date.parse(j.due_at)) / 6e4)))}` : ""} ›</button>`;
const hm = (t) => vnAt(new Date(t).toISOString()).hm, reload = (t) => `<button type="button" class="hn-link" data-wk="reload">${t}</button>`;

export function workParts({ err, busy } = {}) {
  fit(); const today = vnToday(), none = { late: "", open: "", done: "", next: "", hist: "" };
  if (!W.jobs) return { ...none, head: `<div class="hn-h"><h2>Việc hôm nay</h2></div>${err ? `<div class="banner bad ev-err"><div><b>Chưa tải được việc của bạn.</b> ${esc(errMsg(err))} Tool đang tự tải lại.</div></div><button type="button" class="btn primary block" data-wk="reload">${busy ? "Đang tải lại…" : "Tải lại ngay"}</button>` : '<p class="hn-none ev-load">Đang tải việc của bạn…</p>'}` };
  const p = pick(W.jobs), card = (j) => (j._card ? comboCard(j, { today }) : jobCard(j, { today })), dc = dayCards(), cLate = dc.filter((x) => Date.parse(x.due) < Date.now()), cOpen = dc.filter((x) => Date.parse(x.due) >= Date.now()), nOver = p.over.length + p.overNotes.length + cLate.length, nOpen = cOpen.length + p.open.length + p.notes.length + W.legacy.length + enLeft(W.en);
  setWork(nBadge(p));
  const tile = (k, n, l, cls = "") => `<button type="button" class="ev-t ${cls}" data-jump="${k}"><b>${n}</b><span>${l}</span></button>`;
  const head = `<div class="hn-h"><h2>Việc hôm nay</h2>${reload(`Cập nhật ${hm(W.at)}, tải lại`)}</div>
    ${err ? `<p class="ev-err">${esc(errMsg(err))} Đây là danh sách lúc ${hm(W.at)}, tool đang tự tải lại.</p>` : ""}
    <div class="ev-4">${tile("late", nOver, "Đang trễ", nOver ? "bad" : "")}${tile("open", nOpen, "Cần làm")}${tile("done", p.done.length, "Đã xong")}${tile("next", p.next.length, "Sắp tới")}</div>`;
  const late = nOver ? `<h4 class="ev-bad">Đang trễ ${nOver} việc, làm ngay</h4><div class="jb-list">${cLate.map((x) => wc(x, true)).join("")}${p.over.map(card).join("")}${p.overNotes.map((j) => noteBtn(j, true)).join("")}</div>` : "";
  const sh = (W.shifts || []).find((x) => x.d === today), off = sh && !(sh.slots?.length || sh.ranges?.length);
  const why = nOver ? "" : p.done.length ? "Bạn đã xong hết việc hôm nay." : off ? "Hôm nay bạn nghỉ, không có việc." : W.shifts && !sh ? "Chưa thấy lịch ca hôm nay của bạn nên chưa có việc theo ca." : "Hôm nay bạn chưa có việc nào.";
  const open = nOpen ? `${nOver ? "<h4>Trong hôm nay</h4>" : ""}<div class="jb-list">${enCard(W.en)}${cOpen.map((x) => wc(x)).join("")}${p.open.map(card).join("")}${p.notes.map((j) => noteBtn(j)).join("")}${W.legacy.map(leg).join("")}</div>`
    : why ? `<p class="hn-none">${why}${W.shifts && !sh && !p.done.length ? ' <button type="button" class="hn-link" data-fix>Có đi làm? Bấm để sửa ca</button>' : ""}</p>` : "";
  const done = p.done.length ? `<h4>Đã xong hôm nay</h4>${p.done.map(doneRow).join("")}` : "";
  const next = p.next.length ? `<details class="e-more" data-k="jobs2"><summary>Sắp tới ${p.next.length} việc</summary><div class="jb-list">${p.next.map(card).join("")}</div></details>` : "";
  const h = W.hist && histRows(W.hist), nm = (h || []).filter((g) => g.nm).length;
  const hist = !h ? (W.histBad ? `<h4>Việc trễ ${HIST} ngày qua</h4><p class="hn-none">Chưa tải được phần này. ${reload("Tải lại")}</p>` : "") : !h.length ? `<h4>Việc trễ ${HIST} ngày qua</h4><p class="hn-none">Không có việc nào nộp trễ hay bỏ lỡ.</p>`
    : `<h4>Việc trễ ${HIST} ngày qua: ${[h.length - nm ? `${h.length - nm} lần nộp trễ` : "", nm ? `${nm} lần bỏ lỡ` : ""].filter(Boolean).join(", ")}</h4>${h.slice(0, 3).map(histRow).join("")}
      ${h.length > 3 ? `<details class="e-more" data-k="tre7"><summary>Xem thêm ${h.length - 3} lần trước đó</summary>${h.slice(3).map(histRow).join("")}</details>` : ""}${nm ? '<p class="hn-note">Việc bỏ lỡ đã khoá, cần nộp bù thì nhờ quản lý mở lại.</p>' : ""}`;
  return { head, late, open, done, next, hist };
}

export function markSeen() {
  const ids = (W.jobs || []).filter((j) => j.status === "todo" && !j.seen_at).map((j) => j.id);
  if (!ids.length || S.me.viewAs || document.visibilityState !== "visible") return;
  W.jobs.forEach((j) => { if (j.status === "todo") j.seen_at ||= new Date().toISOString(); }); rpc("job_seen", { p_ids: ids }).catch(() => {});
}
