// D30 🏆 Trợ Lý top 1 — bản tổng kết 22:00 cho từng NV (số liệu ghép từ dữ liệu thật; AI chỉ viết đánh giá + lời khuyên).
// Chạy trong lượt 5 phút của notify: từ TOP1_TIME, mỗi lượt soạn tối đa TOP1_BATCH NV chưa có bản hôm nay → gửi thông báo đẩy ngay;
// soạn xong hết → gửi bản tổng hợp cho QL / Admin (thông báo đẩy + Telegram nhóm điều hành).
import { rest, vnParts, addDays, gemini } from "./common.ts";
import { pushMany } from "./webpush.ts";

const APP = "https://dohung712.github.io/baocao/v2/";
const dayStart = (d: string) => encodeURIComponent(`${d}T00:00:00+07:00`);
const hmOf = (iso: string) => vnParts(new Date(iso)).hm;
const short = (n: string) => String(n || "").trim().split(/\s+/).slice(-2).join(" ");
const nv = (v: unknown) => String(v ?? "").replace(/Đ/g, "D").replace(/đ/g, "d").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s/g, "");
const storeOf = (dept: string) => { const x = nv(dept); return x.includes("TGD") ? "TGDD" : x.includes("TOPZONE") || x.includes("AAR") ? "TOPZONE" : x.startsWith("PG") ? "PG" : x; };
const setting = async (k: string, d: unknown) => { try { const v = (await rest("settings?select=value&key=eq." + k))[0]?.value; return v ?? d; } catch { return d; } };
const toMin = (hm: string) => { const m = String(hm || "").match(/(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : -1; };

// ca chứa giờ hm (SHIFT_SLOTS "07:30-09:00")
function slotAt(hm: string, slots: string[]) {
  const t = toMin(hm);
  for (let i = 0; i < slots.length; i++) { const [a, b] = String(slots[i]).split("-"); if (t >= toMin(a) && t < toMin(b)) return i + 1; }
  for (let i = slots.length - 1; i >= 0; i--) if (t === toMin(String(slots[i]).split("-")[1])) return i + 1;
  return 0;
}
const slotTxt = (sl: number[], slots: string[]) => {
  if (!sl?.length) return "OFF";
  const s = [...sl].sort((a, b) => a - b), g: number[][] = [];
  for (const v of s) { const l = g[g.length - 1]; if (l && v === l[1] + 1) l[1] = v; else g.push([v, v]); }
  return g.map(([a, b]) => `Ca ${a === b ? a : a + "–" + b} (${String(slots[a - 1] || "").split("-")[0]}–${String(slots[b - 1] || "").split("-")[1] || ""})`).join(", ");
};

// Việc lặp lại dự kiến ngày mai (theo quy tắc trang tính + lịch ca / lịch vệ sinh ngày mai)
function predict(t: any, s: any, d: string, sh: number[], cleaning: boolean, slots: string[]) {
  const r = t.rule || {}, dow = new Date(d + "T12:00:00Z").getUTCDay(), dom = Number(d.slice(8)), eom = new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0)).getUTCDate();
  if (r.who === "staff" ? !(r.staff_ids || []).includes(s.id) : !(r.stores || []).includes(storeOf(s.dept))) return null;
  if (Array.isArray(r.days) && !r.days.includes(dow)) return null;
  if (Array.isArray(r.dom) && !(r.dom.includes(dom) || (r.dom.includes(-1) && dom === eom))) return null;
  if (r.once && r.once !== d) return null;
  if (Array.isArray(r.skip) && (r.skip.includes(d.slice(5)) || r.skip.includes(d))) return null;
  const times = (r.times || []) as { hm?: string; slot?: number }[];
  let hit: string[] = [];
  if (r.who === "all") { if (r.need_shift && !sh.length) return null; hit = r.shift_end ? ["hết ca"] : times.map((x) => x.hm || "").filter(Boolean); }
  else if (r.who === "cleaning") { if (!cleaning) return null; hit = times.map((x) => x.hm || "").filter(Boolean); }
  else if (r.who === "staff") hit = times.map((x) => x.hm || "").filter(Boolean);
  else if (r.who === "slots") hit = times.filter((x) => x.slot && sh.includes(x.slot)).map((x) => x.hm || "hết ca");
  else hit = times.filter((x) => x.hm && sh.includes(slotAt(x.hm, slots))).map((x) => x.hm!);   // at / rotate
  if (!hit.length) return null;
  return { title: t.title, times: hit.slice(0, 6), more: hit.length > 6 ? hit.length - 6 : 0, rotate: r.who === "rotate", group: r.kind === "group" };
}

