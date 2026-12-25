// D160 Vì sao chưa đăng ký bận / OFF được: lý do riêng của từng bạn trước, luật chung ngay dưới
const f2 = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`, list = (a) => (a || []).map(f2).join(", ");
const add = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
// Trả [{ k, t: đang bị gì, s: chi tiết, fix: làm sao để mở }] · x.d + x.type có khi hỏi cho 1 ngày cụ thể
export function reasons(x) {
  const g = x.gate || {}, y = x.why || {}, end = add(x.wk, 6), out = [], locked = (g.locks || []).includes(x.wk);
  if (x.d && x.d < x.today) out.push({ k: "past", t: `Ngày ${f2(x.d)} đã qua`, s: "", fix: "Chọn ngày sắp tới." });
  if (x.late) out.push({ k: "late", t: `Bạn đăng ký trễ hạn tuần ${f2(x.wk)} đến ${f2(end)}`, s: `Hạn của tuần này là ${x.dl.hm} ${x.dl.label} ${f2(x.dl.day)}.`, fix: "Chọn tuần sau còn hạn, hoặc nhờ quản lý đăng ký hộ." });
  const c = (y.commit || []).find((l) => l.wk === x.wk), e = (y.en || []).find((l) => l.from <= x.wk && l.to >= x.wk);
  if (locked && c) out.push({ k: "commit", t: `Bạn nhận cam kết trễ ${c.days.length} lần trong tháng`, s: `Các ngày trễ: ${list(c.days)}. Khoá tuần ${f2(x.wk)} đến ${f2(end)}.`, fix: "Nhận cam kết đúng giờ đầu ca để không bị khoá thêm." });
  if (locked && e) out.push({ k: "en", t: `Bạn quên bài Tiếng Anh ${e.days.length} lần trong tuần`, s: `Các ngày quên: ${list(e.days)}. Khoá từ ${f2(e.from)} đến ${f2(e.to)}.`, fix: "Học bài đúng ngày để không bị khoá thêm." });
  if (locked && !c && !e) out.push({ k: "lock", t: (g.why || {})[x.wk] || "Tuần này của bạn đang bị khoá", s: `Khoá tuần ${f2(x.wk)} đến ${f2(end)}.`, fix: "Cần nghỉ thì gặp quản lý." });
  if (g.fee && !(g.star > 0) && x.type !== "OFF" && !x.hasBan) out.push({ k: "star", t: "Bạn đang có 0 sao", s: `Mỗi ngày đăng ký bận trừ ${g.fee} sao nên chưa mở được mục Bận. OFF không cần sao.`, fix: "Có sao lại là mở ngay: bán đủ target, nộp việc đúng giờ." });
  if (x.d && x.full) out.push({ k: "full", t: `Ngày ${f2(x.d)} đã đủ ${x.max} người ${x.dept || ""} đăng ký`.replace(/\s+/g, " "), s: "", fix: "Chọn ngày khác, hoặc nhờ quản lý." });
  return out;
}
