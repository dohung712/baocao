// D126 Cam kết hằng ngày — phần đọc / ghi dữ liệu (gọi từ notify mỗi 5 phút, cách tính ở dayplan-lib.ts)
//  • dayPlanTick: có thẻ BI mới → tính lại đề xuất hôm nay cho NV chưa nhận · có số BI của ngày đã qua → tự chấm
//  • shiftDigests: 3 tin mỗi ca (đầu, giữa, cuối)
import { rest, rpc, vnParts, addDays } from "./common.ts";
import { biAlias, matchAll } from "./bi.ts";
import { doneDay } from "./phone-lib.ts";
import type { PushData } from "./webpush.ts";
import { blocksOf, daysIn, digestText, enMissText, enWarnText, gradeOf, lateText, minOf, phaseAt, planOf, storeNeeds, toMin, withDry, withWeek } from "./dayplan-lib.ts";
import { streaks } from "./streak-lib.js";   // D151
import { goalRev } from "./morning-lib.ts";
import { monGoal, powerOf, weekAssign, weekCon, weekEnd, weekRev, weekSplit } from "./week-lib.js";   // D132 mục tiêu tuần

const APP = "https://dohung712.github.io/baocao/v2/";
const CH: Record<string, string> = { "TGDĐ": "TGD", "Topzone": "AAR" };
// dòng tổng cả siêu thị trên thẻ BI ("Topzone", "TGDĐ") trùng với doanh thu, không phải môn
const STORE_TOTAL = /^(topzone|tgdđ|tgdd|thế giới di động)$/i;
const inIds = (l: string[]) => l.map((x) => encodeURIComponent(`"${String(x).replace(/"/g, "")}"`)).join(",");
const n = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

