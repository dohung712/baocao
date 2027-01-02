// D126 (tách từ pages/qlhome.js D124): khối số dùng chung cho trang Hôm nay của QL và của NV — mỗi khối 1 số lớn
import { esc, dm } from "./ui.js";
import { aim } from "./goal.js";
import { DAY_MAX, revDay } from "./week-lib.js";
import { groupMon } from "./lib-mon.js";
import { tr } from "./bi-brief.js";

export const CHN = { TGD: "TGDĐ", AAR: "Topzone" };
export const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
export const pct = (v) => (num(v) === null ? "—" : Math.round(Number(v)) + "%");
// "115 tr" / "1,49 tỷ" → tách số và đơn vị để số được in to
export const big = (v) => { const [n, u] = tr(v).split(" "); return `${n}${u ? `<small>${u}</small>` : ""}`; };
export const hm = (iso) => new Date(Date.parse(iso) + 7 * 36e5).toISOString().slice(11, 16);

// ---------- Doanh thu từng siêu thị ----------
export function storePlan(p, goal) {
  if (!p?.target) return null;
  const to = aim(p.target, goal), gap = Math.max(0, to - p.actual), d = revDay(p, goal), need = d?.need ?? 0;   // D177
  const st = !gap ? "done" : p.fcPct === null ? "" : p.fcPct >= goal ? "ok" : p.fcPct >= 100 ? "warn" : "bad";
  return { to, gap, need, st, over: !!d?.over, capped: !!d?.capped };
}
export const ST = { done: ["ok", "Đã về đích"], ok: ["ok", "Trên đích"], warn: ["warn", "Cần đẩy thêm"], bad: ["bad", "Đang chậm"], "": ["", ""] };
// D177 1 câu dưới số cần bán: số đó tính theo đâu, đang bán bao nhiêu
export const dayWhy = (g, goal, pace) => `${g.over ? `Mức thấp nhất mỗi ngày của đích ${pct(goal)}` : g.capped ? `Tối đa ${DAY_MAX}% target ngày` : `Để cuối tháng đạt ${pct(goal)}`}${pace ? `. Đang bán ${tr(pace)}/ngày` : ""}`;
export function storeCard(ch, bi, goal) {
  const p = bi.rev?.[ch], g = storePlan(p, goal);
  if (!g) return `<article class="hn-goal"><div class="hn-gh"><b>${CHN[ch]}</b></div><p class="hn-none">Chưa có ảnh Doanh thu tháng này.</p></article>`;
  const [cls, label] = ST[g.st], day = bi.day?.stores?.[ch], sold = num(day?.dt_qd), sub = dayWhy(g, goal, p.pace);
  return `<article class="hn-goal ${cls}"><div class="hn-gh"><b>${CHN[ch]}</b>${label ? `<span class="hn-st ${cls}">${label}</span>` : ""}</div>
    <p class="hn-cap">Hôm nay cần bán</p><p class="hn-big">${big(g.need)}</p><p class="hn-sub">${sub}</p>
    ${sold !== null ? `<div class="hn-day"><div class="hn-bar"><i style="width:${g.need ? Math.min(100, (sold * 100) / g.need) : 100}%"></i></div><p>Đã bán <b>${tr(sold)}</b>${day.at ? ` lúc ${hm(day.at)}` : ""}${g.need > sold ? `, còn <b>${tr(g.need - sold)}</b>` : ", đủ số hôm nay"}</p></div>` : ""}
    <div class="hn-month"><div class="hn-bar" title="Vạch đậm: mức cần có tới hết ngày ${p.el}"><i style="width:${Math.min(100, (p.actual * 100) / g.to)}%"></i><u style="left:${Math.min(100, (p.el * 100) / p.tot)}%"></u></div>
      <dl><div><dt>Đã bán</dt><dd>${tr(p.actual)}</dd></div><div><dt>Còn thiếu</dt><dd>${g.gap ? tr(g.gap) : "0"}</dd></div><div><dt>Đích ${pct(goal)}</dt><dd>${tr(g.to)}</dd></div><div><dt>Dự kiến</dt><dd>${pct(p.fcPct)}</dd></div></dl></div></article>`;
}

// ---------- Môn thi đua ----------
const amt = (x, v) => (x.qty ? String(v).replace(".", ",") : tr(v));
export function monRow(x) {
  if (x.g === "giu") return `<div class="hn-row"><div class="hn-t"><b>${esc(x.name)}</b><small>Dự kiến ${pct(x.fc)}, không bán thêm thì mai còn ${pct(x.zero)}</small></div><div class="hn-n"><b>${amt(x, x.need)}</b><small>tối thiểu hôm nay</small></div></div>`;
  if (x.g === "keo") return `<div class="hn-row"><div class="hn-t"><b>${esc(x.name)}</b><small>Dự kiến ${pct(x.fc)}, còn thiếu ${amt(x, Math.max(0, x.target - x.actual))} để đủ tháng</small></div><div class="hn-n"><b>${amt(x, x.per)}</b><small>mỗi ngày</small></div></div>`;
  return `<div class="hn-row"><div class="hn-t"><b>${esc(x.name)}</b><small>Đã ${amt(x, x.actual)} / ${amt(x, x.target)}</small></div><div class="hn-n"><b>${pct(x.fc)}</b><small>dự kiến</small></div></div>`;
}
// Nhóm môn của 1 siêu thị từ số BI đã tải; null = chưa có ảnh Thi đua đọc được
export function monOf(bi, ch, today) {
  const f = bi?.contest?.[ch]; if (!f) return null;
  return { ...groupMon((bi.contestRows || []).filter((r) => r.branch === ch), f.data_through, today), live: f.live || null };
}
export const lateNote = (through, yesterday, live = null) => (live ? `Số lúc ${hm(live)} ${dm(new Date(Date.parse(live) + 7 * 36e5).toISOString().slice(0, 10))}` : through && through < yesterday ? `Số tới hết ${dm(through)}, chưa có ${dm(yesterday)}` : `Số tới hết ${dm(through)}`);
