// D83: xuất file Excel khảo sát đúng mẫu (mỗi cụm 1 sheet 12 cột A → L; công ty / trường / quán gộp 1 ô đại diện cả cụm).
// buildWorkbook thuần (nhận thư viện ExcelJS) để kiểm thử bằng node; downloadSurvey dùng trên trình duyệt.
import { zoneInfo, zoneTotals } from "./lib-mtk.js";
import { roadState, infoState, roadsState, STATE } from "./lib-ks.js";

const HEAD = ["Tên Tuyến đường theo Khu Vực mà bạn Phụ Trách", "Số lượng Cột đèn (Bê Tông) Vuông và Cột đèn (SẮT) Có bóng đèn", "Số lượng Phướng có thể treo được trên tuyến đường này",
  "Khu vực này Dân cư sinh sống bằng nghề gì?", "Ngày bao nhiêu có lương?", "Khu vực này có Bao nhiêu Công Ty", "Mỗi Công Ty có bao nhiêu Nhân Viên", "Thời gian Nhận Lương khoảng ngày bao nhiêu",
  "Thu Nhập Nhân viên giao động từ bao nhiêu", "Khu vực này có Trường học tên gì\n(Ghi rõ đầy đủ tên trường)", "Khu vực này có bao nhiêu quán ăn vặt và bao nhiêu quán trà sữa\n(Tên quán, địa chỉ, nhận diện)"];
const WIDTH = [18, 26, 17, 16, 24, 13, 48, 15, 15, 13, 50, 54, 26];
const day = (ts) => (ts ? new Date(ts).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }) : "");
const line = { style: "thin", color: { argb: "FFA6A6A6" } };
const BORDER = { top: line, bottom: line, left: line, right: line };
const fill = (c) => ({ type: "pattern", pattern: "solid", fgColor: { argb: "FF" + c } });
const safe = (v) => String(v ?? "").replace(/\r/g, "").trim();

function style(cell, { bg, bold, italic, color = "000000", size = 10, h = "left", v = "top" } = {}) {
  cell.font = { name: "Arial", size, bold, italic, color: { argb: "FF" + color } };
  cell.alignment = { wrapText: true, vertical: v, horizontal: h };
  cell.border = BORDER;
  if (bg) cell.fill = fill(bg);
}
const lines = (text, width) => safe(text).split("\n").reduce((n, x) => n + Math.max(1, Math.ceil(x.length / (width * 1.05))), 0);

