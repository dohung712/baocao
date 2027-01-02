// D40 📊 Trợ lý họp & tổng kết (29/11/2026, chủ quản chốt): tổng kết TUẦN (CN REVIEW_WEEK_TIME 21:00) + THÁNG (ngày cuối tháng
// REVIEW_MONTH_TIME 17:00, trước họp 20:00) hoặc khi bấm trên trang 🤖 Trợ lý AI. Số liệu tính sẵn bằng code (điểm thi đua, doanh thu,
// việc đúng hạn / trễ / bỏ lỡ, bất thường) → AI viết bản tổng kết + nội dung họp. Lưu advisor_reports (kind week / month),
// gửi Admin (Telegram, bản đầy đủ) + QL (thông báo đẩy → trang 🤖 Trợ lý AI).
import { rest, rpc, vnParts, addDays, gemini } from "./common.ts";
import { aiKey } from "./advisor.ts";
import { pushMany, type PushData } from "./webpush.ts";
import { tgAdmins } from "./receipt.ts";
import { tgOn } from "./tg-on.ts";   // D175

const APP = "https://dohung712.github.io/baocao/v2/";
const short = (n: string) => String(n || "").trim().split(/\s+/).slice(-2).join(" ");
const dmy = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const r1 = (x: unknown) => (x === null || x === undefined || Number.isNaN(Number(x)) ? null : Math.round(Number(x) * 10) / 10);
const dayStart = (d: string) => encodeURIComponent(`${d}T00:00:00+07:00`);

export function reviewPeriod(kind: "week" | "month", date = vnParts().date) {
  if (kind === "month") return { from: date.slice(0, 8) + "01", to: date };
  const dow = new Date(date + "T00:00:00Z").getUTCDay(), from = addDays(date, -((dow + 6) % 7));
  return { from, to: date };
}
const prevPeriod = (kind: "week" | "month", from: string) => {
  if (kind === "week") return { from: addDays(from, -7), to: addDays(from, -1) };
  const last = addDays(from, -1); return { from: last.slice(0, 8) + "01", to: last };
};

async function snapshot(kind: "week" | "month", from: string, to: string) {
  const pv = prevPeriod(kind, from);
  const [sb, sbPrev, staff, jobs, finds, contest] = await Promise.all([
    rpc("score_board", { p_from: from, p_to: to, p_full: false }) as Promise<any[]>,
    rpc("score_board", { p_from: pv.from, p_to: pv.to, p_full: false }).catch(() => []) as Promise<any[]>,
    rest("staff?select=id,name,dept&hidden=eq.false") as Promise<any[]>,
    rest(`jobs?select=staff_id,status,late_min,excused,group_key,done_staff,title,info&due_at=gte.${dayStart(from)}&due_at=lt.${dayStart(addDays(to, 1))}&limit=20000`) as Promise<any[]>,
    rest(`ai_findings?select=staff_id,kind&d=gte.${from}&d=lte.${to}&limit=2000`).catch(() => []) as Promise<any[]>,
    rest("store_contest?select=name,branch,actual,target,rate_month,forecast,rank&limit=120").catch(() => []) as Promise<any[]>,
  ]);
  const vis = new Set(staff.map((s) => s.id)), nm = new Map(staff.map((s) => [s.id, short(s.name)]));
  const prevRank = new Map((sbPrev || []).filter((r) => vis.has(r.staff_id)).map((r) => [r.staff_id, r]));
  const nv = (sb || []).filter((r) => vis.has(r.staff_id)).map((r) => {
    const js = jobs.filter((j) => j.staff_id === r.staff_id && !j.excused && !j.info && !(j.group_key && j.status === "done" && j.done_staff && j.done_staff !== r.staff_id));
    const late = js.filter((j) => j.status === "done" && Number(j.late_min) > 0).length, miss = js.filter((j) => j.status === "missed").length;
    const f = finds.filter((x) => x.staff_id === r.staff_id), p = prevRank.get(r.staff_id);
    return { ten: nm.get(r.staff_id) || r.name, bo_phan: r.dept, diem_thi_dua: r1(r.total), hang: r.rank, diem_ky_truoc: p ? r1(p.total) : null,
      doanh_thu_qd: r1(r.revenue), dt_dat_pct: r1(r.rev_pct), mon_thi_dua_dat: r.items_total ? `${r1(r.items_done)}/${r.items_total}` : null,
      phuc_vu: r1(r.service_score), vi_pham: r.violations || 0,
      viec: { tong: js.length, dung_han: js.length - late - miss - js.filter((j) => j.status === "todo").length, tre: late, bo_lo: miss },
      bat_thuong: f.length ? Object.entries(f.reduce((a: Record<string, number>, x) => { a[x.kind] = (a[x.kind] || 0) + 1; return a; }, {})).map(([k, v]) => `${k}: ${v}`).join(", ") : null };
  }).sort((a, b) => (b.diem_thi_dua ?? 0) - (a.diem_thi_dua ?? 0));
  const bad = new Map<string, number>(); for (const j of jobs) if (!j.excused && (j.status === "missed" || (j.status === "done" && Number(j.late_min) > 0))) bad.set(j.title, (bad.get(j.title) || 0) + 1);
  const all = jobs.filter((j) => !j.excused && !j.info && j.status !== "todo");
  return { loai: kind === "week" ? "tuần" : "tháng", tu: from, den: to, so_ngay: Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1,
    cong_viec_ca_doi: { tong: all.length, dung_han: all.filter((j) => j.status === "done" && !Number(j.late_min)).length, tre: all.filter((j) => j.status === "done" && Number(j.late_min) > 0).length, bo_lo: all.filter((j) => j.status === "missed").length },
    viec_hay_tre_nhat: [...bad.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t, n]) => `${t} (${n} lần)`),
    thi_dua_sieu_thi: (contest || []).map((x) => ({ ct: x.name, kenh: x.branch, dat_pct: r1(x.rate_month), du_kien_pct: r1(x.forecast), hang: x.rank })).sort((a, b) => (a.du_kien_pct ?? 999) - (b.du_kien_pct ?? 999)).slice(0, 12),
    nhan_vien: nv };
}

