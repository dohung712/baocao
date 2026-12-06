// D79: dựng bảng "KẾ HOẠCH HÀNH ĐỘNG MTK THEO TỪNG CỤM DÂN CƯ" đúng mẫu 18 cột (thuần JS, không DOM; chạy được bằng node để kiểm thử).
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

// Khảo sát khu vực: 11 cột đúng như sheet khảo sát trong file kế hoạch (cột B → L)
export const SURVEY = ["Tên tuyến đường theo khu vực phụ trách", "Số cột đèn vuông (bê tông) và cột đèn sắt có bóng", "Số phướn có thể treo trên tuyến",
  "Dân cư sinh sống bằng nghề gì", "Ngày nào có lương", "Khu vực có công ty nào / bao nhiêu công ty", "Mỗi công ty bao nhiêu nhân viên",
  "Thời gian nhận lương khoảng ngày nào", "Thu nhập nhân viên dao động bao nhiêu", "Trường học (ghi đầy đủ tên trường)", "Quán ăn vặt, trà sữa (số quán, tên, địa chỉ, điểm nhận diện)"];

// board = mtk_board() + zones/surveys của mtk_map() → [{ area, staff: [{id,name}], lines: [[18 ô]], missing: [chuỗi] }]
// Mỗi cụm dân cư đúng 1 dòng (nhiều hoạt động xuống dòng trong cùng ô); thứ tự theo danh sách cụm để dán thẳng vào mẫu.
export function buildReport(board, short = (n) => n) {
  const act = new Set([...board.flyers, ...board.logs, ...board.weeks].map((x) => x.staff_id));
  const zones = board.zones || [], groups = new Map(), low = (s) => s.toLowerCase();
  zones.forEach((z, i) => groups.set("a:" + low(z), { area: z, staff: [], order: i }));
  for (const s of board.staff) {
    if (!s.area && !act.has(s.id)) continue;
    const key = s.area ? "a:" + low(s.area) : "s:" + s.id;
    if (!groups.has(key)) groups.set(key, { area: s.area || "(chưa giao khu vực)", staff: [], order: s.area ? 1000 : 2000 });
    groups.get(key).staff.push(s);
  }
  // người kiêm thêm cụm: hiện tên ở cụm đó (hoạt động vẫn tính ở cụm chính)
  for (const e of board.extra || []) {
    const g = groups.get("a:" + low(e.area)), s = board.staff.find((x) => x.id === e.staff_id);
    if (g && s && !g.staff.some((x) => x.id === s.id)) (g.also ||= []).push(s);
  }
  return [...groups.values()].sort((a, b) => a.order - b.order || a.area.localeCompare(b.area, "vi")).map((g) => {
    const ids = new Set(g.staff.map((s) => s.id)), many = g.staff.length > 1;
    const who = (id) => (many ? short(g.staff.find((s) => s.id === id)?.name || id) + ": " : "");
    const mine = (a) => a.filter((x) => ids.has(x.staff_id));
    const plan = (d) => (d > board.today ? " (kế hoạch)" : "");
    const fl = [
      ...mine(board.flyers).map((f) => ({ d: f.d, c: [f.route, when(f.d, f.time_text) + (f.done_at ? "" : plan(f.d) || " (chưa báo cáo)"), String(f.done_at ? f.done_qty ?? f.plan_qty : f.plan_qty)] })),
      ...mine(board.logs).filter((l) => l.kind === "flyer").map((l) => ({ d: l.d, c: [l.place, when(l.d, l.time_text) + plan(l.d), String(l.qty ?? "")] })),
    ].sort((a, b) => a.d.localeCompare(b.d)).map((x) => x.c);
    const of = (k, f) => mine(board.logs).filter((l) => l.kind === k).map(f);
    const loa = of("loa", (l) => [l.place, when(l.d, l.time_text) + plan(l.d), l.info]);
    const mxh = of("mxh", (l) => [l.place, l.info, when(l.d, l.time_text) + plan(l.d)]);
    const phuon = of("phuon", (l) => [l.place, String(l.qty ?? ""), when(l.d, l.time_text) + plan(l.d)]);
    const wk = mine(board.weeks), col = (k) => wk.filter((w) => w[k]).map((w) => who(w.staff_id) + w[k]);
    const results = [...col("result"), ...mine(board.flyers).filter((f) => f.result).map((f) => `${who(f.staff_id)}${f.route}: ${f.result}`)];
    const cols = [results, col("note"), col("good"), col("improve")];
    const any = fl.length + loa.length + mxh.length + phuon.length > 0;
    // cụm đã có hoạt động: loại không làm ghi "-" đúng ghi chú của mẫu; cụm chưa có gì: để trống
    const block = (list) => (list.length ? [0, 1, 2].map((k) => list.map((x) => clean(x[k]) || "-").join("\n")) : any ? ["-", "-", "-"] : ["", "", ""]);
    const line = [clean(g.area), clean([...g.staff, ...(g.also || [])].map((s) => s.name).join(", ")), ...block(fl), ...block(loa), ...block(mxh), ...block(phuon), ...cols.map((c) => c.map(clean).join("\n"))];
    const missing = [];
    if (g.area.startsWith("(")) missing.push("khu vực");
    if (!g.staff.length && !g.also) missing.push("chưa giao nhân sự");
    if (board.surveys && !g.area.startsWith("(") && !board.surveys.some((x) => low(x.area) === low(g.area))) missing.push("khảo sát khu vực");
    if (g.staff.length) {
      const undone = mine(board.flyers).filter((f) => !f.done_at && f.d <= board.today).length;
      if (undone) missing.push(`${undone} tuyến tờ rơi chưa báo cáo`);
      const noTime = mine(board.flyers).filter((f) => f.done_at && !f.time_text).length;
      if (noTime) missing.push(`${noTime} tuyến thiếu khung giờ`);
      if (!results.length) missing.push("kết quả (NV)");
      if (!cols[2].length && !cols[3].length) missing.push("đánh giá (QL)");
    }
    return { area: g.area, staff: [...g.staff, ...(g.also || [])], lines: [line], missing };
  });
}