async function gather(d: string) {
  const tm = addDays(d, 1), month = d.slice(0, 7), nowIso = new Date().toISOString();
  const [staff, jobs, jobsTm, shifts, tpl, clean, results, adj, stars, cards, slots] = await Promise.all([
    rest("staff?select=id,name,dept&hidden=eq.false&order=sort,id"),
    rest(`jobs?select=id,staff_id,title,due_at,status,late_min,photos,links,excused,group_key,done_staff,info,penalty&due_at=gte.${dayStart(d)}&due_at=lt.${dayStart(tm)}&order=due_at&limit=4000`),
    rest(`jobs?select=staff_id,title,due_at,info,template_id&status=eq.todo&due_at=gte.${dayStart(tm)}&due_at=lt.${dayStart(addDays(tm, 1))}&order=due_at&limit=3000`),
    rest(`shifts?select=staff_id,d,slots&d=in.(${d},${tm})&limit=2000`),
    rest("job_templates?select=id,title,rule&active=eq.true&order=row_no"),
    rest(`cleaning?select=staff_id,clean_date&clean_date=eq.${tm}`).catch(() => []),
    rest(`daily_results?select=staff_id,item_name,actual,rate_pct,star_change,status&report_date=eq.${d}&limit=3000`).catch(() => []),
    rest(`star_adjustments?select=staff_id,delta,reason,created_at&created_at=gte.${dayStart(d)}&created_at=lt.${dayStart(tm)}&limit=3000`).catch(() => []),
    rest("staff_stars?select=id,total_star").catch(() => []),
    rest(`bi_files?select=staff_id,data_through,data&kind=eq.staff_card&status=eq.ok&month=eq.${month}&staff_id=not.is.null&order=data_through.desc.nullslast,processed_at.desc&limit=300`).catch(() => []),
    setting("SHIFT_SLOTS", []),
  ]) as any[];
  return { d, tm, nowIso, staff, jobs, jobsTm, shifts, tpl, clean, results, adj, stars, cards, slots: (slots || []).map(String) };
}

