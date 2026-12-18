// D47 🧹 Lịch vệ sinh tự vận hành (01/12/2026, chủ quản chốt):
//  • Vòng vệ sinh: NV TGDĐ + Topzone + PG đang hiện (trừ tài khoản QL / chủ quản). Mỗi ngày 1 người (clean_register).
//  • Hằng ngày CLEAN_AUTO_HM (09:00): còn NGÀY TRỐNG trong 2 ngày tới → giao việc "🧹 Đăng ký lịch vệ sinh" cho người ĐĂNG KÝ ÍT NHẤT tháng này
//    (nợ vệ sinh bù tính như đã ít hơn 1 lần); nhiều người cùng ít nhất → mỗi người 1 ngày trống KHÁC NHAU (ngày trống trong 14 ngày tới);
//    ưu tiên người có ca ngày đó; không giao cho ai đã hơn người ít nhất ≥ 2 lần (chênh lệch ≤ 2). Đăng ký (ngày bất kỳ) xong → việc tự xong.
//  • ĐÚNG HẠN = NV nộp đủ ảnh + bấm xác nhận báo cáo TRONG ngày vệ sinh (clean_report, report_date = ngày vệ sinh).
//  • TRỄ = qua hôm sau chưa có ảnh (hoặc nộp sang hôm sau) → nhắn Telegram chủ quản + thông báo QL ngay, 📥 Duyệt (clean_late, QL ✅ Bắt bù / 🆓 Miễn bù)
//    + NV bị giao ĐĂNG KÝ BỔ SUNG 2 NGÀY (2 việc "🧹 Vệ sinh bù 1/2, 2/2" — mỗi lần đăng ký mới xong 1 việc); QL Miễn bù → miễn cả 2. (02/12/2026, chủ quản chốt)
//  • Ngày 1 và 16 lúc CLEAN_SUM_HM (08:00): Telegram chủ quản + thông báo QL tổng kết nửa tháng trước (số lần, đúng hạn, trễ, chưa nộp, ngày trống, nợ bù).
import { rest, vnParts, addDays } from "./common.ts";
import { pushMany } from "./webpush.ts";
import { tgAdmins } from "./receipt.ts";

const saveSet = (key: string, value: unknown) => rest("settings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ key, value, updated_by: "tu-dong", updated_at: new Date().toISOString() }) });
const dmTxt = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const DOW = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const dowTxt = (d: string) => DOW[new Date(d + "T00:00:00Z").getUTCDay()];
const ts = (d: string, hm: string) => new Date(`${d}T${hm}:00+07:00`).toISOString();
const monthEnd = (d: string) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).toISOString().slice(0, 10);
const short = (n: string) => String(n || "").trim().split(/\s+/).slice(-2).join(" ");

async function pool() {
  const [staff, mgr]: any[][] = await Promise.all([rest("staff?select=id,name,dept&hidden=eq.false&order=sort,id"), rest("memberships?select=staff_id&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null")]);
  const qls = new Set(mgr.map((m) => String(m.staff_id)));
  return staff.filter((s) => !qls.has(String(s.id)) && /tgd|topzone|aar|\bpg\b/i.test(String(s.dept || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d")));
}
// D122 (từ COMBO_FROM): việc "🧹 Đăng ký lịch vệ sinh / Vệ sinh bù" không còn là thẻ riêng — chỉ nhắc trong tin 🕑 Vào ca + dòng nhắc trên trang Ca (combo.k = "nhac")
const comboFrom = async () => String((await rest("settings?select=value&key=eq.COMBO_FROM").catch(() => []))[0]?.value || "2026-12-21");
const mkJob = async (j: Record<string, unknown>) => {
  const nhac = vnParts().date >= (await comboFrom()) ? { combo: { k: "nhac" } } : {};
  return (await rest("jobs", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ proof: "none", photo_min: 0, photo_max: 6, created_by: "tu-dong", ...nhac, ...j }) }))[0];
};

