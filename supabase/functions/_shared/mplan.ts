// D81 🎯 Nhắc kế hoạch triển khai của quản lý (cron advisor 10 phút / lần, 07:00–22:30):
//  • Tổng hợp theo giờ MPLAN_REMIND_TIMES (mặc định 07:45, 14:00, 20:00): quá hạn + còn lại hôm nay (lượt sáng kèm 2 ngày tới)
//  • Từng việc: nhắc khi còn ≤ 2 giờ và khi vừa quá hạn (mỗi lần 1 tin)
//  Chỉ gửi cho quản lý (thông báo đẩy) và chủ quản (Telegram TGBOT_ADMINS). Chống trùng bằng bảng mplan_sent.
import { rest, vnParts, addDays } from "./common.ts";
import { pushMany } from "./webpush.ts";
import { tgSend } from "./qlpost.ts";
import { tgOn } from "./tg-on.ts";   // D175

const APP = "https://dohung712.github.io/baocao/v2/";
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const dowOf = (d: string) => new Date(d + "T00:00:00Z").getUTCDay();
type Occ = { it: any; d: string; at: number };

// Các lần chưa làm trong [from, to] (cùng quy tắc với v2/js/lib-plan.js)
export function openOccs(items: any[], done: any[], from: string, to: string): Occ[] {
  const set = new Set(done.map((x) => `${x.item_id}|${x.d}`)), out: Occ[] = [];
  for (const it of items) {
    if (it.kind !== "task" || !it.remind) continue;
    const ds: string[] = [];
    if (it.repeat === "once") { if (it.status !== "done" && it.due_date && it.due_date <= to) ds.push(it.due_date); }
    else {
      const a = it.start_date && it.start_date > from ? it.start_date : from, b = it.due_date && it.due_date < to ? it.due_date : to;
      for (let d = a; d <= b; d = addDays(d, 1)) if ((it.repeat === "daily" || (it.dows || []).includes(dowOf(d))) && !set.has(`${it.id}|${d}`)) ds.push(d);
    }
    for (const d of ds) out.push({ it, d, at: Date.parse(`${d}T${it.due_hm}:00+07:00`) });
  }
  return out.sort((a, b) => a.at - b.at || a.it.prio - b.it.prio);
}
// Ảnh chụp Kế hoạch của quản lý cho các AI hỏi đáp (assistant, Cố vấn): việc 1 lần đã quá hạn + việc chưa xong từ 2 ngày trước tới 7 ngày tới
export async function planSnapshot(max = 80) {
  const today = vnParts().date;
  const [items, done] = await Promise.all([
    rest("mplan_item?select=*&kind=eq.task&limit=1000") as Promise<any[]>,
    rest(`mplan_done?select=item_id,d&d=gte.${addDays(today, -3)}&limit=5000`) as Promise<any[]>,
  ]);
  const occ = openOccs(items.map((i) => ({ ...i, remind: true })), done, addDays(today, -2), addDays(today, 7));
  return {
    tong_chua_xong: occ.length,
    danh_sach: occ.slice(0, max).map((o) => ({ viec: o.it.title, phu_trach: o.it.pic || "QL", sieu_thi: o.it.store || "cả 2", han: `${o.it.due_hm} ${dm(o.d)}`, tinh_trang: o.d < today ? "quá hạn" : o.d === today ? "hôm nay" : "sắp tới", nguon: o.it.src || "" })),
  };
}
const line = (o: Occ) => `${o.it.prio === 1 ? "🔴" : "•"} ${o.it.title}${o.it.store ? ` [${o.it.store}]` : ""} — ${o.it.due_hm} ${dm(o.d)}`;
export function digestMsg(list: Occ[], today: string, now: number, morning: boolean) {
  const missed = list.filter((o) => o.at < now), over = missed.filter((o) => !missed.some((x) => x.it.id === o.it.id && x.at > o.at)), td = list.filter((o) => o.at >= now && o.d === today), soon: Occ[] = [], seen = new Set();
  for (const o of list) if (o.d > today && o.it.repeat !== "daily" && (morning || (o.it.prio === 1 && o.d <= addDays(today, 1))) && !seen.has(o.it.id)) { seen.add(o.it.id); soon.push(o); }
  if (!over.length && !td.length && !soon.length) return null;
  const sec = (h: string, l: Occ[], n: number) => (l.length ? [``, `${h} (${l.length})`, ...l.slice(0, n).map(line), ...(l.length > n ? [`… và ${l.length - n} việc nữa`] : [])] : []);
  return { title: `🎯 Kế hoạch: ${over.length} quá hạn · ${td.length} việc hôm nay`, text: [`🎯 KẾ HOẠCH QUẢN LÝ ${dm(today)}`, ...sec("⛔ Quá hạn", over, 10), ...sec("🔥 Còn lại hôm nay", td, 12), ...sec("📆 Sắp tới", soon, 8)].join("\n"), top: [...over, ...td, ...soon] };
}

