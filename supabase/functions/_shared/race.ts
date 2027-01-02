// D43 🏁 Agent Nhắc Nhở Thi Đua (30/11/2026, chủ quản chốt):
//  • So sánh đầu kỳ → cuối kỳ (QL chọn từ ngày A → ngày B): từng NV All In One × từng môn thi đua (số từ ảnh BI thẻ NV đã lưu theo ngày)
//    DT QĐ, % target, % thi đua, % từng môn → tăng bao nhiêu, đạt / kịp tiến độ / chậm / đứng yên / CHƯA CÓ SỐ
//  • Đánh giá cam kết: các vòng cam kết trong kỳ — đã cam kết chưa, Đạt / Chưa đạt
//  • Hành động cam kết: mọi hành động phải báo cáo trên LINE + chụp màn hình nộp vào thẻ việc → đếm đã nộp ảnh / chưa / quá hạn
//  • Thiếu số (NV chưa có thẻ BI, số cũ > RACE_STALE_DAYS ngày) → việc cho QL "Úp ảnh BI …", tự xong khi đủ
//  • Gửi: trang #race (bấm xem) · Telegram QL RACE_TIME (21:00) · thông báo từng NV RACE_NV_TIME (20:00, chỉ việc của chính NV)
//  Không dùng AI (không tốn hạn mức) — chỉ tính trên số đã đọc.
import { rest, rpc, vnParts, addDays } from "./common.ts";
import { pushMany, type PushData } from "./webpush.ts";
import { tgAdmins } from "./receipt.ts";
import { tgOn } from "./tg-on.ts";   // D175
import { tgPlain } from "./advisor.ts";

