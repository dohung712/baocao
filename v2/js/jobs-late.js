// D136 (23/12/2026, chủ quản): mục VIỆC TRỄ cho QL. Bảng việc chỉ tính trong ngày nên việc trễ hôm trước không hiện ở đâu.
//  • lateTab: Việc → Theo dõi → Việc trễ: ai đang trễ chưa nộp (Nhắc từng bạn), đã bỏ lỡ, đã nộp nhưng trễ (7 ngày)
//  • lateLine: 1 dòng ở đầu 🏠 Hôm nay của QL · carryOver: dòng "chưa nộp từ hôm trước" trên bảng việc gửi LINE
import { esc, toast, confirmBox, vnToday, addDays, shortName, dow, dm } from "./ui.js";
import { sb, callFn, errMsg, setting, staffById, visibleStaff } from "./store.js";
import { stateOf, vnAt, whenTxt, minsTxt, openManage } from "./jobs-common.js";
import { CARDS } from "./combo.js";

const DAYS = 7;
const cut = (t, n = 46) => (t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t);
const nm = (id) => shortName(staffById(id)?.name || id);
export const lateTitle = (j) => `${CARDS[j.combo?.k] ? CARDS[j.combo.k][1] + ": " : ""}${String(j.title || "").replace(/\s+/g, " ").trim()}`;
// Lần 1 bỏ lỡ nhưng đã báo lần 2 / cho nộp bù thì việc mới thay cho nó → không đếm 2 lần
const replaced = (j) => j.status === "missed" && /đã báo lần 2|Cho nộp bù/i.test(j.note || "");

// { over: đang trễ còn nộp được, missed: đã khoá, late: đã nộp trễ }, cũ nhất trước
export async function loadLate(days = DAYS, now = Date.now()) {
  // D149: chưa nộp thì không cắt theo ngày (việc cam kết thi đua nợ 4–5 ngày vẫn phải thấy); bỏ lỡ, nộp trễ thì 7 ngày
  const q = () => sb.from("jobs").select("*").lt("due_at", new Date(now).toISOString()).eq("excused", false).eq("info", false).order("due_at").limit(1000), week = () => q().gte("due_at", `${addDays(vnToday(), 1 - days)}T00:00:00+07:00`);
  const res = await Promise.all([q().eq("status", "todo"), week().eq("status", "missed"), week().eq("status", "done").gt("late_min", 0)]), bad = res.find((r) => r.error);
  if (bad) throw bad.error;
  const ids = new Set(visibleStaff().map((s) => String(s.id))), rows = res.flatMap((r) => r.data || []).filter((j) => ids.has(String(j.staff_id)) && !replaced(j));
  const pick = (k) => rows.filter((j) => stateOf(j, now) === k);
  return { over: pick("over"), missed: pick("missed"), late: pick("late") };
}
export function byStaff(list) {
  const m = new Map(); for (const j of list) m.set(j.staff_id, [...(m.get(j.staff_id) || []), j]);
  return [...m].map(([id, l]) => ({ id, l })).sort((a, b) => b.l.length - a.l.length || nm(a.id).localeCompare(nm(b.id), "vi"));
}

// ---------- 1 dòng ở trang Hôm nay của QL (D149: không có việc trễ vẫn hiện, kèm số 7 ngày, để QL luôn thấy mục này) ----------
export function lateLine({ over, missed, late }) {
  const p = byStaff(over);
  if (!p.length) return `<b>0</b><span>việc nhân viên đang trễ<small>${DAYS} ngày qua: ${late.length} việc nộp trễ, ${missed.length} việc bỏ lỡ</small></span><i aria-hidden="true">›</i>`;
  return `<b>${over.length}</b><span>việc nhân viên đang trễ<small>${p.slice(0, 4).map((x) => `${esc(nm(x.id))} ${x.l.length}`).join(", ")}${p.length > 4 ? ` và ${p.length - 4} bạn khác` : ""}</small></span><i aria-hidden="true">›</i>`;
}
export function openLate(go) { try { localStorage.setItem("thidua-v2-jobs", "late"); } catch { /* bỏ qua */ } go?.("jobs"); }

// ---------- dòng nợ hôm trước trên bảng việc gửi LINE ----------
export const carryOver = (over, date) => over.filter((j) => vnAt(j.due_at).date < date);
export function carryHtml(old) {
  if (!old.length) return "";
  return `<div style="font-size:11px;margin-top:5px;padding:4px 7px;background:#ffd9d3;border:2px solid #d93a2b;color:#a3170b;border-radius:6px;width:0;min-width:100%;box-sizing:border-box"><b>⚠️ Chưa nộp từ hôm trước: ${old.length} việc</b>${byStaff(old).map((x) => `<div><b>${esc(nm(x.id))}</b>: ${x.l.slice(0, 4).map((j) => `${esc(cut(lateTitle(j)))} (${dm(vnAt(j.due_at).date)})`).join("; ")}${x.l.length > 4 ? ` và ${x.l.length - 4} việc nữa` : ""}</div>`).join("")}</div>`;
}