// Tên sheet Excel: tối đa 31 ký tự, bỏ ký tự cấm, không trùng
function sheetName(area, used) {
  const base = area.replace(/[\\/?*[\]:]/g, ".").slice(0, 31).trim() || "Khu vuc";
  let name = base;
  for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base.slice(0, 31 - String(i).length - 1)} ${i}`;
  used.add(name.toLowerCase());
  return name;
}

// zones = [{ area, who, check, rows: [{ data: [11 ô], checked_at }] }]
export function buildWorkbook(ExcelJS, zones) {
  const wb = new ExcelJS.Workbook(), used = new Set(["tổng hợp", "xác nhận khu vực"]);
  const page = { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.2, right: 0.2, top: 0.3, bottom: 0.3, header: 0.1, footer: 0.1 } };
  const sum = wb.addWorksheet("Tổng hợp", { pageSetup: page });
  [6, 40, 30, 10, 10, 13, 13, 11].forEach((w, i) => (sum.getColumn(i + 1).width = w));
  const sumHead = ["STT", "Khu vực", "Phụ trách", "Số tuyến", "Đã đếm", "Cột vuông", "Cột có đèn", "Phướn"];
  sum.addRow(sumHead).eachCell((c) => style(c, { bg: "1F4E78", bold: true, color: "FFFFFF", h: "center", v: "middle" }));
  const total = [0, 0, 0, 0, 0];
  zones.forEach((z, i) => {
    const t = zoneTotals(z.rows), nums = [t.roads, t.checked, t.v, t.d, t.p];
    nums.forEach((n, k) => (total[k] += n));
    sum.addRow([i + 1, z.area, z.who || "chưa giao", ...nums]).eachCell((c, k) => style(c, { h: k === 2 || k === 3 ? "left" : "center" }));
  });
  sum.addRow(["", "TỔNG", "", ...total]).eachCell((c) => style(c, { bold: true, h: "center", bg: "DDEBF7" }));
  sum.addRow([]);
  sum.addRow(["", "Ô tô vàng ở các sheet khu vực = số liệu cũ (ước lượng), chưa đếm / chưa xác nhận thực tế."]);

  const cf = wb.addWorksheet("Xác nhận khu vực", { pageSetup: page });
  [6, 34, 24, 22, 34, 34, 46, 22].forEach((w, i) => (cf.getColumn(i + 1).width = w));
  cf.addRow(["STT", "Khu vực", "Phụ trách", "Đủ tuyến đường?", "Chợ", "Khu công nghiệp / cụm công ty", "Điểm đông người khác", "Rà chợ, KCN bởi"]).eachCell((c) => style(c, { bg: "1F4E78", bold: true, color: "FFFFFF", h: "center", v: "middle" }));
  zones.forEach((z, i) => {
    const c = z.check || {}, full = roadsState(c) === "done", p = [0, 1, 2].map((k) => safe(c.places?.[k]));
    cf.addRow([i + 1, z.area, z.who || "chưa giao", full ? `Đã đủ\n${safe(c.roads_by)} ${day(c.roads_at)}` : c.roads_flag ? `Còn thiếu: ${safe(c.roads_flag)}` : "Chưa xác nhận", ...p, c.places_at ? `${safe(c.places_by)} ${day(c.places_at)}` : "Chưa xác nhận"])
      .eachCell({ includeEmpty: true }, (cell, k) => style(cell, { bg: (k === 4 && !full) || (k >= 5 && !c.places_at) ? "FFF2CC" : undefined, h: k === 1 ? "center" : "left" }));
  });

  for (const z of zones) {
    const ws = wb.addWorksheet(sheetName(z.area, used), { pageSetup: page, views: [{ state: "frozen", xSplit: 2, ySplit: 2 }] });
    WIDTH.forEach((w, i) => (ws.getColumn(i + 1).width = w));
    [z.area, ...HEAD, "Nguồn số liệu"].forEach((v, i) => { const c = ws.getCell(1, i + 1); c.value = v; style(c, { bg: "1F4E78", bold: true, color: "FFFFFF", h: "center", v: "middle" }); });
    ws.getRow(1).height = 96;
    ["", "(Ví dụ: Đường Đặng Tất...)", "Tô vàng = số ước lượng", "Tô vàng = số ước lượng", "Ví dụ: công nhân viên chức", "Ví dụ: ngày 5 hàng tháng", "Tô vàng = chưa xác nhận", "", "", "", "", "", ""]
      .forEach((v, i) => { const c = ws.getCell(2, i + 1); c.value = v; style(c, { bg: "F2F2F2", italic: true, size: 8, h: "center" }); });
    const last = 2 + z.rows.length;
    const rep = { 7: zoneInfo(z.rows, 5), 8: zoneInfo(z.rows, 6), 9: zoneInfo(z.rows, 7), 11: zoneInfo(z.rows, 9), 12: zoneInfo(z.rows, 10) };
    const heights = z.rows.map((r, n) => {
      const row = n + 3, d = r.data, zebra = row % 2 ? undefined : "EEF4FB";
      const cells = { 2: d[0], 3: d[1], 4: d[2], 5: d[3], 6: d[4], 10: d[8] };
      for (const [col, v] of Object.entries(cells)) {
        const c = ws.getCell(row, Number(col)); c.value = safe(v);
        style(c, { bg: !r.checked_at && (col === "3" || col === "4") ? "FFF2CC" : zebra, bold: col === "2", h: ["3", "4", "6", "10"].includes(col) ? "center" : "left" });
      }
      const src = ws.getCell(row, 13);
      src.value = STATE[roadState(r)][1].replace(/^\S+ /, "") + (r.checked_at ? `\n${safe(r.checked_by)} ${day(r.checked_at)}` : "") + (r.flag ? `\n${safe(r.flag)}` : "");
      style(src, { bg: r.checked_at ? zebra : "FFF2CC", size: 9 });
      return Math.max(1, ...Object.entries(cells).map(([col, v]) => lines(v, WIDTH[col - 1]))) * 13 + 7;
    });
    const need = Math.max(...Object.entries(rep).map(([col, v]) => lines(v, WIDTH[col - 1]))) * 13.5 + 20;
    const extra = Math.max(0, need - heights.reduce((a, b) => a + b, 0)) / heights.length;
    heights.forEach((h, n) => (ws.getRow(n + 3).height = Math.round(h + extra)));
    for (const [col, v] of Object.entries(rep)) {
      for (let row = 3; row <= last; row++) style(ws.getCell(row, Number(col)), { bg: infoState(z.rows, z.check) === "done" ? undefined : "FFF2CC" });
      ws.getCell(3, Number(col)).value = v;
      if (last > 3) ws.mergeCells(3, Number(col), last, Number(col));
    }
    for (let row = 3; row <= last; row++) style(ws.getCell(row, 1), { bg: "DDEBF7", bold: true, h: "center", v: "middle" });
    ws.getCell(3, 1).value = `${z.area}\n\nPhụ trách:\n${z.who || "chưa giao"}`;
    ws.mergeCells("A1:A2");
    if (last > 3) ws.mergeCells(3, 1, last, 1);
  }
  return wb;
}

let loading = null;
export function loadExcelJS() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  return (loading ||= new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";
    s.onload = () => ok(window.ExcelJS);
    s.onerror = () => { loading = null; s.remove(); fail(new Error("Không tải được thư viện Excel — kiểm tra mạng rồi bấm lại.")); };
    document.head.appendChild(s);
  }));
}

export async function downloadSurvey(zones, today) {
  if (!zones.length) throw new Error("Chưa có tuyến khảo sát nào.");
  const wb = buildWorkbook(await loadExcelJS(), zones);
  const blob = new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `Tai nguyen sieu thi ${today.slice(8, 10)}-${today.slice(5, 7)}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
