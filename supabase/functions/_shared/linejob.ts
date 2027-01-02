// D175 Nội dung các tin gửi nhóm LINE (thuần chữ và số, thử được bằng node)
const dm = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7), DOW = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const dow = (d: string) => DOW[new Date(d + "T00:00:00Z").getUTCDay()];
const cut = (s: unknown, n = 42) => { const t = String(s || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1).trim() + "…" : t; };
const short = (n: string) => n.trim().split(/\s+/).slice(-2).join(" ");
const okDone = (j: any) => j.status === "done", late = (j: any) => okDone(j) && Number(j.late_min) > 0;
const real = (jobs: any[]) => jobs.filter((j) => !j.info);   // tin chỉ để đọc thì không tính là việc

// Cuối ngày: đã nộp bao nhiêu, ai còn thiếu việc gì. Việc của cả ca chưa ai nộp thì ghi 1 dòng "Cả ca". names chỉ có nhân viên đang làm
export function dayText(date: string, jobs: any[], names: Map<string, string>, nowIso: string) {
  const all = real(jobs), miss = all.filter((j) => j.status === "missed" || (j.status === "todo" && j.due_at < nowIso)), per = new Map<string, string[]>();
  for (const j of miss) {
    const ids = (j.staff_ids?.length ? j.staff_ids : [j.staff_id]).filter((id: string) => names.has(id)); if (!ids.length) continue;
    const who = ids.length > 1 ? `Cả ca (${ids.map((id: string) => short(names.get(id)!)).join(", ")})` : short(names.get(ids[0])!);
    per.set(who, [...(per.get(who) || []), cut(j.combo?.m === "check" ? (j.checklist || []).join(", ") || j.title : j.title)]);
  }
  const L = [`📋 TỔNG KẾT ${dow(date)} ${dm(date)}`];
  if (all.length) L.push(`Đã nộp ${all.filter(okDone).length}/${all.length} việc${all.some(late) ? `, trễ ${all.filter(late).length}` : ""}.`);
  if (!per.size) return [...L, "Không ai còn thiếu việc."].join("\n");
  const rows = [...per.entries()].sort((a, b) => b[1].length - a[1].length);
  L.push("Còn thiếu:", ...rows.slice(0, 20).map(([n, l]) => `• ${n}: ${l.slice(0, 4).join("; ")}${l.length > 4 ? ` và ${l.length - 4} việc nữa` : ""}`));
  if (rows.length > 20) L.push(`và ${rows.length - 20} bạn nữa`);
  return L.join("\n");
}

// Sáng thứ 2: sao + môn yếu, công việc, lấy giá của tuần trước trong 1 tin
export type Week = { from: string; to: string; stars: { name: string; star: number }[]; ok: number; all: number; items: { name: string; pct: number }[]; jobs: any[]; names: Map<string, string>; price: string };
export function weekText(w: Week) {
  const L = [`📅 TỔNG KẾT TUẦN ${dm(w.from)} đến ${dm(w.to)}`], sg = (n: number) => (n > 0 ? "+" : "") + n.toLocaleString("vi-VN"), pct = (a: number, b: number) => (b ? Math.round((a * 100) / b) : 0);
  if (w.all) {
    L.push("", `🏆 Thi đua: về số ${pct(w.ok, w.all)}% lượt môn`, `Nhiều sao nhất: ${w.stars.slice(0, 5).map((s, i) => `${i + 1}. ${short(s.name)} ${sg(s.star)}`).join(" · ")}`);
    if (w.items.length) L.push(`Môn yếu nhất: ${w.items.slice(0, 5).map((i) => `${i.name} ${i.pct}%`).join(" · ")}`);
  }
  const jobs = real(w.jobs), per = new Map<string, { n: number; ok: number; bad: number }>();
  for (const j of jobs) for (const id of okDone(j) || !j.staff_ids?.length ? [j.staff_id] : j.staff_ids) {
    if (!w.names.has(id)) continue; const x = per.get(id) || { n: 0, ok: 0, bad: 0 }; x.n++; if (okDone(j) && !late(j)) x.ok++; else x.bad++; per.set(id, x);
  }
  if (jobs.length) {
    const nm = (id: string) => short(w.names.get(id)!), rank = [...per.entries()].map(([id, x]) => ({ id, ...x })), top = rank.filter((x) => !x.bad && x.n >= 2), bad = rank.filter((x) => x.bad).sort((a, b) => b.bad - a.bad || a.n - b.n);
    L.push("", `📋 Công việc: ${jobs.length} việc, đúng hạn ${pct(jobs.filter((j) => okDone(j) && !late(j)).length, jobs.length)}%, trễ ${jobs.filter(late).length}, chưa nộp ${jobs.filter((j) => !okDone(j)).length}`);
    if (top.length) L.push(`Đúng hạn cả tuần: ${top.map((x) => nm(x.id)).join(", ")}`);
    if (bad.length) L.push(`Trễ hoặc thiếu nhiều nhất: ${bad.slice(0, 8).map((x) => `${nm(x.id)} ${x.bad}/${x.n}`).join(" · ")}`);
  }
  if (w.price) L.push("", w.price);
  return L.length > 1 ? L.join("\n") : "";
}