const SYS = "Bạn là trợ lý họp của Giám đốc siêu thị Thế Giới Di Động / Topzone. Viết tiếng Việt, rõ ràng, đọc được trên điện thoại và chiếu khi họp. " +
  "CHỈ dùng số trong dữ liệu JSON, thiếu thì ghi 'chưa có số', không bịa. Văn bản thường (không markdown, không * hay #); mỗi mục bắt đầu bằng emoji; gạch đầu dòng '•'.";
const PROMPT = (k: string) => `Viết BẢN TỔNG KẾT ${k.toUpperCase()} + NỘI DUNG HỌP (tối đa ~380 chữ), đúng khung:
📊 Tổng quan ${k}: 2–3 câu (điểm thi đua chung, doanh thu, tỉ lệ việc đúng hạn của cả đội, thi đua siêu thị đang yếu nhất).
🏆 Top 3: tên + điểm + điểm mạnh có số (so kỳ trước nếu có).
⚠️ Cần cải thiện: 2–3 người điểm thấp nhất hoặc tụt mạnh so kỳ trước — số cụ thể + 1 gợi ý hỗ trợ.
📋 Kỷ luật công việc: đúng hạn / trễ / bỏ lỡ của cả đội; việc hay trễ nhất; ai trễ / bỏ lỡ nhiều.
🚩 Bất thường: chỉ ghi nếu dữ liệu có (ảnh trùng, ảnh cũ, nộp dồn…), không có thì bỏ mục này.
🎯 Mục tiêu ${k} tới: đúng 3 mục tiêu cụ thể, đo được.
🗣️ Nội dung họp: 5 gạch đầu dòng Giám đốc nói trong buổi họp (khen ai, nhắc gì, phân công gì).`;

export async function reviewRun(kind: "week" | "month", by: string, date?: string) {
  const { from, to } = reviewPeriod(kind, date);
  const snap = await snapshot(kind, from, to);
  const text = await gemini(await aiKey(), { systemInstruction: { parts: [{ text: SYS }] },
    contents: [{ role: "user", parts: [{ text: PROMPT(snap.loai) + "\n\nDỮ LIỆU:\n" + JSON.stringify(snap) }] }],
    generationConfig: { temperature: 0.3, maxOutputTokens: 4000, thinkingConfig: { thinkingLevel: "low" } } });
  if (!text) throw new Error("AI không trả lời.");
  const title = `📊 TỔNG KẾT ${kind === "week" ? "TUẦN" : "THÁNG"} ${dmy(from)} – ${dmy(to)}`;
  const full = `${title}\n\n${text}`.slice(0, 8000);
  const row = (await rest("advisor_reports?select=id,created_at", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ kind, text: full, by }) }))[0];
  return { id: row?.id, created_at: row?.created_at, text: full, from, to };
}

async function deliver(kind: "week" | "month", r: { text: string; from: string; to: string }, cfg: Record<string, any>) {
  const tg = tgOn(cfg, "review") ? await tgAdmins(r.text).catch(() => 0) : 0;
  const mgr: any[] = await rest("memberships?select=staff_id&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null").catch(() => []);
  const ids = [...new Set(mgr.map((m) => m.staff_id))];
  if (ids.length) await pushMany(ids.map((sid) => ({ staff_id: sid, data: { title: `📊 Đã có tổng kết ${kind === "week" ? "tuần" : "tháng"} ${dmy(r.from)} – ${dmy(r.to)}`, body: "Bấm để xem bản tổng kết + nội dung họp", url: APP + "#ai", tag: `review-${kind}-${r.from}`, kind: "manual" } as PushData }))).catch(() => {});
  return { tg, push: ids.length };
}

// Gọi từ cron 10 phút của Edge Function advisor
export async function reviewAuto(cfg: Record<string, any>) {
  if (cfg.REVIEW_ON === false) return null;
  const vn = vnParts(), sent = (cfg.REVIEW_SENT && typeof cfg.REVIEW_SENT === "object") ? { ...cfg.REVIEW_SENT } : {}, out: string[] = [];
  const save = () => rest("settings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ key: "REVIEW_SENT", value: sent, updated_by: "tu-dong", updated_at: new Date().toISOString() }) });
  const wk = reviewPeriod("week").from;
  if (vn.dow === 0 && vn.hm >= String(cfg.REVIEW_WEEK_TIME || "21:00") && sent.week !== wk) {
    sent.week = wk; await save();
    try { const r = await reviewRun("week", "tu-dong"); await deliver("week", r, cfg); out.push("week"); } catch (e) { out.push("week-error " + String((e as Error).message).slice(0, 100)); }
  }
  const lastDay = addDays(vn.date, 1).slice(8) === "01", mo = vn.date.slice(0, 7);
  if (lastDay && vn.hm >= String(cfg.REVIEW_MONTH_TIME || "17:00") && sent.month !== mo) {
    sent.month = mo; await save();
    try { const r = await reviewRun("month", "tu-dong"); await deliver("month", r, cfg); out.push("month"); } catch (e) { out.push("month-error " + String((e as Error).message).slice(0, 100)); }
  }
  return out.length ? out : null;
}