const APP = "https://dohung712.github.io/baocao/v2/";
const short = (n: string) => String(n || "").trim().split(/\s+/).slice(-2).join(" ");
const dm = (d: string) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "?");
const num = (x: unknown) => (x === null || x === undefined || x === "" || isNaN(Number(x)) ? null : Number(x));
const r1 = (x: number | null) => (x === null ? null : Math.round(x * 10) / 10);
const norm = (s: string) => String(s || "").replace(/^\s*T\d{1,2}\s*[-–]\s*/i, "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const vd = (iso: string | null) => (iso ? vnParts(new Date(iso)).date : null);
const dkey = (r: any) => r.data_through || vd(r.captured_at) || vd(r.processed_at);
const CH: Record<string, string> = { TGD: "TGDĐ", AAR: "Topzone" };
const chOfDept = (d: string) => (/top\s*zone|aar/i.test(d || "") ? "AAR" : /tgd|thế giới|the gioi/i.test(norm(d || "")) || /TGDĐ/.test(d || "") ? "TGD" : null);

export type RaceOpts = { from: string; to: string; only?: string | null };

export async function raceAnalyze(o: RaceOpts) {
  const today = vnParts().date, to = o.to > today ? today : o.to, from = o.from > to ? to : o.from;
  const cfgRows: any[] = await rest("settings?select=key,value&key=in.(PUSH_FOCUS,RACE_STALE_DAYS,BI_STORES)");
  const cfg = Object.fromEntries(cfgRows.map((r) => [r.key, r.value]));
  const staleDays = Math.max(1, Number(cfg.RACE_STALE_DAYS ?? 2));
  // NV được xếp hạng (All In One) — giống bảng xếp hạng
  let pool: string[] | null = null; try { pool = await rpc("rank_pool"); } catch { /* không lọc */ }
  let staff: any[] = await rest("staff?select=id,name,dept,hidden&hidden=eq.false&order=sort,name");
  if (Array.isArray(pool)) { const s = new Set(pool); staff = staff.filter((x) => s.has(x.id)); }
  if (o.only) staff = staff.filter((x) => x.id === o.only);
  const ids = staff.map((s) => s.id);
  const month = to.slice(0, 7), monthStart = month + "-01";
  // thẻ BI NV: từ đầu tháng trước của "from" tới "to" (lấy được số đầu kỳ)
  const cards: any[] = ids.length ? await rest(`bi_files?select=file_id,staff_id,channel,data_through,captured_at,processed_at,data&kind=eq.staff_card&status=eq.ok&staff_id=in.(${ids.map(encodeURIComponent).join(",")})&processed_at=gte.${encodeURIComponent(addDays(from < monthStart ? from : monthStart, -35) + "T00:00:00+07:00")}&order=processed_at.desc&limit=2000`) : [];
  const ok = cards.filter((c) => !c.data?._check?.hold).map((c) => ({ ...c, d: dkey(c) })).filter((c) => c.d);
  const pick = (sid: string, upTo: string, min?: string) => ok.filter((c) => c.staff_id === sid && c.d <= upTo && (!min || c.d >= min)).sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : (a.processed_at < b.processed_at ? 1 : -1)))[0] || null;
  const first = (sid: string, a: string, b: string) => ok.filter((c) => c.staff_id === sid && c.d >= a && c.d <= b).sort((x, y) => (x.d < y.d ? -1 : 1))[0] || null;
  // môn trọng tâm tháng (theo kênh)
  const fm = cfg.PUSH_FOCUS && typeof cfg.PUSH_FOCUS === "object" ? cfg.PUSH_FOCUS[month] : null;
  const focusOf = (ch: string | null) => new Set(((Array.isArray(fm) ? fm : fm && ch ? fm[ch] || [] : []) as string[]).map(norm));
  // cam kết + hành động trong kỳ
  const rounds: any[] = await rest(`commit_rounds?select=id,round_date,next_date&round_date=gte.${from}&round_date=lte.${to}&order=round_date`);
  const commits: any[] = rounds.length && ids.length ? await rest(`commitments?select=round_id,staff_id,item,status,late,target_pct,pct_now,pct_new,verdict,actions,job_ids&round_id=in.(${rounds.map((r) => r.id).join(",")})&staff_id=in.(${ids.map(encodeURIComponent).join(",")})`) : [];
  const jobIds = [...new Set(commits.flatMap((c) => c.job_ids || []))];
  const jobs: any[] = jobIds.length ? await rest(`jobs?select=id,title,staff_id,status,due_at,photos,src,excused&id=in.(${jobIds.slice(0, 900).join(",")})`) : [];
  const jobBy = new Map(jobs.map((j) => [j.id, j]));
  const now = Date.now();

  const out: any[] = [], noData: string[] = [], stale: string[] = [];
  for (const s of staff) {
    const end = pick(s.id, to, monthStart) || pick(s.id, to);
    const start = pick(s.id, from, monthStart) || first(s.id, monthStart, to);
    const ch = end?.channel || chOfDept(s.dept);
    const row: any = { id: s.id, name: s.name, dept: s.dept, channel: ch, start: null, end: null, programs: [], flags: [] };
    if (!end) { row.flags.push("nodata"); noData.push(s.id); }
    else {
      const meta = (c: any) => c && ({ d: c.d, rev: num(c.data?.staff?.revenue_qd), target: num(c.data?.staff?.revenue_target), pct: num(c.data?.staff?.pct_target), contest: num(c.data?.staff?.contest_pct), passed: num(c.data?.staff?.contest_passed), total: num(c.data?.staff?.contest_total), el: num(c.data?.days_elapsed), tot: num(c.data?.days_total), file: c.file_id });
      row.end = meta(end); row.start = start && start.file_id !== end.file_id ? meta(start) : null;
      if (row.end.d < addDays(today, -staleDays) && to >= addDays(today, -1)) { row.flags.push("stale"); stale.push(s.id); }
      row.revDelta = row.start && row.end.rev !== null && row.start.rev !== null && row.start.d?.slice(0, 7) === row.end.d.slice(0, 7) ? r1(row.end.rev - row.start.rev) : null;
      const el = row.end.el, tot = row.end.tot, expect = el && tot ? (el * 100) / tot : null, left = el && tot ? Math.max(0, tot - el) : null;
      const sp = new Map<string, number | null>(((start && start.file_id !== end.file_id && start.d.slice(0, 7) === end.d.slice(0, 7) ? start.data?.programs : []) || []).map((p: any) => [norm(p.name), num(p.pct)]));
      const days = row.start ? Math.max(1, (Date.parse(row.end.d) - Date.parse(row.start.d)) / 864e5) : null;
      const foc = focusOf(ch);
      const progs = [...(end.data?.programs || []), ...((end.data?.nodata_programs || []) as string[]).map((n) => ({ name: n, pct: 0 }))];   // D60: thẻ ghi "chưa có số liệu" = chưa bán được → 0%
      const seen = new Set<string>();
      for (const p of progs) {
        const k = norm(p.name); if (!k || seen.has(k)) continue; seen.add(k);
        const pe = num(p.pct), ps = sp.has(k) ? sp.get(k)! : null, delta = pe !== null && ps !== null ? r1(pe - ps) : null;
        let st = "nodata";
        if (pe !== null) st = pe >= 100 ? "dat" : expect !== null && pe >= expect ? "kip" : delta !== null && days && days >= 2 && delta <= 0.5 ? "dung" : "cham";
        row.programs.push({ name: String(p.name).replace(/^\s*T\d{1,2}\s*[-–]\s*/i, ""), focus: foc.has(k), start: ps, end: pe, delta, perDay: delta !== null && days ? r1(delta / days) : null,
          needPerDay: pe !== null && pe < 100 && left ? r1((100 - pe) / left) : null, status: st });
      }
      const rank: Record<string, number> = { nodata: 0, dung: 1, cham: 2, kip: 3, dat: 4 };
      row.programs.sort((a: any, b: any) => (b.focus ? 1 : 0) - (a.focus ? 1 : 0) || rank[a.status] - rank[b.status] || (a.end ?? -1) - (b.end ?? -1));
      row.expect = r1(expect); row.daysLeft = left;
    }
    // cam kết
    const cm = commits.filter((c) => c.staff_id === s.id);
    row.commit = { total: cm.length, committed: cm.filter((c) => c.status === "committed" || c.status === "reported").length, none: cm.filter((c) => c.status === "none" || c.status === "pending").length,
      late: cm.filter((c) => c.late).length, dat: cm.filter((c) => c.verdict === "dat").length, chua: cm.filter((c) => c.verdict === "chua").length,
      items: cm.map((c) => ({ round: rounds.find((r) => r.id === c.round_id)?.round_date, item: c.item, status: c.status, target: num(c.target_pct), now: num(c.pct_now), next: num(c.pct_new), verdict: c.verdict })) };
    // hành động (thẻ việc của cam kết, trừ thẻ "báo cáo kết quả")
    const acts = cm.flatMap((c) => (c.job_ids || []).map((id: number) => jobBy.get(id)).filter(Boolean)).filter((j: any) => !String(j.src || "").startsWith("commit:r"));
    const photo = (j: any) => Array.isArray(j.photos) && j.photos.length > 0;
    row.actions = { total: acts.length, reported: acts.filter((j: any) => j.status === "done" && photo(j)).length,
      noPhoto: acts.filter((j: any) => j.status === "done" && !photo(j) && !j.excused).length,
      overdue: acts.filter((j: any) => j.status === "todo" && Date.parse(j.due_at) < now).length,
      todo: acts.filter((j: any) => j.status === "todo" && Date.parse(j.due_at) >= now).length,
      pending: acts.filter((j: any) => j.status === "todo" || (j.status === "done" && !photo(j) && !j.excused)).slice(0, 8).map((j: any) => ({ id: j.id, title: j.title, due: j.due_at, overdue: j.status === "todo" && Date.parse(j.due_at) < now, noPhoto: j.status === "done" })) };
    out.push(row);
  }
  // thi đua siêu thị (ảnh BC Thi đua) đầu kỳ → cuối kỳ
  const sc: any[] = await rest(`bi_files?select=channel,data_through,captured_at,processed_at,data&kind=eq.store_contest&status=eq.ok&processed_at=gte.${encodeURIComponent(addDays(monthStart, -3) + "T00:00:00+07:00")}&order=processed_at.desc&limit=200`);
  const store: any[] = [];
  for (const ch of ["TGD", "AAR"]) {
    const l = sc.filter((r) => r.channel === ch && !r.data?._check?.hold).map((r) => ({ ...r, d: dkey(r) })).filter((r) => r.d && r.d.slice(0, 7) === month);
    const e = l.filter((r) => r.d <= to).sort((a, b) => (a.d < b.d ? 1 : -1))[0], b = l.filter((r) => r.d <= from).sort((a, b) => (a.d < b.d ? 1 : -1))[0] || l.filter((r) => r.d >= from && r.d <= to).sort((a, b) => (a.d < b.d ? -1 : 1))[0];
    if (!e) continue;
    const bp = new Map<string, number | null>(((b && b !== e ? b.data?.programs : []) || []).map((p: any) => [norm(p.name), num(p.pct)]));
    store.push({ channel: ch, start: b && b !== e ? b.d : null, end: e.d, programs: (e.data?.programs || []).map((p: any) => { const pe = num(p.pct), ps = bp.get(norm(p.name)) ?? null; return { name: String(p.name).replace(/^\s*T\d{1,2}\s*[-–]\s*/i, ""), start: ps, end: pe, delta: pe !== null && ps !== null ? r1(pe - ps) : null, forecast: num(p.forecast) }; }) });
  }
  return { from, to, month, staleDays, staff: out, noData, stale, store, rounds: rounds.map((r) => r.round_date) };
}