// ---------- việc đăng ký cho ngày trống ----------
export async function cleanAssign(vn = vnParts()) {
  const P = await pool(); if (!P.length) return { pool: 0 };
  const today = vn.date, mStart = today.slice(0, 8) + "01", horizon = addDays(today, 14);
  const [rows, open, maxId]: any[] = await Promise.all([
    rest(`cleaning?select=id,clean_date,staff_id&clean_date=gte.${addDays(mStart, 0)}&clean_date=lte.${horizon}`),
    rest("jobs?select=id,staff_id,src&status=eq.todo&or=(src.like.clreg:*,src.like.clmake:*)"),
    rest("cleaning?select=id&order=id.desc&limit=1"),
  ]);
  const taken = new Set(rows.map((r: any) => r.clean_date));
  const empty: string[] = []; for (let d = addDays(today, 1); d <= horizon; d = addDays(d, 1)) if (!taken.has(d)) empty.push(d);
  if (!empty.some((d) => d <= addDays(today, 2))) return { empty: empty.length, created: 0 };   // chưa tới 2 ngày trước ngày trống
  const owed = new Map<string, number>(); for (const j of open) if (String(j.src).startsWith("clmake:")) owed.set(j.staff_id, (owed.get(j.staff_id) || 0) + 1);
  const busyJob = new Set(open.filter((j: any) => String(j.src).startsWith("clreg:")).map((j: any) => String(j.staff_id)));
  const future = new Set(rows.filter((r: any) => r.clean_date >= today).map((r: any) => String(r.staff_id)));   // đã có lịch sắp tới → không giao thêm
  const cnt = (id: string) => rows.filter((r: any) => r.staff_id === id && r.clean_date >= mStart && r.clean_date <= monthEnd(today)).length - (owed.get(id) || 0);
  const all = P.map((s) => ({ s, n: cnt(String(s.id)) }));
  const min = Math.min(...all.map((x) => x.n));
  let cand = all.filter((x) => !busyJob.has(String(x.s.id)) && !future.has(String(x.s.id))).sort((a, b) => a.n - b.n);
  const tie = cand.filter((x) => x.n === min), next = cand.filter((x) => x.n === min + 1);   // chênh lệch ≤ 2: chỉ người ít nhất (+ ít nhất + 1 nếu thiếu người)
  const need = Math.max(tie.length, empty.filter((d) => d <= addDays(today, 2)).length);
  cand = [...tie, ...next].slice(0, Math.max(need, tie.length));
  if (!cand.length) return { empty: empty.length, created: 0, note: "mọi người đã có lịch / đang có việc đăng ký" };
  const days = empty.slice(0, cand.length);
  const sh: any[] = await rest(`shifts?select=staff_id,d,slots&d=in.(${days.join(",")})`);
  const works = (id: string, d: string) => { const any = sh.some((x) => x.d === d); return !any || sh.some((x) => x.d === d && x.staff_id === id && (x.slots || []).length); };
  const left = [...cand], made: string[] = [];
  for (const d of days) {
    if (!left.length) break;
    let k = left.findIndex((x) => works(String(x.s.id), d)); if (k < 0) k = 0;
    const x = left.splice(k, 1)[0], sid = String(x.s.id);
    const dueDay = addDays(d, -1) >= today ? addDays(d, -1) : today, dueHm = dueDay === today && vn.hm >= "21:00" ? "23:30" : "21:00";
    const lastId = maxId[0]?.id || 0;
    await mkJob({ title: `🧹 Đăng ký lịch vệ sinh — gợi ý ${dowTxt(d)} ${dmTxt(d)}`, staff_id: sid, due_at: ts(dueDay, dueHm), src: `clreg:${d}:${sid}:${lastId}`,
      detail: `Tháng này bạn đang có ${x.n + (owed.get(sid) || 0)} lần vệ sinh — ít nhất nhóm${owed.get(sid) ? ` (còn nợ ${owed.get(sid)} lần bù)` : ""}. Ngày ${dowTxt(d)} ${dmTxt(d)} đang trống lịch.\nMở 🏠 Hôm nay → ô 🧹 Đăng ký vệ sinh, đăng ký ngày ${dmTxt(d)} (hoặc 1 ngày trống khác). Đăng ký xong việc này tự hoàn thành.` });
    made.push(`${short(x.s.name)}→${dmTxt(d)}`);
  }
  return { empty: empty.length, created: made.length, made };
}