// Số liệu 1 NV (dùng cho cả bản NV và bản tổng hợp QL)
function facts(s: any, G: any) {
  const mine = G.jobs.filter((j: any) => j.staff_id === s.id && !j.excused);
  const doneByOther = (j: any) => j.group_key && j.status === "done" && j.done_staff && j.done_staff !== s.id;
  const st = (j: any) => doneByOther(j) ? "ca đã có người nộp" : j.info && j.status === "done" ? "đã nhận" : j.status === "done" ? (Number(j.late_min) > 0 ? `trễ ${j.late_min} phút` : "đúng hạn") : j.status === "missed" ? "bỏ lỡ" : j.due_at < G.nowIso ? "quá hạn chưa nộp" : "chưa tới hạn";
  const own = mine.filter((j: any) => !doneByOther(j));
  const onTime = own.filter((j: any) => j.status === "done" && !Number(j.late_min)).length, late = own.filter((j: any) => j.status === "done" && Number(j.late_min) > 0).length;
  const miss = own.filter((j: any) => j.status === "missed" || (j.status === "todo" && j.due_at < G.nowIso)).length;
  const photos = own.reduce((a: number, j: any) => a + (Array.isArray(j.photos) ? j.photos.length : 0), 0);
  const shT = G.shifts.find((x: any) => x.staff_id === s.id && x.d === G.d)?.slots || [], shM = G.shifts.find((x: any) => x.staff_id === s.id && x.d === G.tm)?.slots || [];
  const res = G.results.filter((x: any) => x.staff_id === s.id);
  const starDay = res.reduce((a: number, x: any) => a + (Number(x.star_change) || 0), 0) + G.adj.filter((x: any) => x.staff_id === s.id).reduce((a: number, x: any) => a + (Number(x.delta) || 0), 0);
  const total = G.stars.find((x: any) => x.id === s.id)?.total_star ?? null;
  const peers = G.staff.filter((x: any) => storeOf(x.dept) === storeOf(s.dept)).map((x: any) => ({ id: x.id, t: Number(G.stars.find((y: any) => y.id === x.id)?.total_star ?? -1e9) })).sort((a: any, b: any) => b.t - a.t);
  const rank = total === null ? null : peers.findIndex((x: any) => x.id === s.id) + 1;
  const card = G.cards.find((c: any) => c.staff_id === s.id), cs = card?.data?.staff || {};
  const zero: string[] = (card?.data?.nodata_programs || []).map((n: string) => `${n} 0% (chưa bán)`);   // D64
  const progs = [...zero, ...(Array.isArray(card?.data?.programs) ? card.data.programs.filter((p: any) => p.pct !== null && p.pct !== undefined).sort((a: any, b: any) => Number(a.pct) - Number(b.pct)).slice(0, 3).map((p: any) => `${p.name} ${p.pct}%`) : [])].slice(0, 6);
  const tomorrowRT = G.tpl.map((t: any) => predict(t, s, G.tm, shM, G.clean.some((c: any) => c.staff_id === s.id), G.slots)).filter(Boolean);
  const tmManual = G.jobsTm.filter((j: any) => j.staff_id === s.id && !j.template_id);
  return {
    ten: s.name, bo_phan: s.dept, ngay: G.d, ca_hom_nay: slotTxt(shT, G.slots), ca_ngay_mai: slotTxt(shM, G.slots),
    viec: mine.map((j: any) => ({ ten: j.title, han: hmOf(j.due_at), trang_thai: st(j), anh: Array.isArray(j.photos) ? j.photos.length : 0, link: Array.isArray(j.links) ? j.links.length : 0 })),
    tong_viec: own.length, dung_han: onTime, tre: late, bo_lo: miss, anh_nop: photos,
    bao_cao_ngay: res.length ? `đã nộp (${res.length} mục)` : "chưa nộp", sao_hom_nay: starDay, tong_sao: total, hang_sao: rank ? `${rank}/${peers.length} ${storeOf(s.dept) === "TOPZONE" ? "Topzone" : storeOf(s.dept) === "TGDD" ? "TGDĐ" : s.dept}` : null,
    bi: card ? { toi_ngay: card.data_through, dt_qd: cs.revenue_qd, target: cs.revenue_target, pct_target: cs.pct_target, hoan_thanh_pct: cs.complete_pct, thi_dua: cs.contest_passed !== undefined ? `${cs.contest_passed}/${cs.contest_total}` : null, mon_thap_nhat: progs } : null,
    ngay_mai_viec_lap_lai: tomorrowRT, ngay_mai_viec_giao: tmManual.map((j: any) => ({ ten: j.title, han: hmOf(j.due_at), thong_bao: !!j.info })),
  };
}

const dm = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
function body(f: any, ai: string) {
  const L: string[] = [`🏆 Trợ Lý top 1 · ${short(f.ten)} · ${dm(f.ngay)}`, `🕑 Ca hôm nay: ${f.ca_hom_nay}`, ""];
  L.push(`✅ Việc hôm nay: ${f.tong_viec ? `${f.dung_han + f.tre}/${f.tong_viec} xong (đúng hạn ${f.dung_han}${f.tre ? ` · trễ ${f.tre}` : ""}${f.bo_lo ? ` · sót ${f.bo_lo}` : ""}) · ${f.anh_nop} ảnh` : "không có việc được giao"}`);
  for (const v of f.viec.slice(0, 14)) L.push(`• ${v.han} ${v.ten} — ${v.trang_thai}${v.anh ? ` · ${v.anh} ảnh` : ""}`);
  if (f.viec.length > 14) L.push(`• … và ${f.viec.length - 14} việc khác`);
  L.push("", "📊 Kết quả");
  if (f.bi) L.push(`• Doanh số: ${f.bi.pct_target ?? "?"}% target${f.bi.dt_qd !== undefined ? ` (${f.bi.dt_qd}/${f.bi.target ?? "?"} tr)` : ""}${f.bi.thi_dua ? ` · thi đua đạt ${f.bi.thi_dua}` : ""}${f.bi.toi_ngay ? ` · số tới ${dm(f.bi.toi_ngay)}` : ""}`);
  if (f.bi?.mon_thap_nhat?.length) L.push(`• Môn cần đẩy: ${f.bi.mon_thap_nhat.join(" · ")}`);
  L.push(`• Báo cáo ngày: ${f.bao_cao_ngay} · Sao hôm nay: ${f.sao_hom_nay > 0 ? "+" : ""}${f.sao_hom_nay}${f.tong_sao !== null ? ` · Tổng ${f.tong_sao}⭐` : ""}${f.hang_sao ? ` · Hạng ${f.hang_sao}` : ""}`);
  if (ai) L.push("", ai.trim());
  L.push("", `📅 Ngày mai ${dm(addDays(f.ngay, 1))}: ${f.ca_ngay_mai}`);
  const tm = [...f.ngay_mai_viec_giao.map((v: any) => `• ${v.han} ${v.thong_bao ? "📢 " : ""}${v.ten}`), ...f.ngay_mai_viec_lap_lai.map((v: any) => `• ${v.times.join(", ")}${v.more ? ` (+${v.more})` : ""} ${v.title}${v.rotate ? " (chia lượt)" : v.group ? " (cả ca)" : ""}`)];
  L.push(...(tm.length ? tm.slice(0, 12) : ["• Chưa có việc nào dự kiến"]));
  return L.join("\n");
}

