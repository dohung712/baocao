// D77 📅 Cam kết theo ngày: luật xếp loại (hàm thuần, không đụng giao diện / máy chủ)
//   Việc trong ngày = thẻ hành động (+ thẻ báo cáo kết quả) có hạn rơi vào ngày đó. Thẻ được miễn không tính.
//   NV trong ngày: ✅ Xong = xong hết · 🟡 Gần xong = xong từ một nửa (hoặc xong hết việc nhưng còn môn chưa cam kết)
//                  · 🔴 Chưa xong = dưới một nửa · ⚪ Chưa cam kết = không có việc vì chưa cam kết · ⏳ ngày chưa tới · ➖ không có việc đến hạn
//   Mục tiêu %:    ✅ đạt ≥ cam kết · 🟡 đạt từ 80% mức cam kết · 🔴 thấp hơn · chưa có số BI mới thì không xếp
export const NEAR_JOBS = 0.5, NEAR_PCT = 0.8;
export const LABEL = { chua: "🔴 Chưa xong", none: "⚪ Chưa cam kết", gan: "🟡 Gần xong", cho: "⏳ Chưa tới ngày", xong: "✅ Xong", rest: "➖ Không có việc" };
export const ORDER = Object.keys(LABEL);

export const vnDate = (iso) => new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(0, 10);
export const isReportJob = (j) => /^🎯 Báo cáo/.test(j.title || "");
const open = (r) => r.status === "pending" || r.status === "none";

export function jobState(j, now = Date.now()) {
  if (j.excused) return "excused";
  if (j.status === "done") return j.late_min ? "late" : "done";
  if (j.status === "missed") return "missed";
  return Date.parse(j.due_at) < now ? "overdue" : "todo";
}

// 1 NV trong 1 ngày. rounds / rows (commitments) / jobs: dữ liệu các vòng quanh ngày đó.
export function staffDay(sid, day, today, { rounds, rows, jobs }, now = Date.now()) {
  const mine = rows.filter((r) => r.staff_id === sid);
  const ids = new Set(mine.flatMap((r) => r.job_ids || []));
  const list = jobs.filter((j) => ids.has(j.id) && vnDate(j.due_at) === day).sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at))
    .map((j) => ({ ...j, state: jobState(j, now) }));
  // Vòng đang chạy trong ngày: từ ngày cam kết tới TRƯỚC ngày báo cáo (ngày giao nhau thuộc vòng mới)
  const cur = new Set(rounds.filter((rd) => rd.round_date <= day && day < rd.next_date).map((rd) => rd.id));
  const running = mine.filter((r) => cur.has(r.round_id));
  const missing = running.filter(open).map((r) => r.item);
  const counted = list.filter((j) => j.state !== "excused");
  const total = counted.length, done = counted.filter((j) => j.state === "done" || j.state === "late").length;
  if (!total && !running.length && !list.length) return null;   // NV không liên quan ngày này
  let status;
  if (!total) status = missing.length ? "none" : "rest";
  else if (done === total) status = missing.length ? "gan" : "xong";
  else if (day > today) status = "cho";
  else status = done / total >= NEAR_JOBS ? "gan" : "chua";
  return { sid, day, status, done, total, late: counted.filter((j) => j.state === "late").length, jobs: list, missing };
}

// Mục tiêu % của 1 môn cam kết tính tới ngày `day`. cards: ảnh BI thẻ NV [{staff_id, month, data_through, data}]
export function targetState(r, rd, day, cards, progsOf, norm) {
  if (open(r)) return { status: "none", pct: null };
  if (r.achieved_at && vnDate(r.achieved_at) <= day) return { status: "xong", pct: Number(r.pct_new ?? r.cur_pct), through: r.cur_through || null };
  let pct = r.verdict && r.pct_new !== null && r.pct_new !== undefined && vnDate(r.reported_at || rd.report_at) <= day ? Number(r.pct_new) : null;
  let through = null;
  if (pct === null) {
    const month = rd.next_date.slice(0, 7);   // D78: % lũy kế theo tháng của ngày báo cáo (vòng vắt tháng chấm theo tháng mới)
    const found = cards.filter((c) => c.staff_id === r.staff_id && c.month === month && c.data_through && c.data_through <= day && (!r.data_through || c.data_through > r.data_through))
      .sort((a, b) => b.data_through.localeCompare(a.data_through))[0];
    const p = found && progsOf(found.data).find((x) => norm(x.name) === norm(r.item));
    if (p && p.pct !== null && p.pct !== undefined) { pct = Number(p.pct); through = found.data_through; }
  }
  const target = r.target_pct === null || r.target_pct === undefined ? null : Number(r.target_pct);
  if (pct === null || target === null) return { status: null, pct, through };
  return { status: pct >= target ? "xong" : pct >= target * NEAR_PCT ? "gan" : "chua", pct, through };
}