// ---------- báo cáo trễ → Duyệt + việc bù ----------
export async function cleanLate(vn = vnParts(), since = "2026-12-01") {   // luật trễ áp từ ngày vệ sinh CLEAN_LATE_FROM (không phạt ngược)
  const from = addDays(vn.date, -7) > since ? addDays(vn.date, -7) : since;
  const rows: any[] = await rest(`cleaning?select=id,clean_date,staff_id,report_date,report_time,photos,late_at&clean_date=gte.${from}&clean_date=lt.${vn.date}&late_at=is.null`);
  const late = rows.filter((r) => !r.report_date || r.report_date > r.clean_date);
  if (!late.length) return { late: 0 };
  const staff: any[] = await rest("staff?select=id,name"), nm = (id: string) => staff.find((s) => s.id === id)?.name || id;
  const lastId = (await rest("cleaning?select=id&order=id.desc&limit=1"))[0]?.id || 0;
  const N = 2, lines: string[] = [];   // số ngày phải đăng ký bổ sung khi trễ
  for (const r of late) {
    await rest(`cleaning?id=eq.${r.id}`, { method: "PATCH", body: JSON.stringify({ late_at: new Date().toISOString() }) });
    const why = r.report_date ? `nộp ảnh ${dmTxt(r.report_date)} ${r.report_time || ""} (sau ngày vệ sinh)` : "qua hôm sau vẫn chưa có ảnh vệ sinh";
    const ids: number[] = [];
    for (let k = 1; k <= N; k++) {
      const job = await mkJob({ title: `🧹 Vệ sinh bù ${k}/${N}: đăng ký thêm 1 ngày`, staff_id: r.staff_id, due_at: ts(addDays(vn.date, 2), "21:00"), src: `clmake:${r.id}-${k}:${r.staff_id}:${lastId}`,
        detail: `Báo cáo vệ sinh ngày ${dowTxt(r.clean_date)} ${dmTxt(r.clean_date)} trễ (${why}) → phải ĐĂNG KÝ BỔ SUNG ${N} NGÀY vệ sinh.\nMở 🏠 Hôm nay → ô 🧹 Đăng ký vệ sinh, đăng ký thêm ${N} ngày trống (mỗi ngày đăng ký xong 1 việc bù). QL có thể miễn bù.` });
      if (job?.id) ids.push(job.id);
    }
    await rest("agent_items?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify({
      key: `cl:${r.id}`, kind: "clean_late", staff_id: r.staff_id, job_id: ids[0] || null, needs_decision: true, urgent: true,
      title: `🧹 ${short(nm(r.staff_id))} báo cáo vệ sinh trễ — ${dowTxt(r.clean_date)} ${dmTxt(r.clean_date)}`, detail: `${why[0].toUpperCase()}${why.slice(1)}. Tool đã bắt đăng ký bổ sung ${N} ngày vệ sinh.`, data: { clean_id: r.id, date: r.clean_date, name: nm(r.staff_id), job_ids: ids } }) });
    lines.push(`• ${short(nm(r.staff_id))} — vệ sinh ${dowTxt(r.clean_date)} ${dmTxt(r.clean_date)}: ${why}`);
  }
  // nhắn QL ngay (Telegram chủ quản + thông báo đẩy QL)
  const text = `🧹 BÁO CÁO VỆ SINH TRỄ (${late.length})\n${lines.join("\n")}\n\n→ Tool đã bắt mỗi NV đăng ký bổ sung ${N} ngày vệ sinh. Duyệt / miễn bù ở 📥 Duyệt.`;
  const tg = await tgAdmins(text).catch(() => 0);
  const mgr: any[] = await rest("memberships?select=staff_id&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null").catch(() => []);
  if (mgr.length) await pushMany([...new Set(mgr.map((m) => String(m.staff_id)))].map((sid) => ({ staff_id: sid, data: { title: `🧹 ${late.length} báo cáo vệ sinh trễ`, body: lines.slice(0, 4).join("\n").replace(/• /g, ""), url: "https://dohung712.github.io/baocao/v2/#duyet", tag: "clean-late", kind: "manual" } }))).catch(() => {});
  return { late: late.length, tg };
}