// ---------- Bản tin Telegram cho QL ----------
const ST: Record<string, string> = { dat: "✅", kip: "🟢", cham: "🟠", dung: "🔴", nodata: "⚪" };
export function raceText(a: any, nameOf: (id: string) => string) {
  const L: string[] = [`🏁 AGENT THI ĐUA ${dm(a.from)} → ${dm(a.to)} · ${a.staff.length} NV`];
  if (a.noData.length) L.push(`⚪ CHƯA CÓ SỐ (chưa có ảnh thẻ BI): ${a.noData.map(nameOf).join(", ")}`);
  if (a.stale.length) L.push(`⏳ SỐ CŨ quá ${a.staleDays} ngày: ${a.stale.map(nameOf).join(", ")} → QL úp ảnh thẻ BI mới`);
  for (const s of a.staff) {
    if (!s.end) continue;
    const head = `👤 ${nameOf(s.id)} · DT ${s.end.rev ?? "?"} tr (${s.end.pct ?? "?"}%)${s.revDelta !== null && s.revDelta !== undefined ? ` · +${s.revDelta} tr từ ${dm(s.start?.d)}` : ""} · số tới ${dm(s.end.d)}`;
    const foc = s.programs.filter((p: any) => p.focus), bad = (foc.length ? foc : s.programs).filter((p: any) => p.status === "cham" || p.status === "dung" || p.status === "nodata").slice(0, 4);
    const lines = [head];
    if (bad.length) lines.push("   " + bad.map((p: any) => `${ST[p.status]} ${p.name} ${p.end ?? "—"}%${p.delta !== null ? ` (${p.delta >= 0 ? "+" : ""}${p.delta})` : ""}${p.needPerDay ? ` cần +${p.needPerDay}/ngày` : ""}`).join(" · "));
    const c = s.commit, ac = s.actions;
    if (c.total) lines.push(`   🎯 Cam kết ${c.committed}/${c.total}${c.none ? ` · ❌ ${c.none} chưa cam kết` : ""}${c.dat + c.chua ? ` · chấm: ${c.dat} đạt / ${c.chua} chưa` : ""}`);
    if (ac.total) lines.push(`   📷 Hành động: ${ac.reported}/${ac.total} đã nộp ảnh báo cáo LINE${ac.overdue ? ` · ⏰ ${ac.overdue} quá hạn` : ""}${ac.noPhoto ? ` · ⚠️ ${ac.noPhoto} xong mà thiếu ảnh` : ""}`);
    L.push(lines.join("\n"));
  }
  for (const st of a.store) {
    const up = st.programs.filter((p: any) => p.delta !== null).sort((x: any, y: any) => y.delta - x.delta);
    if (!up.length) continue;
    L.push(`🏢 ${CH[st.channel]} ${dm(st.start)} → ${dm(st.end)}: tăng nhiều ${up.slice(0, 2).map((p: any) => `${p.name} +${p.delta}`).join(", ")} · đứng yên ${up.filter((p: any) => p.delta <= 0.5).slice(0, 3).map((p: any) => p.name).join(", ") || "—"}`);
  }
  L.push(`✅ đạt · 🟢 kịp tiến độ · 🟠 chậm · 🔴 đứng yên · ⚪ chưa có số\nChi tiết: ${APP}#race`);
  return L.join("\n\n");
}

