// D33 🤖 AI tra cứu Thống kê công việc: câu hỏi bằng lời → AI chọn bộ lọc (ngày, NV, hạng mục, trạng thái, gộp theo) → máy chủ đếm số thật
// → AI trả lời CHỈ dựa trên số đã đếm. Dùng cho QL (advisor mode stats_ask).
import { rest, vnParts, addDays, gemini } from "./common.ts";

const S_ = (d: string) => ({ type: "STRING", description: d });
const SCHEMA = {
  type: "OBJECT", required: ["from", "to", "group_by"],
  properties: {
    from: S_("YYYY-MM-DD"), to: S_("YYYY-MM-DD"),
    staff_ids: { type: "ARRAY", items: { type: "STRING" }, description: "mã NV (khớp tên gần đúng); trống = mọi NV" },
    type_ids: { type: "ARRAY", items: { type: "INTEGER" }, description: "mã hạng mục; trống = mọi hạng mục" },
    depts: { type: "ARRAY", items: { type: "STRING" }, description: "TGDĐ / Topzone / PG" },
    states: { type: "ARRAY", items: { type: "STRING", enum: ["ontime", "late", "missed", "over", "open"] }, description: "đúng hạn / nộp trễ / bỏ lỡ / quá hạn chưa nộp / chưa tới hạn; trống = tất cả" },
    title_kw: S_("chữ trong tên việc nếu hỏi về 1 việc cụ thể (vd 'tiktok', 'roadshow'); trống nếu không"),
    group_by: { type: "STRING", enum: ["none", "staff", "type", "dept", "week", "day"] },
    explain: S_("1 câu: đã hiểu câu hỏi thế nào (khoảng ngày, ai, hạng mục, trạng thái)"),
  },
};
const nv = (v: unknown) => String(v ?? "").replace(/Đ/g, "D").replace(/đ/g, "d").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s/g, "");
const storeOf = (d: string) => { const x = nv(d); return x.includes("TGD") ? "TGDĐ" : x.includes("TOPZONE") || x.includes("AAR") ? "Topzone" : x.startsWith("PG") ? "PG" : d; };
const dayStart = (d: string) => encodeURIComponent(`${d}T00:00:00+07:00`);
const vnDate = (iso: string) => new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(0, 10);
const vnHm = (iso: string) => new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(11, 16);
const weekOf = (d: string) => { const x = new Date(d + "T00:00:00Z"); const dow = (x.getUTCDay() + 6) % 7; return addDays(d, -dow); };
const LBL: Record<string, string> = { ontime: "đúng hạn", late: "nộp trễ", missed: "bỏ lỡ", over: "quá hạn chưa nộp", open: "chưa tới hạn" };