// ---------- tự xong / miễn ----------
export async function cleanSync() {
  const open: any[] = await rest("jobs?select=id,staff_id,src,created_at&status=eq.todo&or=(src.like.clreg:*,src.like.clmake:*)");
  let done = 0, excused = 0;
  if (open.length) {
    const minId = Math.min(...open.map((j) => Number(String(j.src).split(":")[3]) || 0));
    const regs: any[] = await rest(`cleaning?select=id,staff_id,clean_date&id=gt.${minId}`);
    // việc bù được QL miễn
    const rej: any[] = await rest("agent_items?select=job_id,data&kind=eq.clean_late&status=eq.rejected");
    const rejIds = new Set(rej.flatMap((x) => [x.job_id, ...((x.data?.job_ids as number[]) || [])]).filter(Boolean));
    // mỗi lần đăng ký mới chỉ "trả" cho 1 việc (việc bù + việc đăng ký thường cần 2 lần đăng ký)
    const used = new Set<number>();
    for (const j of open.sort((a, b) => String(a.src).localeCompare(String(b.src)))) {
      if (rejIds.has(j.id)) { await rest(`jobs?id=eq.${j.id}`, { method: "PATCH", body: JSON.stringify({ status: "done", excused: true, done_at: new Date().toISOString(), done_by: "tu-dong", note: "QL miễn vệ sinh bù" }) }); excused++; continue; }
      const after = Number(String(j.src).split(":")[3]) || 0;
      const r = regs.find((x) => x.staff_id === j.staff_id && x.id > after && !used.has(x.id));
      if (r) { used.add(r.id); await rest(`jobs?id=eq.${j.id}`, { method: "PATCH", body: JSON.stringify({ status: "done", done_at: new Date().toISOString(), done_by: "tu-dong", note: `Đã đăng ký vệ sinh ngày ${dmTxt(r.clean_date)}` }) }); done++; }
    }
  }
  return done || excused ? { done, excused } : null;
}

