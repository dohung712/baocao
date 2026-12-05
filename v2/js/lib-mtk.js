// D77: dựng bảng "KẾ HOẠCH HÀNH ĐỘNG MTK THEO TỪNG CỤM DÂN CƯ" đúng mẫu 18 cột (thuần JS, không DOM; chạy được bằng node để kiểm thử).
export const TITLE = "KẾ HOẠCH HÀNH ĐỘNG MTK THEO TỪNG CỤM DÂN CƯ";
export const GROUPS = [["KHU VỰC", [], "#1f4e79"], ["NHÂN SỰ PHỤ TRÁCH", [], "#1f4e79"],
  ["1/ PHÁT TỜ RƠI", ["Địa điểm / tuyến phát", "Thời gian", "Số lượng tờ rơi"], "#c55a11"],
  ["2/ CHẠY LOA", ["Địa điểm", "Thời gian", "Nhân sự tham gia"], "#bf8f00"],
  ["3/ TRUYỀN THÔNG MXH", ["Kênh", "Nội dung", "Thời gian đăng"], "#538135"],
  ["4/ TREO PHƯỚN", ["Tuyến treo", "Số lượng phướn", "Thời gian treo"], "#2e75b6"],
  ["5/ KẾT QUẢ", ["Kết quả đạt được", "Ghi chú"], "#7030a0"],
  ["6/ ĐÁNH GIÁ", ["Điểm tốt", "Cần cải thiện"], "#c00000"]];
export const NCOL = 18;

const dm = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const when = (d, t) => `${dm(d)}${t ? " " + t : ""}`;
const clean = (s) => String(s ?? "").replace(/\s*[\r\n\t]+\s*/g, "; ").trim();

// board = mtk_board() → [{ area, staff: [{id,name}], lines: [[18 ô]], missing: [chuỗi] }]
export function buildReport(board, short = (n) => n) {
  const act = new Set([...board.flyers, ...board.logs, ...board.weeks].map((x) => x.staff_id));
  const groups = new Map();
  for (const s of board.staff) {
    if (!s.area && !act.has(s.id)) continue;
    const key = s.area ? "a:" + s.area.toLowerCase() : "s:" + s.id;
    if (!groups.has(key)) groups.set(key, { area: s.area || "(chưa giao khu vực)", staff: [] });
    groups.get(key).staff.push(s);
  }
  return [...groups.values()].sort((a, b) => a.area.localeCompare(b.area, "vi")).map((g) => {
    const ids = new Set(g.staff.map((s) => s.id)), many = g.staff.length > 1;
    const who = (id) => (many ? short(g.staff.find((s) => s.id === id)?.name || id) + ": " : "");
    const mine = (a) => a.filter((x) => ids.has(x.staff_id));
    const fl = [
      ...mine(board.flyers).map((f) => ({ d: f.d, c: [f.route, when(f.d, f.time_text) + (f.done_at ? "" : " (chưa báo cáo)"), String(f.done_at ? f.done_qty ?? f.plan_qty : f.plan_qty)] })),
      ...mine(board.logs).filter((l) => l.kind === "flyer").map((l) => ({ d: l.d, c: [l.place, when(l.d, l.time_text), String(l.qty ?? "")] })),
    ].sort((a, b) => a.d.localeCompare(b.d)).map((x) => x.c);
    const of = (k, f) => mine(board.logs).filter((l) => l.kind === k).map(f);
    const loa = of("loa", (l) => [l.place, when(l.d, l.time_text), l.info]);
    const mxh = of("mxh", (l) => [l.place, l.info, when(l.d, l.time_text)]);
    const phuon = of("phuon", (l) => [l.place, String(l.qty ?? ""), when(l.d, l.time_text)]);
    const wk = mine(board.weeks), col = (k) => wk.filter((w) => w[k]).map((w) => who(w.staff_id) + w[k]);
    const results = [...col("result"), ...mine(board.flyers).filter((f) => f.result).map((f) => `${who(f.staff_id)}${f.route}: ${f.result}`)];
    const cols = [results, col("note"), col("good"), col("improve")];
    const n = Math.max(1, fl.length, loa.length, mxh.length, phuon.length, ...cols.map((c) => c.length));
    const names = g.staff.map((s) => s.name).join(", ");
    const lines = Array.from({ length: n }, (_, i) => [i ? "" : g.area, i ? "" : names,
      ...(fl[i] || ["", "", ""]), ...(loa[i] || ["", "", ""]), ...(mxh[i] || ["", "", ""]), ...(phuon[i] || ["", "", ""]),
      ...cols.map((c) => c[i] || "")].map(clean));
    const missing = [];
    if (g.area.startsWith("(")) missing.push("khu vực");
    const undone = mine(board.flyers).filter((f) => !f.done_at && f.d <= board.today).length;
    if (undone) missing.push(`${undone} tuyến tờ rơi chưa báo cáo`);
    const noTime = mine(board.flyers).filter((f) => f.done_at && !f.time_text).length;
    if (noTime) missing.push(`${noTime} tuyến thiếu khung giờ`);
    if (!results.length) missing.push("kết quả (NV)");
    if (!cols[2].length && !cols[3].length) missing.push("đánh giá (QL)");
    return { area: g.area, staff: g.staff, lines, missing };
  });
}

// Ô bắt đầu bằng = + @ → thêm ' để Excel / Sheets không hiểu là công thức
const safe = (v) => (/^[=+@]/.test(v) ? "'" + v : v);
const h = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const TD = "border:1px solid #bfbfbf;padding:4px 6px;vertical-align:top;mso-number-format:'\\@'";

export function toTsv(rows) { return rows.flatMap((r) => r.lines).map((l) => l.map(safe).join("\t")).join("\n"); }

// head = true: kèm tiêu đề 3 hàng đúng mẫu + gộp ô khu vực / nhân sự; false: chỉ các dòng dữ liệu để dán vào mẫu có sẵn
export function toHtml(rows, head) {
  const th = (t, color, attr = "") => `<td ${attr} style="${TD};background:${color};color:#fff;font-weight:700;text-align:center">${h(t)}</td>`;
  const top = !head ? "" : `<tr>${th(TITLE, "#1f4e79", `colspan="${NCOL}"`)}</tr>
    <tr>${GROUPS.map(([t, sub, c]) => th(t, c, sub.length ? `colspan="${sub.length}"` : 'rowspan="2"')).join("")}</tr>
    <tr>${GROUPS.flatMap(([, sub]) => sub).map((t) => `<td style="${TD};background:#f2f2f2;font-weight:700;text-align:center">${h(t)}</td>`).join("")}</tr>`;
  const body = rows.map((r) => r.lines.map((l, i) => `<tr>${l.map((v, k) => {
    if (head && k < 2) return i ? "" : `<td rowspan="${r.lines.length}" style="${TD};font-weight:700">${h(v)}</td>`;
    return `<td style="${TD}">${h(safe(v))}</td>`;
  }).join("")}</tr>`).join("")).join("");
  return `<table style="border-collapse:collapse;font-family:Arial;font-size:11pt">${top}${body}</table>`;
}

export function headTsv() {
  const a = [], b = [];
  for (const [t, sub] of GROUPS) { if (!sub.length) { a.push(t); b.push(""); } else sub.forEach((s, i) => { a.push(i ? "" : t); b.push(s); }); }
  return [TITLE, a.join("\t"), b.join("\t")].join("\n");
}