async function claim(keys: string[]): Promise<Set<string>> {
  if (!keys.length) return new Set();
  const r: any[] = await rest("mplan_sent?on_conflict=key&select=key", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" }, body: JSON.stringify(keys.map((key) => ({ key }))) });
  return new Set(r.map((x) => x.key));
}
export async function send(title: string, body: string, text: string, tag: string, tele = true) {
  const tg = !tele ? 0 : await tgSend(`${text}\n\nMở kế hoạch: ${APP}#plan`).catch(() => 0);
  const mgr: any[] = await rest("memberships?select=staff_id&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null").catch(() => []);
  const push = mgr.length ? await pushMany([...new Set(mgr.map((m) => m.staff_id))].map((staff_id) => ({ staff_id, data: { title, body: body.slice(0, 230), url: APP + "#plan", tag, kind: "manual" } }))).catch(() => 0) : 0;
  return { tg, push };
}

export async function mplanTick(cfg: Record<string, any>, force = false) {
  const vn = vnParts(), now = Date.now();
  if (!force && (vn.hm < "07:00" || vn.hm > "22:30")) return null;
  const items: any[] = await rest("mplan_item?select=*&kind=eq.task&remind=eq.true&limit=1000");
  if (!items.length) return null;
  const done: any[] = await rest(`mplan_done?select=item_id,d&d=gte.${addDays(vn.date, -3)}&limit=5000`);
  const open = openOccs(items, done, addDays(vn.date, -2), addDays(vn.date, 2));
  const out: Record<string, unknown> = {};
  // 1) sắp tới hạn / vừa quá hạn (chỉ việc hạn hôm nay, tạo trước giờ hạn)
  const todays = open.filter((o) => o.d === vn.date && Date.parse(o.it.created_at) < o.at);
  const soon = todays.filter((o) => o.at > now && o.at - now <= 120 * 60000), over = todays.filter((o) => o.at <= now);
  const got = await claim([...soon.map((o) => `soon:${o.it.id}:${o.d}`), ...over.map((o) => `over:${o.it.id}:${o.d}`)]);
  const s = soon.filter((o) => got.has(`soon:${o.it.id}:${o.d}`)), v = over.filter((o) => got.has(`over:${o.it.id}:${o.d}`));
  if (s.length || v.length) {
    const title = v.length ? `⛔ ${v.length} việc vừa quá hạn${s.length ? ` · ${s.length} sắp tới hạn` : ""}` : `⏰ ${s.length} việc sắp tới hạn`;
    const text = [title.toUpperCase(), ...(v.length ? ["", "⛔ Vừa quá hạn", ...v.map(line)] : []), ...(s.length ? ["", "⏰ Còn dưới 2 giờ", ...s.map(line)] : [])].join("\n");
    out.alert = await send(title, [...v, ...s].map((o) => o.it.title).join(" · "), text, "mplan-alert", tgOn(cfg, "mplan"));
  }
  // 2) tổng hợp theo giờ
  const times: string[] = (Array.isArray(cfg.MPLAN_REMIND_TIMES) && cfg.MPLAN_REMIND_TIMES.length ? cfg.MPLAN_REMIND_TIMES.map(String) : ["07:45", "14:00", "20:00"]).sort();
  const due = force ? times[0] : times.filter((t) => t <= vn.hm).pop();
  if (due) {
    const first = force || (await claim([`digest:${vn.date}:${due}`])).size > 0;
    if (first) {
      const m = digestMsg(open, vn.date, now, due === times[0]);
      if (m) out.digest = await send(m.title, m.top.slice(0, 4).map((o) => o.it.title).join(" · "), m.text, "mplan-digest", tgOn(cfg, "mplan"));
    }
  }
  return Object.keys(out).length ? out : null;
}