// D185 Thứ 7: mở đăng ký roadshow tuần sau. w = tuần máy chủ đang mở (_rs_wk); chưa mở tuần sau (chờ lịch ca) thì trả "" để lượt sau hỏi lại
export function rsWeekText(w: any, date: string, url: string) {
  if (!w?.from || Date.parse(w.from) - Date.parse(date) !== 2 * 864e5) return "";
  return [`🏍️ ĐĂNG KÝ CHẠY ROADSHOW TUẦN ${dm(w.from)} ĐẾN ${dm(w.to)}`, `Hạn: trước ${w.due_hm} tối nay (${dm(date)})`, "", `• Chạy cá nhân, mỗi ngày ${w.per_day} lượt, mỗi lượt 1 bạn`, `• Mỗi bạn đăng ký ${w.min} đến ${w.max} ngày`, "• Không trùng giờ với bạn khác",
    `• Ngày nào làm dưới ${String(w.hours).replace(".", ",")} tiếng thì chọn giờ ngoài ca`, "", "Chưa đăng ký thì chưa dùng được các chức năng khác của tool.", "", "Bấm vào đây để đăng ký:", `${url}?openExternalBrowser=1#media`].join("\n");
}

// Khung giờ xếp tin theo lịch: tới giờ thì xếp 1 lần, sau đó chờ người nhắn
export const LINE_PLAN: Record<string, { dow: number; from: string; to: string }> = { week: { dow: 1, from: "08:00", to: "12:00" }, busydl: { dow: 3, from: "20:00", to: "22:00" }, rsweek: { dow: 6, from: "08:00", to: "21:30" } };
export const lineDue = (id: string, now: { hm: string; dow: number }) => { const p = LINE_PLAN[id]; return !!p && now.dow === p.dow && now.hm >= p.from && now.hm < p.to; };
export const LINE_LABEL: Record<string, { label: string; when: string }> = {
  day: { label: "Ảnh tổng kết ngày 2 siêu thị + ai còn thiếu việc", when: "22:30 mỗi tối" },
  week: { label: "Tổng kết tuần: thi đua, công việc, lấy giá trễ", when: "08:00 thứ 2" },
  busydl: { label: "Nhắc đăng ký bận / OFF tuần sau", when: "20:00 thứ 4" },
  rsweek: { label: "Link đăng ký roadshow tuần sau", when: "Thứ 7, khi tool mở đăng ký (từ 08:00)" },
  pics: { label: "5 ảnh sáng (đi cùng tin 5 ảnh Telegram)", when: "Ngay khi đủ số, sau 08:30 thì bỏ qua" },
};