export async function dayPlanTick(cfg: Record<string, any>) {
  if (cfg.DAY_PLAN === false) return null;
  const vn = vnParts(), today = vn.date, ym = today.slice(0, 7);
  if (vn.hm < "06:00" || vn.hm >= "22:00") return null;
  const end = weekEnd(today);
  const [staff, rows, heads, shifts, picks, powers, stores] = await Promise.all([
    rest("staff?select=id,dept&hidden=eq.false") as Promise<any[]>,
    rest(`day_commits?select=*&d=gte.${addDays(today, -6)}`) as Promise<any[]>,
    rest(`bi_files?select=id,staff_id,month,data_through,hold:data->_check->hold&kind=eq.staff_card&status=eq.ok&staff_id=not.is.null&data_through=gte.${addDays(today, -14)}&order=data_through.desc,processed_at.desc&limit=500`) as Promise<any[]>,
    rest(`shifts?select=staff_id,d,slots,ranges&d=gte.${today}&d=lte.${end}`) as Promise<any[]>,
    rest(`week_picks?select=branch,items,updated_at&week_end=eq.${end}`).catch(() => []) as Promise<any[]>,
    rest("staff_power?select=staff_id,power,updated_at").catch(() => []) as Promise<any[]>,
    rest(`bi_files?select=kind,channel,data_through,captured_at,processed_at,rev:data->revenue,view:data->>view,n:data->programs->0->>name,hold:data->_check->hold&kind=in.(store_revenue,store_contest)&status=eq.ok&channel=in.(TGD,AAR)&data_through=gte.${ym}-01&order=data_through.desc,captured_at.desc.nullslast,processed_at.desc&limit=60`).catch(() => []) as Promise<any[]>,
  ]);
  const store = (kind: string, ch: string) => stores.find((h) => h.kind === kind && h.channel === ch && h.hold !== true && (kind === "store_revenue" ? h.view !== "day" && h.rev : h.n));
  const conDay = (ch: string) => { const h = store("store_contest", ch); return h ? doneDay(h.data_through, h.captured_at) : null; };   // D152: ảnh giữa ngày → hôm nay vẫn còn bán
  // có số siêu thị mới, quản lý đổi môn hoặc bạn đổi sức bán sau lần tính trước → tính lại cho bạn chưa nhận
  const stamp = Math.max(0, ...[...picks, ...powers].map((x) => Date.parse(x.updated_at)), ...["TGD", "AAR"].flatMap((c) => [store("store_revenue", c), store("store_contest", c)]).filter(Boolean).map((x) => Date.parse(x.processed_at)));
  const stale = (r: any) => !!r && !r.accepted_at && Date.parse(r.updated_at) < stamp;
  for (const h of heads) h.month = String(h.month || "").slice(0, 7);   // có thẻ ghi "2026-12-01" → trước đây bị bỏ qua, bạn đó không có đề xuất
  const ok = heads.filter((h) => h.hold !== true && h.data_through), nv = staff.filter((s) => CH[s.dept]);
  const off = new Set(shifts.filter((s) => s.d === today && !s.slots?.length && !s.ranges?.length).map((s) => String(s.staff_id)));
  const newest = (id: string) => ok.find((h) => String(h.staff_id) === id && h.month === ym);
  const now = new Map(rows.filter((r) => r.d === today).map((r) => [String(r.staff_id), r]));
  const todo = nv.map((s) => ({ s, h: newest(String(s.id)) })).filter(({ s, h }) => {
    const r = now.get(String(s.id)); if (off.has(String(s.id)) && !r) return false;
    return !r || stale(r) || (!r.accepted_at && h && (h.data_through > (r.through || "") || !(r.items || []).length));   // chưa có môn (bảng thi đua siêu thị thiếu số) → tính lại
  });
  // ngày đã qua chưa chấm: c1 = thẻ đầu tiên có số tới hết ngày đó (cùng tháng), c0 = thẻ ngay trước
  const judge = rows.filter((r) => r.d < today && !r.graded_at).map((r) => {
    const my = ok.filter((h) => String(h.staff_id) === String(r.staff_id) && h.month === r.d.slice(0, 7)), after = my.filter((h) => h.data_through >= r.d);
    return { r, c1: after[after.length - 1] ? my.find((h) => h.data_through === after[after.length - 1].data_through) : null, c0: my.find((h) => h.data_through < r.d) || null };
  });
  const ready = judge.filter((x) => x.c1), lost = judge.filter((x) => !x.c1 && x.r.d < addDays(today, -4));
  if (!todo.length && !ready.length && !lost.length) return null;

  const ids = [...new Set([...(todo.length ? nv.map((s) => newest(String(s.id))?.id) : []), ...ready.flatMap((x) => [x.c1!.id, x.c0?.id])].filter(Boolean))];
  const [cards, alias, sc0, mt, dryRaw] = await Promise.all([
    ids.length ? rest(`bi_files?select=id,staff_id,channel,month,data_through,data&id=in.(${ids.join(",")})`) as Promise<any[]> : Promise.resolve([] as any[]),
    biAlias(),
    rest("store_contest?select=name,type,target,actual,forecast,branch&branch=in.(TGD,AAR)") as Promise<any[]>,
    rest(`monthly_targets?select=staff_id,revenue_target&month=eq.${ym}-01`) as Promise<any[]>,
    todo.length ? rpc("_streak_data").catch((e) => { console.error("chuỗi 7 ngày:", (e as Error).message); return null; }) : null,   // D151: lỗi thì vẫn đề xuất như cũ
  ]);
  const sc = sc0.filter((r, i) => sc0.findIndex((x) => x.branch === r.branch && x.name === r.name) === i);   // 2 lượt đọc BI ghi chồng nhau làm trùng dòng → 1 môn bị giao 2 lần (23/12)
  const dry = new Map((dryRaw ? streaks(dryRaw, (id: string, m: string) => minOf(cfg.STAFF_MIN, id, m)) : []).map((p: any) => [p.id, p.flags.map((x: any) => ({ n: x.name, d: x.dry }))]));
  const split = cfg.CONTEST_BI_SPLIT || {}, deptOf = new Map(staff.map((s) => [String(s.id), String(s.dept || "")]));
  // thẻ BI → { through, el, tot, sold, target, progs } với tên môn và target môn theo bảng thi đua siêu thị (target NV = target siêu thị ÷ số NV, đúng cách BI chia)
  const shape = (c: any) => {
    const dept = deptOf.get(String(c.staff_id)) || "", ch = CH[dept] || c.channel, st = sc.filter((r) => r.branch === ch && Number(r.target) > 0), d = c.data || {}, s = d.staff || {}, k = Number(split[dept]) || 0;
    const names = [...(d.programs || []).map((p: any) => [String(p.name), n(p.pct)]), ...(d.nodata_programs || []).map((x: any) => [String(x), 0])].filter((x) => x[1] !== null && (x[1] as number) <= 2000) as [string, number][];
    const hit = matchAll(names.map((x) => alias(x[0])), st), progs: any[] = [];
    names.forEach(([, p], i) => { const it: any = hit[i]; if (it && k && !STORE_TOTAL.test(it.name.trim()) && !progs.some((x) => x.n === it.name)) progs.push({ n: it.name, p, b: Math.round((Number(it.target) / k) * 1000) / 1000, sl: it.type === "SỐ LƯỢNG" }); });
    return { through: c.data_through, el: n(d.days_elapsed) ?? Number(c.data_through.slice(8)), tot: n(d.days_total) ?? daysIn(c.data_through), sold: n(s.revenue_qd) ?? 0, target: n(s.revenue_target), progs };
  };
  const byId = new Map(cards.map((c) => [c.id, shape(c)])), out: Record<string, number> = {};

  if (todo.length) {
    const needs = new Map(["TGD", "AAR"].map((ch) => [ch, storeNeeds(sc.filter((r) => r.branch === ch), conDay(ch) || addDays(today, -1))]));
    const t0 = (id: string) => n(mt.find((x) => String(x.staff_id) === id)?.revenue_target);
    const cardOf = (id: string) => { const h = newest(id), t = t0(id); return h ? byId.get(h.id) : t && Number(today.slice(8)) <= 3 ? { through: null, el: 0, tot: daysIn(today), sold: 0, target: t, progs: [] } : null; };   // đầu tháng chưa có thẻ: chia đều target tháng
    // D132: phần còn thiếu tới hết chủ nhật của từng siêu thị → chia theo giờ làm × sức bán
    const week = new Map<string, any>(), defs = Array.isArray(cfg.SHIFT_SLOTS) ? cfg.SHIFT_SLOTS.map(String) : [], goal = goalRev(cfg.STORE_GOAL, ym);
    if (cfg.WEEK_GOAL !== false) for (const dept of Object.keys(CH)) {
      const ch = CH[dept], rv = store("store_revenue", ch), k = Number(split[dept]) || 0;
      const wr: any = rv ? weekRev({ actual: rv.rev.dt_qd, target: rv.rev.target, forecast: rv.rev.forecast }, rv.data_through, today, goal) : null;
      const wc: any = weekCon(sc.filter((r) => r.branch === ch), conDay(ch), today, picks.find((x) => x.branch === ch)?.items || null, monGoal(cfg.STORE_GOAL, ym, ch));
      if (!wr && !wc) continue;
      const people = nv.filter((s) => s.dept === dept).map((s) => {
        const id = String(s.id), c: any = cardOf(id); if (!c?.target) return null;
        const hours: Record<string, number> = {}; for (const x of shifts) if (String(x.staff_id) === id) hours[x.d] = blocksOf(x.slots, x.ranges, defs).reduce((a: number, b: any) => a + b[1] - b[0], 0) / 60 || (x.slots?.length || x.ranges?.length ? 9 : 0);
        const pw: any = powerOf({ t: c.target, a: c.sold, el: c.el, tot: c.tot }, minOf(cfg.STAFF_MIN, id, ym), n(powers.find((x) => String(x.staff_id) === id)?.power));
        return { id, hours, power: pw?.power || 0, progs: c.progs as any[] };
      }).filter(Boolean) as any[];
      const sp: any = weekSplit(wr ? wr.per * wr.left : 0, people, today, end);
      const give: Map<string, any[]> = wc && k ? weekAssign(wc.pick.map((x: any) => ({ name: x.name, sl: x.sl, need: x.per * wc.left * sp.share })), people.map((p) => ({ id: p.id, w: sp.by.get(p.id).w, pct: Object.fromEntries(p.progs.map((x: any) => [x.n, x.p])) }))) : new Map();
      for (const p of people) week.set(p.id, { end, rev: sp.by.get(p.id).today, power: p.power, items: (give.get(p.id) || []).map((x: any) => { const g = p.progs.find((y: any) => y.n === x.n), t = wc.all.find((y: any) => y.name === x.n)?.target || 0; return { ...x, p: g?.p ?? null, b: g?.b ?? Math.round((t / k) * 1000) / 1000 }; }) });
    }
    const ups = todo.map(({ s }) => {
      const id = String(s.id), card = cardOf(id);
      const p = card ? withDry(withWeek(planOf(card, minOf(cfg.STAFF_MIN, id, ym), needs.get(CH[s.dept])), week.get(id)), card, dry.get(id) as any[]) : null;
      return p && (stale(now.get(id)) || p.items.length || !now.has(id) || now.get(id).through !== p.through) ? { d: today, staff_id: id, wk: null, ...p, updated_at: new Date().toISOString() } : null;
    }).filter(Boolean) as any[];
    const fresh = ups.filter((x) => !now.has(x.staff_id));
    if (fresh.length) await rest("day_commits?on_conflict=d,staff_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify(fresh) });
    for (const x of ups.filter((y) => now.has(y.staff_id))) await rest(`day_commits?d=eq.${today}&staff_id=eq.${encodeURIComponent(x.staff_id)}&accepted_at=is.null`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(x) });   // vừa bấm nhận thì giữ nguyên
    if (ups.length) out.plan = ups.length;
  }
  const patch = (r: any, v: unknown) => rest(`day_commits?d=eq.${r.d}&staff_id=eq.${encodeURIComponent(r.staff_id)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(v) });
  for (const { r, c0, c1 } of ready) { await patch(r, { ...gradeOf(r, c0 ? byId.get(c0.id) : null, byId.get(c1!.id)), graded_at: new Date().toISOString() }); out.graded = (out.graded || 0) + 1; }
  for (const { r } of lost) await patch(r, { graded_at: new Date().toISOString() });   // quá 4 ngày không có ảnh BI → thôi chờ
  return Object.keys(out).length ? out : null;
}

// D131: nhắc trước khi hết hạn nhận cam kết 15 phút · báo khi đã ghi trễ (SQL commit_late_tick tự đếm lần, trừ sao, khoá tuần)
export async function commitLate() {
  const r = (await rpc("commit_late_tick")) || {}, out: { staff_id: string; data: PushData }[] = [];
  for (const x of r.warn || []) out.push({ staff_id: String(x.staff_id), data: { title: `Nhận cam kết trước ${x.due}`, body: "Mở tool, bấm Nhận cam kết rồi gửi ảnh lên nhóm LINE. Quá giờ sẽ ghi là trễ.", url: APP + "#today", tag: "dc-due", kind: "manual" } as PushData });
  for (const x of r.late || []) out.push({ staff_id: String(x.staff_id), data: { ...lateText(x), url: APP + "#today", tag: "dc-late", kind: "manual" } as PushData });
  return out;
}

// D139: Tiếng Anh cho Topzone. SQL en_tick giao bài, ghi quên; ở đây chỉ soạn tin (nhắc 20:30, sáng hôm sau báo quên)
export async function enTick() {
  const r = (await rpc("en_tick")) || {}, out: { staff_id: string; data: PushData }[] = [];
  for (const x of r.warn || []) out.push({ staff_id: String(x.staff_id), data: { ...enWarnText(x), url: APP + "#english", tag: "en-due", kind: "manual" } as PushData });
  for (const x of r.miss || []) out.push({ staff_id: String(x.staff_id), data: { ...enMissText(x), url: APP + "#english", tag: "en-miss", kind: "manual" } as PushData });
  return out;
}

// 3 tin mỗi ca. cardify: gộp các dòng của thẻ việc thành 1 mục (notify/jobs.ts). Mỗi tin 1 lần / NV / ngày (job_nudges)
export async function shiftDigests(vn: { date: string; hm: string }, cardify: (l: any[]) => any[]) {
  const [slots, shifts, pg, mem] = await Promise.all([
    rest("settings?select=value&key=eq.SHIFT_SLOTS").then((r: any[]) => (r[0]?.value || []).map(String)),
    rest(`shifts?select=staff_id,slots,ranges&d=eq.${vn.date}`) as Promise<any[]>,
    rest(`pg_schedule?select=staff_id,off,ranges&d=eq.${vn.date}`).catch(() => []) as Promise<any[]>,
    rest("memberships?select=staff_id,role&active=eq.true&staff_id=not.is.null") as Promise<any[]>,
  ]);
  const pgBy = new Map(pg.map((p) => [String(p.staff_id), p])), role = new Map(mem.map((m) => [String(m.staff_id), m.role])), now = toMin(vn.hm);
  const shBy = new Map(shifts.map((s) => [String(s.staff_id), s]));
  // PG theo giờ đăng ký, NV theo lịch ca; chưa có lịch thì tính 09:00–21:00 (tin chỉ gửi khi có việc hoặc có cam kết)
  const blocks = (id: string) => { const p = pgBy.get(id), s = shBy.get(id); return p ? (p.off ? [] : blocksOf([], p.ranges, slots)) : s ? blocksOf(s.slots, s.ranges, slots) : role.get(id) === "employee" ? [[540, 1260]] : []; };
  const due = [...role.keys()].map((id) => ({ id, ph: phaseAt(blocks(id), now) }))
    .filter((x) => x.ph && (x.ph.k === "shift" || role.get(x.id) === "employee"));   // QL chỉ nhận tin đầu ca như cũ
  if (!due.length) return [];
  const ids = inIds(due.map((x) => x.id));
  const sent = new Set(((await rest(`job_nudges?select=staff_id,kind&d=eq.${vn.date}&staff_id=in.(${ids})`)) as any[]).map((x) => x.staff_id + "|" + x.kind));
  const todo = due.filter((x) => !sent.has(x.id + "|" + x.ph!.k));
  if (!todo.length) return [];
  const t0 = encodeURIComponent(`${vn.date}T00:00:00+07:00`), t1 = encodeURIComponent(`${addDays(vn.date, 1)}T00:00:00+07:00`), my = inIds(todo.map((x) => x.id));
  const [jobs, plans, logs, eng] = await Promise.all([
    rest(`jobs?select=id,staff_id,title,due_at,combo,checklist&status=eq.todo&excused=eq.false&staff_id=in.(${my})&due_at=gte.${t0}&due_at=lt.${t1}&order=due_at&limit=1000`) as Promise<any[]>,
    rest(`day_commits?select=*&staff_id=in.(${my})&d=gte.${addDays(vn.date, -4)}&order=d.desc`) as Promise<any[]>,
    rest(`push_log?select=staff_id&held=eq.true&read_at=is.null&staff_id=in.(${my})&at=gte.${encodeURIComponent(new Date(Date.now() - 864e5).toISOString())}&limit=1000`).catch(() => []) as Promise<any[]>,
    rest(`en_days?select=staff_id,d,n&done_at=is.null&free=is.false&ahead=is.false&staff_id=in.(${my})&order=n`).catch(() => []) as Promise<any[]>,   // D139
  ]);
  const enOf = (id: string) => { const l = eng.filter((x) => String(x.staff_id) === id); return l.some((x) => x.d === vn.date) ? { n: l[0].n, c: l.length, hm: "23:00" } : null; };
  await rest("job_nudges?on_conflict=staff_id,d,kind", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify(todo.map((x) => ({ staff_id: x.id, d: vn.date, kind: x.ph!.k }))) });
  return todo.map(({ id, ph }) => {
    const raw = jobs.filter((j) => String(j.staff_id) === id), mine = plans.filter((p) => String(p.staff_id) === id);
    const l = cardify(raw.filter((j) => j.combo?.k !== "nhac")).map((j) => ({ title: j.title, hm: vnParts(new Date(j.due_at)).hm, over: Date.parse(j.due_at) < Date.now() }));
    const t = digestText({ k: ph!.k, end: ph!.end, plan: mine.find((p) => p.d === vn.date) || null, prev: mine.find((p) => p.d < vn.date && p.verdict) || null, jobs: l,
      remind: raw.filter((j) => j.combo?.k === "nhac").map((j) => String(j.title).replace(/^🧹\s*/, "")), held: logs.filter((x) => String(x.staff_id) === id).length, en: enOf(id) });
    return t ? { staff_id: id, data: { ...t, url: APP + "#today", tag: "shift-" + ph!.k, kind: "shift", jobs: raw.map((j) => Number(j.id)) } as PushData } : null;
  }).filter(Boolean) as { staff_id: string; data: PushData }[];
}
