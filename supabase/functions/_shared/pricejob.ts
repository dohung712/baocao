// D170 Việc "Lấy giá ..." trước 9h: lịch nhắc + tin báo cáo tuần (thuần chữ và số, thử được bằng node)
export const isPrice = (j: any) => !!j.template_id && !j.combo && /^[Ll]ấy giá /.test(String(j.title || ""));
const MIN = 60000;

// Tới lượt nhắc chưa: trước hạn 60, 30, 15 phút; quá hạn cứ 15 phút 1 lần tới khi nộp; qua ngày khác mà vẫn nợ thì mỗi giờ 1 lần. last = lần nhắc gần nhất
export function priceDue(now: number, due: number, last: number | null, today = true) {
  const p = Math.floor((now - due) / MIN), step = today ? 15 : 60;
  const at = p >= 0 ? Math.floor(p / step) * step : [-15, -30, -60].find((x) => p >= x);
  if (at === undefined) return false;
  return last === null || last < due + at * MIN;
}

const dm = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
const dur = (n: number) => n >= 1440 ? `${Math.floor(n / 1440)} ngày` : n >= 60 ? `${Math.floor(n / 60)} giờ${n % 60 ? ` ${n % 60} phút` : ""}` : `${n} phút`;
export function priceWeekText(rows: any[], from: string, to: string) {
  if (!rows.length) return "";
  const n = (x: any) => x.late.length + x.miss.length, bad = rows.filter((x) => n(x)).sort((a, b) => n(b) - n(a)), good = rows.filter((x) => !n(x));
  return [`📋 Lấy giá trước 9h, tuần ${dm(from)} đến ${dm(to)}`,
    bad.length ? `${bad.length} bạn có báo cáo trễ:` : "Tuần này không ai trễ.",
    ...bad.map((x) => `• ${x.name}: ${[x.late.length && `trễ ${x.late.length}/${x.days} ngày (${x.late.map((l: any) => `${dm(l.d)} trễ ${dur(l.min)}`).join(", ")})`, x.miss.length && `chưa báo cáo ${x.miss.length} ngày (${x.miss.map(dm).join(", ")})`].filter(Boolean).join("; ")}`),
    good.length ? `Đúng giờ cả tuần: ${good.map((x) => x.name).join(", ")}` : ""].filter(Boolean).join("\n");
}