// Kỳ mặc định: từ vòng cam kết gần nhất (T2 / T5), không có thì 3 ngày trước → hôm nay
export async function raceDefaultFrom(today: string) {
  const r: any[] = await rest(`commit_rounds?select=round_date&round_date=lte.${today}&order=round_date.desc&limit=1`);
  const d = r[0]?.round_date;
  return d && d >= addDays(today, -7) && d < today ? d : addDays(today, -3);
}

// ---------- Tự chạy (cron 10 phút của advisor) ----------
export async function raceTick(c: Record<string, any>) {
  if (c.RACE_ON === false) return null;
  const vn = vnParts(), out: Record<string, unknown> = {};
  const once = async (kind: string) => ((await rest("job_nudges?on_conflict=staff_id,d,kind&select=kind", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" }, body: JSON.stringify([{ staff_id: "_race", d: vn.date, kind }]) })) as any[]).length > 0;
  const at = (t: string) => vn.hm >= t && vn.hm < addMin(t, 30);
  const need = vn.hm >= String(c.RACE_DATA_HM || "09:00") || at(String(c.RACE_TIME || "21:00")) || at(String(c.RACE_NV_TIME || "20:00"));
  if (!need) return null;
  const from = await raceDefaultFrom(vn.date), a = await raceAnalyze({ from, to: vn.date });
  const staff: any[] = await rest("staff?select=id,name"), nm = (id: string) => short(staff.find((s) => s.id === id)?.name || id);
  // 📊 việc cho QL: úp ảnh thẻ BI của NV chưa có số / số cũ — tự xong khi đủ
  if (vn.hm >= String(c.RACE_DATA_HM || "09:00")) out.data = await dataJobs([...a.noData, ...a.stale], vn.date, nm);
  // 👤 nhắc từng NV (chỉ việc của chính NV)
  if (at(String(c.RACE_NV_TIME || "20:00")) && (await once("nv"))) {
    const msgs: { staff_id: string; data: PushData }[] = [];
    for (const s of a.staff) {
      const foc = s.programs.filter((p: any) => p.focus), weak = (foc.length ? foc : s.programs).filter((p: any) => p.status === "cham" || p.status === "dung").slice(0, 3);
      const miss = s.actions.overdue + s.actions.noPhoto;
      if (!weak.length && !miss) continue;
      const body = [weak.length ? `Môn cần đẩy: ${weak.map((p: any) => `${p.name} ${p.end}%${p.needPerDay ? ` (cần +${p.needPerDay}%/ngày)` : ""}`).join(", ")}` : "",
        miss ? `📷 ${miss} hành động cam kết chưa nộp ảnh báo cáo LINE` : ""].filter(Boolean).join(" · ");
      msgs.push({ staff_id: s.id, data: { title: "🏁 Nhắc thi đua", body: body.slice(0, 230), url: APP + "#race", tag: "race-" + vn.date, kind: "manual" } as PushData });
    }
    if (msgs.length) await pushMany(msgs).catch(() => {});
    out.nv = msgs.length;
  }
  // 📨 bản tin QL
  if (at(String(c.RACE_TIME || "21:00")) && (await once("ql"))) {
    const text = raceText(a, nm);
    const chats = (Array.isArray(c.AGENT_CHAT_IDS) ? c.AGENT_CHAT_IDS : []).map(String).filter(Boolean);
    out.tg = !tgOn(c, "race") ? 0 : chats.length ? await tgPlain(chats, text).catch(() => 0) : await tgAdmins(text).catch(() => 0);
    await rest("advisor_reports", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ kind: "race", text, by: "tu-dong" }) }).catch(() => {});
  }
  return Object.keys(out).length ? out : null;
}
const addMin = (hm: string, m: number) => { const [h, mm] = hm.split(":").map(Number), t = Math.min(23 * 60 + 59, h * 60 + mm + m); return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };

