// D151 Gõ lưng iPhone gửi ảnh BI + ảnh chụp giữa ngày — chỉ tính toán, không gọi mạng (kiểm thử: supabase/tests/phone_test.mjs)
const num = (x: any) => (x === null || x === undefined || x === "" || isNaN(Number(x)) ? null : Number(x));
const addD = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const vnTxt = (iso: string) => new Date(Date.parse(iso) + 7 * 36e5).toISOString().slice(0, 16).replace("T", " ");

// Số của ảnh đã đủ tới hết ngày nào. Ảnh chụp ngay trong ngày số liệu (vd thi đua 12:00) thì ngày đó chưa xong → tính tới hôm trước.
//   Từ 22:00 siêu thị đóng cửa: ngày đó coi như xong. Ngày 1 đầu tháng giữ nguyên (hôm trước thuộc tháng khác). Bản web giống hệt: doneDay trong v2/js/bi.js
export function doneDay(through: any, capIso: any) {
  const t = String(through || ""); if (!t) return null;
  const cap = capIso ? vnTxt(String(capIso)) : "";
  return cap.slice(0, 10) === t && cap.slice(11) < "22:00" && t.slice(8) !== "01" ? addD(t, -1) : t;
}
// Bảng thi đua "Realtime" có TARGET NGÀY (bằng khoảng 1/30 target tháng). So với ảnh lũy kế gần nhất để chắc chắn, không chỉ tin AI. null = không so được
export function isDayTable(now: any[], before: any[]): boolean | null {
  const m = new Map((before || []).map((p) => [String(p.name).toLowerCase(), num(p.target) || 0])); let a = 0, b = 0;
  for (const p of now || []) { const o = m.get(String(p.name).toLowerCase()), t = num(p.target); if (o && t) { a += t; b += o; } }
  return b > 0 ? a < b * 0.5 : null;
}
// Ảnh không ghi giờ: dùng giờ máy chủ nhận ảnh (iPhone chụp xong gửi ngay)
export function stamp(p: any, at: any) {
  if (at && !p?.captured_at && (p?.kind === "store_revenue" || p?.kind === "store_contest")) p.captured_at = at;
  return p;
}
export const nowStamp = (d = new Date()) => vnTxt(d.toISOString());

// Loại ảnh theo mấy byte đầu (không tin tên file / content-type)
export function sniff(b: Uint8Array): string {
  const s = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  if (b[0] === 0x89 && s(1, 3) === "PNG") return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (s(0, 4) === "RIFF" && s(8, 4) === "WEBP") return "image/webp";
  if (s(4, 4) === "ftyp" && /^(hei[cxms]|hev[cx]|mif1|msf1)$/.test(s(8, 4))) return "image/heic";
  return "";
}

const CH: Record<string, string> = { TGD: "TGDĐ", AAR: "Topzone" };
const vi = (v: any) => (num(v) === null ? "?" : Number(v).toLocaleString("vi-VN", { maximumFractionDigits: 1 }));
const dm = (d: any) => { const t = String(d || ""); return t ? `${t.slice(8, 10)}/${t.slice(5, 7)}` : "?"; };
// Câu hiện trên iPhone. f = kết quả biUpload của ảnh, r = dòng bi_files
export function phoneText(f: any, r: any): string {
  if (f?.saved === false) return `❌ Chưa lưu được ảnh. ${f.error || ""}`.trim();
  if (f?.error) return /hết lượt|quá tải/i.test(f.error) ? "⏳ Đã lưu ảnh. AI đang hết lượt miễn phí, tool tự đọc lại sau." : "⚠️ Đã lưu ảnh nhưng chưa đọc được. Tool sẽ tự đọc lại.";
  const d = r?.data || {}, cap = String(d.captured_at || "").slice(11, 16), pre = f?.dup ? "Ảnh này đã gửi rồi. " : "";
  if (!r || r.kind === "other") return pre + "⚠️ Không thấy số BI trong ảnh này.";
  if (d._check?.hold) return `${pre}⚠️ Số chưa dùng được: ${(d._check.issues || [])[0] || "có số nghi sai"}. ${r.kind === "store_contest" ? "Với bảng Thi đua, bấm nút tải ⬇ rồi chọn Gửi ảnh BI." : "Chụp lại cho đủ màn hình."}`;
  if (r.kind === "store_revenue" && d.view === "day") {
    const l = (d.stores || []).filter((x: any) => CH[x.channel]);
    if (!l.length) return pre + "⚠️ Ảnh trong ngày nhưng không thấy dòng siêu thị nào.";
    const miss = Object.keys(CH).filter((c) => !l.some((x: any) => x.channel === c)).map((c) => CH[c]);
    return `${pre}✅ Hôm nay ${cap}\n${l.map((x: any) => `${CH[x.channel]} ${vi(x.dt_qd)}/${vi(x.target_day)} tr (${num(x.target_day) ? Math.round((Number(x.dt_qd) * 100) / Number(x.target_day)) : "?"}%)`).join("\n")}${miss.length ? `\nẢnh này chưa có ${miss.join(", ")}` : ""}`;
  }
  if (r.kind === "store_revenue") return `${pre}✅ Lũy kế tháng ${CH[r.channel] || ""} tới hết ${dm(r.data_through)}: ${vi(d.revenue?.dt_qd)}/${vi(d.revenue?.target)} tr. Muốn có số hôm nay thì chuyển BI sang trong ngày.`;
  if (r.kind === "store_contest" && d.view === "day") return pre + "⚠️ Đây là bảng Realtime, tool chưa dùng. Chuyển sang Lũy kế của từng siêu thị rồi gửi lại.";
  if (r.kind === "store_contest") return CH[r.channel] ? `${pre}✅ Thi đua ${CH[r.channel]} ${cap}: ${(d.programs || []).filter((p: any) => (num(p.forecast) || 0) >= 100).length}/${(d.programs || []).length} môn dự kiến từ 100%` : pre + "⚠️ Không rõ siêu thị nào. Chọn từng siêu thị rồi gửi lại.";
  return `${pre}✅ Thẻ ${d.staff?.name || "nhân viên"} tới hết ${dm(r.data_through)}`;
}