const SYS = "Bạn là 'Trợ Lý top 1' — trợ lý riêng, thân thiện của một nhân viên bán hàng siêu thị Thế Giới Di Động / Topzone. Viết tiếng Việt, xưng 'mình', gọi nhân viên là 'bạn'. " +
  "CHỈ dùng số trong dữ liệu JSON, không bịa. Văn bản thường, không markdown, không dấu * #. Ngắn gọn, đọc trên điện thoại.";
const PROMPT = "Viết đúng 2 phần, tổng tối đa 110 chữ, viết trọn câu, bắt đầu mỗi phần đúng bằng tiêu đề có emoji:\n⭐ Đánh giá: 2–3 câu — khen điểm tốt có số, nhắc thẳng nhưng nhẹ nhàng chỗ chưa tốt (trễ / sót việc, doanh số thấp, chưa nộp báo cáo ngày). Không có việc / số liệu thì động viên ngắn.\n" +
  "🎯 Ưu tiên ngày mai: 2–3 gạch đầu dòng '•' cụ thể (việc nào, giờ nào, môn thi đua nào cần đẩy). Ngày mai OFF thì chúc nghỉ ngơi và nhắc việc nộp trước (nếu có).";

async function aiPart(key: string, f: any) {
  try {
    const out = await gemini(key, { systemInstruction: { parts: [{ text: SYS }] }, contents: [{ role: "user", parts: [{ text: PROMPT + "\n\nDỮ LIỆU:\n" + JSON.stringify(f) }] }],
      generationConfig: { temperature: 0.5, maxOutputTokens: 3000, thinkingConfig: { thinkingLevel: "low" } } }, "bulk");
    return String(out || "").replace(/\*\*/g, "").slice(0, 1500);
  } catch { return ""; }
}
const summaryOf = (f: any) => [f.tong_viec ? `✅ ${f.dung_han + f.tre}/${f.tong_viec} việc${f.bo_lo ? ` · sót ${f.bo_lo}` : ""}` : "", f.bi?.pct_target !== undefined && f.bi?.pct_target !== null ? `💰 ${f.bi.pct_target}% target` : "", f.sao_hom_nay ? `⭐ ${f.sao_hom_nay > 0 ? "+" : ""}${f.sao_hom_nay}` : "", `📅 Mai: ${f.ca_ngay_mai === "OFF" ? "OFF" : f.ca_ngay_mai.replace(/ \([^)]*\)/g, "")}`].filter(Boolean).join(" · ");