async function dataJobs(missing: string[], date: string, nm: (id: string) => string) {
  const ids = [...new Set(missing)];
  const done = () => rest(`jobs?src=like.${encodeURIComponent("race:%")}&status=eq.todo`, { method: "PATCH", body: JSON.stringify({ status: "done", done_at: new Date().toISOString(), done_by: "tu-dong", note: "Đã đủ ảnh BI thẻ NV" }) });
  if (!ids.length) { await done(); return { missing: 0 }; }
  const mgr: any[] = await rest("memberships?select=staff_id&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null");
  const qls = [...new Set(mgr.map((m) => String(m.staff_id)))];
  const shown: any[] = qls.length ? await rest(`staff?select=id&id=in.(${qls.map(encodeURIComponent).join(",")})`) : [];   // QL thường "ẩn" khỏi danh sách NV → vẫn nhận việc
  const detail = `Agent Thi Đua cần ảnh BI thẻ NV mới để so sánh / nhắc thi đua: ${ids.map((i) => `${i} ${nm(i)}`).join(", ")}.\nChụp thẻ BI từng NV → bỏ vào thư mục Drive "00 - Nhập doanh thu và thi đua" (hoặc 🏢 Siêu thị → 📷 Chọn ảnh từ máy). Tool đọc xong đủ NV thì việc này tự hoàn thành.`;
  const due = `${date}T${vnParts().hm >= "11:00" ? "23:00" : "12:00"}:00+07:00`;   // tạo muộn (sau 11:00) → hạn cuối ngày, không quá hạn ngay
  // D61: tên việc ghi rõ NV còn thiếu thẻ (trước chỉ ghi "(1 NV)" → QL tưởng úp ảnh là xong)
  const who = ids.slice(0, 3).map(nm).join(", ") + (ids.length > 3 ? ` +${ids.length - 3}` : "");
  const title = `📊 Úp ảnh BI thẻ NV: ${who}`.slice(0, 200);
  let n = 0;
  for (const sid of shown.map((s) => String(s.id))) {
    // D178: T2, T5 đã có việc "Úp ảnh BI thẻ NV" của vòng cam kết đang mở thì không tạo thêm việc thứ hai
    if ((await rest(`jobs?select=id&src=eq.${encodeURIComponent(`bi:${date}:${sid}`)}&status=eq.todo`)).length) continue;
    const src = `race:${date}:${sid}`;
    const cur: any[] = await rest(`jobs?select=id,status&src=eq.${encodeURIComponent(src)}`);
    if (cur.length) { if (cur[0].status === "todo") await rest(`jobs?id=eq.${cur[0].id}`, { method: "PATCH", body: JSON.stringify({ detail, title }) }); continue; }
    await rest(`jobs?src=like.${encodeURIComponent("race:%")}&src=not.like.${encodeURIComponent(`race:${date}:%`)}&status=eq.todo`, { method: "PATCH", body: JSON.stringify({ status: "done", excused: true, done_at: new Date().toISOString(), done_by: "tu-dong", note: "Thay bằng việc hôm nay" }) });
    await rest("jobs", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ title, detail, staff_id: sid, due_at: due, proof: "none", photo_min: 0, photo_max: 6, created_by: "tu-dong", src }) });
    n++;
  }
  return { missing: ids.length, jobs: n };
}