export async function statsAsk(question: string) {
  const key = (await rest("private_settings?select=value&key=eq.GEMINI_API_KEY"))[0]?.value as string | undefined;
  if (!key) throw new Error("Chưa cài khoá AI.");
  const vn = vnParts();
  const [types, staff] = await Promise.all([rest("job_types?select=id,name&order=sort"), rest("staff?select=id,name,dept&hidden=eq.false&order=sort,id")]) as any[][];
  const sys = `Bạn chuyển câu hỏi thống kê công việc của quản lý siêu thị thành bộ lọc JSON. Hôm nay ${vn.date} (thứ ${vn.dow === 0 ? "CN" : vn.dow + 1}).
"tuần này" = từ thứ 2 tuần này tới hôm nay; "tuần trước" = thứ 2 → CN tuần trước; "tháng này" = từ ngày 1 tới hôm nay; "4 tuần" = 28 ngày gần nhất; không nói = 7 ngày gần nhất. Tối đa 92 ngày.
So sánh NV → group_by staff; so sánh hạng mục → type; so sánh bộ phận / TGDĐ với Topzone → dept; theo tuần → week; theo ngày → day; còn lại none.
Hạng mục (mã | tên): ${types.map((t) => `${t.id} | ${t.name}`).join("; ")}
Nhân viên (mã | tên | bộ phận): ${staff.map((s) => `${s.id} | ${s.name} | ${s.dept}`).join("; ")}`;
  const f = JSON.parse(await gemini(key, { systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: "user", parts: [{ text: question }] }],
    generationConfig: { temperature: 0, maxOutputTokens: 1500, responseMimeType: "application/json", responseSchema: SCHEMA } }) || "{}");
  let from = /^\d{4}-\d{2}-\d{2}$/.test(f.from || "") ? f.from : addDays(vn.date, -6), to = /^\d{4}-\d{2}-\d{2}$/.test(f.to || "") ? f.to : vn.date;
  if (to < from) [from, to] = [to, from];
  if ((Date.parse(to) - Date.parse(from)) / 864e5 > 92) from = addDays(to, -92);
  const ids = new Set((f.staff_ids || []).map(String)), tids = new Set((f.type_ids || []).map(Number)), depts = new Set((f.depts || []).map(storeOf)), states = new Set(f.states || []);
  const kw = nv(f.title_kw || "");
  const jobs: any[] = await rest(`jobs?select=id,staff_id,type_id,title,due_at,status,late_min,excused&due_at=gte.${dayStart(from)}&due_at=lt.${dayStart(addDays(to, 1))}&order=due_at&limit=20000`);
  const nowIso = new Date().toISOString(), sMap = new Map(staff.map((s) => [s.id, s])), tMap = new Map(types.map((t) => [t.id, t.name]));
  const st = (j: any) => j.status === "done" ? (Number(j.late_min) > 0 ? "late" : "ontime") : j.status === "missed" ? "missed" : j.due_at < nowIso ? "over" : "open";
  const list = jobs.filter((j) => !j.excused && sMap.has(j.staff_id)
    && (!ids.size || ids.has(j.staff_id)) && (!tids.size || tids.has(Number(j.type_id))) && (!depts.size || depts.has(storeOf(sMap.get(j.staff_id).dept)))
    && (!kw || nv(j.title).includes(kw))).map((j) => ({ ...j, _s: st(j) }));
  const shown = states.size ? list.filter((j) => states.has(j._s)) : list;
  const keyOf = (j: any) => f.group_by === "staff" ? sMap.get(j.staff_id)?.name : f.group_by === "type" ? (tMap.get(j.type_id) || "Việc khác") : f.group_by === "dept" ? storeOf(sMap.get(j.staff_id)?.dept)
    : f.group_by === "week" ? `Tuần ${weekOf(vnDate(j.due_at)).slice(8)}/${weekOf(vnDate(j.due_at)).slice(5, 7)}` : f.group_by === "day" ? `${vnDate(j.due_at).slice(8)}/${vnDate(j.due_at).slice(5, 7)}` : "Tất cả";
  const agg = new Map<string, any>();
  for (const j of list) { const k = keyOf(j) || "?"; const a = agg.get(k) || { nhom: k, tong: 0, ontime: 0, late: 0, missed: 0, over: 0, open: 0 }; a.tong++; a[j._s]++; agg.set(k, a); }
  const groups = [...agg.values()].map((a) => ({ ...a, dung_han_pct: a.tong - a.open ? Math.round((a.ontime * 100) / (a.tong - a.open)) : null }))
    .sort((a, b) => f.group_by === "week" || f.group_by === "day" ? 0 : (b.tong - a.tong));
  const rows = shown.slice(-300).reverse().map((j) => ({ id: j.id, ngay: vnDate(j.due_at), gio: vnHm(j.due_at), nv: sMap.get(j.staff_id)?.name || j.staff_id, viec: j.title, hang_muc: tMap.get(j.type_id) || "Việc khác", trang_thai: LBL[j._s], tre: Number(j.late_min) || 0 }));
  const facts = { cau_hoi: question, khoang: `${from} → ${to}`, hieu_la: f.explain || "", tong_viec_khop: list.length, so_viec_theo_trang_thai_loc: shown.length, nhom: groups.slice(0, 40),
    vi_du_viec: rows.slice(0, 25).map((r) => `${r.ngay} ${r.gio} | ${r.nv} | ${r.viec} | ${r.trang_thai}${r.tre ? ` ${r.tre}p` : ""}`) };
  const answer = await gemini(key, {
    systemInstruction: { parts: [{ text: "Bạn trả lời câu hỏi thống kê công việc cho quản lý siêu thị. Tiếng Việt, ngắn (≤ 120 chữ), văn bản thường, không markdown, gạch đầu dòng '•'. CHỈ dùng số trong DỮ LIỆU (đã đếm sẵn), không tự tính lại khác đi, không bịa. Nêu số cụ thể, ai / hạng mục nào nổi bật, 1 gợi ý hành động." }] },
    contents: [{ role: "user", parts: [{ text: "DỮ LIỆU:\n" + JSON.stringify(facts) }] }],
    generationConfig: { temperature: 0.2, maxOutputTokens: 2500, thinkingConfig: { thinkingLevel: "low" } },
  }).catch(() => "");
  return { from, to, explain: f.explain || "", group_by: f.group_by || "none", total: list.length, shown: shown.length, groups, rows, answer: String(answer || "").replace(/\*\*/g, "") };
}