// Soạn + gửi cho tối đa `limit` NV chưa có bản ngày d (only: chỉ 1 NV — chạy thử). Trả về số đã soạn, số còn lại.
export async function top1Run(opts: { d?: string; limit?: number; only?: string; push?: boolean; at?: string } = {}) {
  const d = opts.d || vnParts().date;
  const G = await gather(d);
  // bản soạn thử trước giờ chạy chính (QL bấm 🔄) không chặn bản 22:00
  const from = Date.parse(`${d}T${opts.at || "22:00"}:00+07:00`);
  const have = new Set(((await rest(`top1_reports?select=staff_id,created_at&d=eq.${d}`)) as any[]).filter((x) => Date.parse(x.created_at) >= from).map((x) => x.staff_id));
  const todo = G.staff.filter((s: any) => (opts.only ? s.id === opts.only : !have.has(s.id)));
  const key = (await rest("private_settings?select=value&key=eq.GEMINI_API_KEY"))[0]?.value as string | undefined;
  const done: string[] = [];
  for (const s of todo.slice(0, opts.only ? 1 : (opts.limit || 5))) {
    const f = facts(s, G);
    const empty = !f.tong_viec && f.ca_hom_nay === "OFF" && !f.bi && f.bao_cao_ngay === "chưa nộp";
    const ai = key && !empty ? await aiPart(key, f) : "⭐ Hôm nay bạn nghỉ — chúc bạn nạp lại năng lượng!";
    const text = body(f, ai), summary = summaryOf(f);
    await rest("top1_reports?on_conflict=staff_id,d", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ staff_id: s.id, d, data: f, text, summary, created_at: new Date().toISOString() }) });
    if (opts.push !== false) {
      const r = await pushMany([{ staff_id: s.id, data: { title: "🏆 Trợ Lý top 1 · tổng kết ngày", body: summary.slice(0, 180), url: APP + "#top1", tag: "top1-" + d, kind: "manual" } as any }]).catch(() => ({ staff: 0 }));
      if ((r as any).staff || (r as any).held) await rest(`top1_reports?staff_id=eq.${encodeURIComponent(s.id)}&d=eq.${d}`, { method: "PATCH", body: JSON.stringify({ pushed_at: new Date().toISOString() }) });
    }
    done.push(s.id);
  }
  return { d, done: done.length, left: Math.max(0, todo.length - done.length) };
}

// Bản tổng hợp cho QL / Admin (khi đã soạn xong cho mọi NV)
export async function top1Digest(d: string) {
  const rows: any[] = await rest(`top1_reports?select=staff_id,summary,data&d=eq.${d}`);
  if (!rows.length) return null;
  const s = rows.map((r) => r.data).filter((f) => f.tong_viec || f.bi);
  const rate = (f: any) => f.tong_viec ? (f.dung_han / f.tong_viec) : 1;
  const good = s.filter((f) => f.tong_viec && !f.bo_lo && !f.tre).sort((a, b) => b.tong_viec - a.tong_viec).slice(0, 5);
  const warn = s.filter((f) => f.bo_lo || f.tre || f.bao_cao_ngay === "chưa nộp" && f.ca_hom_nay !== "OFF").sort((a, b) => rate(a) - rate(b)).slice(0, 8);
  const tot = s.reduce((a, f) => a + f.tong_viec, 0), ok = s.reduce((a, f) => a + f.dung_han, 0), late = s.reduce((a, f) => a + f.tre, 0), miss = s.reduce((a, f) => a + f.bo_lo, 0);
  const text = [`🏆 Trợ Lý top 1 · tổng hợp ${dm(d)}`, `📋 Cả đội: ${ok + late}/${tot} việc xong · đúng hạn ${ok} · trễ ${late} · sót ${miss}`,
    good.length ? `🌟 Làm tốt: ${good.map((f) => `${short(f.ten)} (${f.dung_han}/${f.tong_viec})`).join(", ")}` : "",
    warn.length ? `⚠️ Cần nhắc:\n${warn.map((f) => `• ${short(f.ten)}: ${[f.bo_lo ? `sót ${f.bo_lo}` : "", f.tre ? `trễ ${f.tre}` : "", f.bao_cao_ngay === "chưa nộp" && f.ca_hom_nay !== "OFF" ? "chưa nộp báo cáo ngày" : ""].filter(Boolean).join(", ")}`).join("\n")}` : "✅ Không ai cần nhắc",
    `Đã gửi ${rows.length} bản tổng kết cho NV. Xem từng người: ${APP}#top1`].filter(Boolean).join("\n");
  return { text, short: `${ok + late}/${tot} việc xong · ${good.length} NV tốt · ${warn.length} cần nhắc` };
}