// ---------- tab Việc trễ ----------
export async function lateTab(body, alive) {
  const { over, missed, late } = await loadLate(); if (!alive()) return;
  const now = Date.now(), h = Number(setting("JOB_MISS_HOURS", 24)) || 24, sent = new Set(), all = new Map([...over, ...missed, ...late].map((j) => [String(j.id), j]));
  const day = (j) => { const p = vnAt(j.due_at); return p.date === vnToday() ? `${p.hm} hôm nay` : `${p.hm} ${dow(p.date)} ${dm(p.date)}`; };
  const info = (j) => {
    if (j.status === "missed") return `hạn ${day(j)}, đã khoá`;
    if (j.status === "done") return `hạn ${day(j)}, nộp trễ ${minsTxt(j.late_min)}`;
    const end = Math.min(j.lock_at ? Date.parse(j.lock_at) : Infinity, Date.parse(j.due_at) + h * 36e5);
    return `hạn ${day(j)}, trễ ${minsTxt(Math.max(1, Math.floor((now - Date.parse(j.due_at)) / 6e4)))}${end > now ? `, còn nộp được tới ${day({ due_at: new Date(end).toISOString() })}` : ""}`;
  };
  const rows = (list, nudge) => byStaff(list).map(({ id, l }) => `<div class="lt-p"><div class="lt-h"><b>${esc(nm(id))}</b><span>${l.length} việc</span>${nudge ? `<button type="button" class="btn small" data-nudge="${esc(id)}">Nhắc</button>` : ""}</div>
    ${l.map((j) => `<button type="button" class="lt-j" data-late="${j.id}"><b>${esc(lateTitle(j))}</b><small>${esc(info(j))}</small></button>`).join("")}</div>`).join("");
  const fold = (k, title, list) => `<details class="hn-card hn-jobs" data-k="${k}"><summary><span class="hn-t"><b>${title}</b><small>${DAYS} ngày gần nhất</small></span><span class="hn-n"><b>${list.length}</b></span><i aria-hidden="true">›</i></summary><div class="lt-b">${rows(list) || '<p class="hn-none">Không có việc nào.</p>'}</div></details>`;
  const n = byStaff(over).length, el = document.createElement("div"); el.className = "hn lt";
  el.innerHTML = `<section class="hn-card"><div class="hn-h"><h2>Đang trễ, chưa nộp</h2><span>${over.length ? `${over.length} việc, ${n} bạn` : ""}</span></div>
      ${rows(over, true) || '<p class="hn-none">Không có việc nào đang trễ.</p>'}${n > 1 ? `<div class="hn-foot"><button type="button" class="hn-link" data-all>Nhắc cả ${n} bạn</button></div>` : ""}</section>
    ${fold("missed", "Đã bỏ lỡ", missed)}${fold("late", "Đã nộp nhưng trễ", late)}
    <p class="hn-note">Quá hạn ${h} giờ mà chưa nộp thì việc bị khoá và tính là bỏ lỡ; việc theo cam kết thi đua thì giữ tới khi làm xong hoặc hết vòng. Chạm vào từng việc để xem, đổi hạn, mở lại hoặc miễn.</p>`;
  body.replaceChildren(el);
  const nudge = async (id) => {
    const l = over.filter((j) => String(j.staff_id) === String(id));
    const r = await callFn("push", { mode: "send", ids: [id], title: `Bạn có ${l.length} việc trễ`, body: `${l.slice(0, 4).map((j) => `${lateTitle(j)} (hạn ${whenTxt(j.due_at)})`).join("\n").slice(0, 300)}\nMở tool để nộp ngay`, tag: "ql-remind", jobs: l.map((j) => Number(j.id)) });
    sent.add(String(id)); const b = el.querySelector(`[data-nudge="${CSS.escape(String(id))}"]`); if (b) { b.disabled = true; b.textContent = "Đã nhắc"; } return r;
  };
  el.onclick = async (e) => {
    const b = e.target.closest("[data-nudge]");
    if (b) { b.disabled = true; try { const r = await nudge(b.dataset.nudge); toast(r?.message || "Đã nhắc", 3500); } catch (x) { b.disabled = false; toast(errMsg(x), 4500); } return; }
    if (e.target.closest("[data-all]")) {
      const left = byStaff(over).filter((x) => !sent.has(String(x.id))); if (!left.length) return toast("Đã nhắc hết rồi");
      if (!(await confirmBox("Nhắc tất cả?", `Gửi thông báo cho ${left.length} bạn đang trễ việc, mỗi bạn nhận đúng việc của mình.`, "Nhắc"))) return;
      let ok = 0; for (const x of left) { try { await nudge(x.id); ok++; } catch { /* bỏ qua người lỗi */ } }
      return toast(`Đã nhắc ${ok}/${left.length} bạn`, 3500);
    }
    const j = e.target.closest("[data-late]"); if (j && (await openManage(all.get(j.dataset.late))) && alive()) await lateTab(body, alive);
  };
}