// ---------- tổng kết ngày 1 & 16 ----------
export async function cleanSummary(vn = vnParts(), send = true) {
  const d = Number(vn.date.slice(8, 10));
  const from = d >= 16 ? vn.date.slice(0, 8) + "01" : addDays(vn.date.slice(0, 8) + "01", -1).slice(0, 8) + "16";
  const to = d >= 16 ? vn.date.slice(0, 8) + "15" : addDays(vn.date.slice(0, 8) + "01", -1);
  const [P, rows, owe]: any[] = await Promise.all([pool(), rest(`cleaning?select=clean_date,staff_id,report_date&clean_date=gte.${from}&clean_date=lte.${to}`),
    rest("jobs?select=staff_id&status=eq.todo&src=like.clmake:*")]);
  const ids = new Set(P.map((s: any) => String(s.id)));
  const per = P.map((s: any) => { const l = rows.filter((r: any) => r.staff_id === s.id);
    return { s, n: l.length, ok: l.filter((r: any) => r.report_date && r.report_date <= r.clean_date).length, late: l.filter((r: any) => r.report_date && r.report_date > r.clean_date).length,
      none: l.filter((r: any) => !r.report_date).length, owe: owe.filter((j: any) => j.staff_id === s.id).length }; }).sort((a: any, b: any) => b.n - a.n);
  let days = 0; for (let x = from; x <= to; x = addDays(x, 1)) days++;
  const emptyN = days - new Set(rows.map((r: any) => r.clean_date)).size;
  const outside = rows.filter((r: any) => !ids.has(r.staff_id)).length;
  const max = Math.max(...per.map((x: any) => x.n)), min = Math.min(...per.map((x: any) => x.n));
  const text = `🧹 TỔNG KẾT VỆ SINH ${dmTxt(from)} – ${dmTxt(to)}\n${days} ngày · ${rows.length} lượt có người${emptyN ? ` · ⚠️ ${emptyN} ngày TRỐNG` : ""}${outside ? ` · ${outside} lượt QL / ngoài vòng` : ""} · chênh lệch nhiều–ít: ${max - min} lần${max - min > 2 ? " ⚠️ (quá 2)" : ""}\n\n`
    + per.map((x: any, i: number) => `${i + 1}. ${short(x.s.name)}: ${x.n} lần${x.n ? ` (✅ ${x.ok} đúng hạn${x.late ? ` · ⏰ ${x.late} trễ` : ""}${x.none ? ` · ❌ ${x.none} chưa nộp` : ""})` : ""}${x.owe ? ` · nợ bù ${x.owe}` : ""}`).join("\n")
    + `\n\nĐúng hạn = nộp đủ ảnh + xác nhận trong ngày vệ sinh. Trễ (qua hôm sau chưa có ảnh) → NV phải đăng ký bổ sung 2 ngày (QL duyệt / miễn ở 📥 Duyệt).`;
  if (!send) return { text };
  const tg = await tgAdmins(text).catch(() => 0);
  const mgr: any[] = await rest("memberships?select=staff_id&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null").catch(() => []);
  const late = per.filter((x: any) => x.late || x.none).map((x: any) => short(x.s.name));
  if (mgr.length) await pushMany([...new Set(mgr.map((m) => String(m.staff_id)))].map((sid) => ({ staff_id: sid, data: { title: `🧹 Tổng kết vệ sinh ${dmTxt(from)}–${dmTxt(to)}`, body: `${rows.length} lượt${emptyN ? ` · ${emptyN} ngày trống` : ""}${late.length ? ` · trễ / chưa nộp: ${late.slice(0, 4).join(", ")}` : ""}`, url: "https://dohung712.github.io/baocao/v2/#jobs", tag: "clean-sum", kind: "manual" } }))).catch(() => {});
  return { tg, n: rows.length, empty: emptyN };
}

// ---------- cron (advisor 10 phút / lần) ----------
export async function cleanTick(cfg: Record<string, any>) {
  if (cfg.CLEAN_AUTO === false) return null;
  const vn = vnParts(), st = (cfg.CLEAN_AUTO_STATE && typeof cfg.CLEAN_AUTO_STATE === "object") ? cfg.CLEAN_AUTO_STATE : {};
  const out: Record<string, unknown> = {};
  const s = await cleanSync().catch((e) => ({ error: String((e as Error).message).slice(0, 100) })); if (s) out.sync = s;
  const autoHm = String(cfg.CLEAN_AUTO_HM || "09:00"), sumHm = String(cfg.CLEAN_SUM_HM || "08:00");
  const next = { ...st };
  if (vn.hm >= autoHm && st.day !== vn.date) {
    next.day = vn.date;
    out.late = await cleanLate(vn, String(cfg.CLEAN_LATE_FROM || "2026-12-01")).catch((e) => ({ error: String((e as Error).message).slice(0, 100) }));
    out.assign = await cleanAssign(vn).catch((e) => ({ error: String((e as Error).message).slice(0, 100) }));
  }
  const dd = vn.date.slice(8, 10);
  if ((dd === "01" || dd === "16") && vn.hm >= sumHm && st.sum !== vn.date) { next.sum = vn.date; out.summary = await cleanSummary(vn).catch((e) => ({ error: String((e as Error).message).slice(0, 100) })); }
  if (next.day !== st.day || next.sum !== st.sum) await saveSet("CLEAN_AUTO_STATE", next);
  return Object.keys(out).length ? out : null;
}
