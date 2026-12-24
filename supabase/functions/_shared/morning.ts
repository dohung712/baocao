// D127 Bản tin Gmail mỗi sáng: đọc dữ liệu + gửi qua Apps Script bản 8 (chỉ gửi tới Gmail của chính người cài Apps Script). Tắt: cài đặt MORNING_MAIL = false
import { rest, vnParts, addDays } from "./common.ts";
import { doneDay } from "./phone-lib.ts";   // D152 ảnh thi đua chụp giữa ngày chưa phải số hết ngày
import { drive, driveVersion } from "./drive.ts";
import { goalRev, lowStaff, mailDue, mailOf, MAIL_END, monNeed, storeNeed } from "./morning-lib.ts";

const APP = "https://dohung712.github.io/baocao/v2/", CH: [string, string][] = [["TGD", "TGDĐ"], ["AAR", "Topzone"]];
export async function morningMail(cfg: Record<string, any>, force = false) {
  const vn = vnParts(), today = vn.date, yest = addDays(today, -1), ym = today.slice(0, 7), kind = force ? "gmail-thu" : "gmail-sang";
  if (cfg.MORNING_MAIL === false || (!force && (vn.hm < "06:00" || vn.hm >= MAIL_END))) return null;
  if (!force && ((await rest(`notify_log?select=id&kind=eq.${kind}&ok=eq.true&period=eq.${today}&limit=1`)) as any[]).length) return null;
  if ((await driveVersion()) < 8) return null;   // Apps Script chưa có lệnh gửi mail
  const [heads, staff] = await Promise.all([
    rest(`bi_files?select=id,kind,channel,staff_id,data_through,captured_at,view:data->>view,n:data->programs->0->>name,hold:data->_check->hold&status=eq.ok&kind=in.(store_revenue,store_contest,staff_card)&data_through=gte.${addDays(today, -10)}&order=data_through.desc,processed_at.desc&limit=600`) as Promise<any[]>,
    rest("staff?select=id,name&hidden=eq.false") as Promise<any[]>,
  ]);
  const ok = heads.filter((h) => h.hold !== true && h.data_through <= yest), name = new Map(staff.map((s) => [String(s.id), String(s.name)]));
  const rev = (c: string) => ok.find((h) => h.kind === "store_revenue" && h.view !== "day" && h.channel === c), con = (c: string) => ok.find((h) => h.kind === "store_contest" && h.n && h.channel === c);
  const cards = new Map<string, any>(); for (const h of ok) if (h.kind === "staff_card" && name.has(String(h.staff_id)) && !cards.has(String(h.staff_id))) cards.set(String(h.staff_id), h);
  const missing: string[] = [];
  for (const [c, l] of CH) { if (rev(c)?.data_through !== yest) missing.push("Doanh thu " + l); if (doneDay(con(c)?.data_through, con(c)?.captured_at) !== yest) missing.push("Thi đua " + l); }
  for (const [id, h] of cards) if (h.data_through !== yest) missing.push("Thẻ " + name.get(id));
  if (!force && !mailDue(vn.hm, !missing.length && cards.size > 0)) return null;
  const ids = [...new Set([...CH.flatMap(([c]) => [rev(c)?.id, con(c)?.id]), ...[...cards.values()].map((h) => h.id)].filter(Boolean))];
  const full = new Map((ids.length ? (await rest(`bi_files?select=id,data_through,data&id=in.(${ids.join(",")})`)) as any[] : []).map((r) => [r.id, r]));
  const inM = (h: any) => h && String(h.data_through).slice(0, 7) === ym;   // ngày 1 đầu tháng: số hôm qua là của tháng trước, không dùng để tính đích tháng này
  const goal = goalRev(cfg.STORE_GOAL, ym);
  const stores = CH.map(([c, l]) => { const r = rev(c), k = con(c); return { name: l, need: inM(r) ? storeNeed(full.get(r.id)?.data, goal) : null, ...monNeed(k ? full.get(k.id)?.data?.programs : [], k?.data_through || yest, today) }; });
  const low = lowStaff([...cards].filter(([, h]) => inM(h)).map(([id, h]) => ({ id, name: name.get(id), data: full.get(h.id)?.data })), cfg.STAFF_MIN, ym);
  const jobs: any[] = await rest(`jobs?select=staff_id&status=in.(todo,missed)&info=eq.false&excused=eq.false&due_at=gte.${encodeURIComponent(yest + "T00:00:00+07:00")}&due_at=lt.${encodeURIComponent(today + "T00:00:00+07:00")}&limit=2000`);
  const cnt = new Map<string, number>(); for (const j of jobs) cnt.set(String(j.staff_id), (cnt.get(String(j.staff_id)) || 0) + 1);
  const m = mailOf({ today, through: yest, stores, low, missing, jobs: [...cnt].map(([id, n]) => ({ name: name.get(id) || id, n })).sort((a, b) => b.n - a.n) }, APP);
  let err = ""; try { await drive({ action: "mail", subject: m.subject, html: m.html }); } catch (e) { err = String((e as Error).message).slice(0, 200); }
  await rest("notify_log", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ kind: err ? kind + "-error" : kind, period: err || force ? `${today} ${vn.hm}` : today, ok: !err, detail: err || (missing.length ? `thiếu ${missing.length} ảnh` : "đủ ảnh") }) });
  return { sent: !err, missing: missing.length, ...(err ? { err } : {}) };
}