// ---------- D83 đếm thực tế ----------
export const INFO = [5, 6, 7, 9, 10]; // công ty, số NV, ngày lương công ty, trường học, quán: ghi đại diện cho cả cụm
const num = (s, re) => { const m = String(s ?? "").match(re); return m ? Number(m[1]) : null; };
export function parseCounts(d) {
  return { v: num(d?.[1], /vuông[^\d]*(\d+)/i), d: num(d?.[1], /(?:đèn|sắt)\s*:\s*(\d+)/i),
    pd: num(d?.[2], /đèn[^\d]*(\d+)/i), pv: num(d?.[2], /vuông[^\d]*(\d+)/i), pt: num(d?.[2], /tổng[^\d]*(\d+)/i) };
}
export function countData(data, c) {
  const out = SURVEY.map((_, i) => String(data?.[i] ?? ""));
  out[1] = `Cột vuông: ${c.v}\nCột có đèn: ${c.d}`;
  out[2] = `Cột có đèn: ${c.pd}\nCột vuông: ${c.pv}\nTổng: ${c.pd + c.pv}`;
  out[3] = c.job ?? out[3]; out[4] = c.pay ?? out[4]; out[8] = c.income ?? out[8];
  return out;
}
export const zoneInfo = (rows, i) => [...new Set(rows.map((r) => String(r.data?.[i] ?? "").trim()).filter((x) => x && x !== "-"))].join("\n");
export function zoneTotals(rows) {
  const t = { roads: rows.length, checked: 0, v: 0, d: 0, p: 0 };
  for (const r of rows) { const c = parseCounts(r.data); if (r.checked_at) t.checked++; t.v += c.v || 0; t.d += c.d || 0; t.p += c.pt ?? (c.pd || 0) + (c.pv || 0); }
  return t;
}

// Ô bắt đầu bằng = + @ → thêm ' để Excel / Sheets không hiểu là công thức; ô nhiều dòng thì bọc "…"
const safe = (v) => (/^[=+@]/.test(v) ? "'" + v : v);
const tsv = (v) => { const s = safe(v); return /[\n"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const h = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const cell = (v) => h(safe(v)).replace(/\n/g, '<br style="mso-data-placement:same-cell">');
const TD = "border:1px solid #bfbfbf;padding:4px 6px;vertical-align:top;mso-number-format:'\\@'";
const TABLE = (inner) => `<table style="border-collapse:collapse;font-family:Arial;font-size:11pt">${inner}</table>`;

export function toTsv(rows) { return rows.flatMap((r) => r.lines).map((l) => l.map(tsv).join("\t")).join("\n"); }

// head = true: kèm tiêu đề 3 hàng đúng mẫu; false: chỉ các dòng dữ liệu để dán vào mẫu có sẵn
export function toHtml(rows, head) {
  const th = (t, color, attr = "") => `<td ${attr} style="${TD};background:${color};color:#fff;font-weight:700;text-align:center">${h(t)}</td>`;
  const top = !head ? "" : `<tr>${th(TITLE, "#1f4e79", `colspan="${NCOL}"`)}</tr>
    <tr>${GROUPS.map(([t, sub, c]) => th(t, c, sub.length ? `colspan="${sub.length}"` : 'rowspan="2"')).join("")}</tr>
    <tr>${GROUPS.flatMap(([, sub]) => sub).map((t) => `<td style="${TD};background:#f2f2f2;font-weight:700;text-align:center">${h(t)}</td>`).join("")}</tr>`;
  return TABLE(top + rows.flatMap((r) => r.lines).map((l) => `<tr>${l.map((v) => `<td style="${TD}">${cell(v)}</td>`).join("")}</tr>`).join(""));
}

export function headTsv() {
  const a = [], b = [];
  for (const [t, sub] of GROUPS) { if (!sub.length) { a.push(t); b.push(""); } else sub.forEach((s, i) => { a.push(i ? "" : t); b.push(s); }); }
  return [TITLE, a.join("\t"), b.join("\t")].join("\n");
}

// Các dòng khảo sát của 1 cụm → dán vào cột B của sheet khảo sát (dưới dòng ví dụ)
export function surveyCopy(rows) {
  const L = rows.map((r) => SURVEY.map((_, i) => String(r.data?.[i] ?? "").replace(/\r/g, "").trim()));
  return { text: L.map((l) => l.map(tsv).join("\t")).join("\n"), html: TABLE(L.map((l) => `<tr>${l.map((v) => `<td style="${TD}">${cell(v)}</td>`).join("")}</tr>`).join("")) };
}
