// B16 Số liệu BI: AI (Gemini) đọc ảnh chụp app BI công ty trong thư mục Drive "00 - Nhập doanh thu và thi đua"
//   → bảng bi_files (số đọc được từng ảnh) → bảng thi đua siêu thị store_contest (TGD, AAR + TỔNG).
// Dùng ở Edge Function "bi" (QL bấm đọc / chọn ảnh) và "notify" (tự đọc 30 phút / lần).
import { rest, rpc, gemini, vnParts, addDays } from "./common.ts";
import { drive, driveVersion } from "./drive.ts";
import { pushMany } from "./webpush.ts";
import { doneDay, isDayTable, stamp } from "./phone-lib.ts";
import { parseSide, pool, retryWait, SIDE_EXT, waitSide } from "./biside.ts";

const N = (desc: string) => ({ type: "NUMBER", nullable: true, description: desc });
const I = (desc: string) => ({ type: "INTEGER", nullable: true, description: desc });
const T = (desc: string) => ({ type: "STRING", nullable: true, description: desc });
export const BI_SCHEMA = {
  type: "OBJECT",
  properties: {
    kind: { type: "STRING", enum: ["store_revenue", "store_contest", "staff_card", "other"] },
    captured_at: T("Giờ cập nhật / chụp trên ảnh, dạng YYYY-MM-DD HH:MM"),
    data_through: T("Số liệu tính tới hết ngày, dạng YYYY-MM-DD"),
    month: T("Tháng của số liệu, dạng YYYY-MM"),
    days_elapsed: I("Số ngày đã qua trong kỳ (21 trong '21/30 ngày')"),
    days_total: I("Số ngày của kỳ (30 trong '21/30 ngày')"),
    store_code: T("Mã siêu thị, chỉ chữ số (933, 10341)"),
    store_label: T("Dòng tên siêu thị, vd '933 – TGD_DNA_HCH - 351 Nguyễn Hữu Thọ'"),
    channel: { type: "STRING", nullable: true, enum: ["TGD", "AAR", "DMX"], description: "TGD = Thế Giới Di Động, AAR = TopZone, DMX = Điện Máy Xanh" },
    view: { type: "STRING", nullable: true, enum: ["month", "day"], description: "store_revenue: day = màn hình trong ngày (TARGET NGÀY, % HT TARGET NGÀY); month = lũy kế tháng. store_contest: day = bảng Realtime (TARGET NGÀY); month = Lũy kế" },
    stores: {
      type: "ARRAY", nullable: true, description: "view=day: MỖI siêu thị 1 phần tử (ảnh gộp 2 siêu thị → 2 phần tử, không lấy dòng Tổng)",
      items: { type: "OBJECT", properties: { store_code: T("Mã siêu thị 933 / 10341"), dt_qd: N("DOANH THU QĐ, triệu"), target_day: N("TARGET NGÀY, triệu"), pct_day: N("% HT TARGET NGÀY"), avg3m: N("TB 3 THÁNG, triệu"), vs3m_pct: N("% tăng giảm so TB 3 tháng"), ssg_pct: N("SSG, %") }, required: ["store_code"] },
    },
    revenue: {
      type: "OBJECT", nullable: true,
      properties: {
        dt_qd: N("DT quy đổi lũy kế, triệu đồng"), target: N("Target DT tháng, triệu đồng"), pct_target: N("% HT target DT"),
        forecast: N("DT dự kiến cả tháng, triệu đồng"), avg3m: N("TB3T cùng cửa sổ, triệu đồng"), vs3m_pct: N("TT vs TB 3 tháng, %"),
        ssg_pct: N("SSG lũy kế, %"), same_period: N("Cùng kỳ năm trước, triệu đồng"), installment_pct: N("Tỷ trọng trả chậm, %"),
        profit_pct: N("% HT LNQĐ"), bills: I("Số bill"), avg_bill: N("Giá trị TB bill, triệu đồng"), visitors: I("Lượt khách"),
      },
    },
    staff: {
      type: "OBJECT", nullable: true,
      properties: {
        code: T("Mã nhân viên (số trước ' - BP')"), name: T("Họ tên nhân viên"), dept: T("Bộ phận, vd 'BP All In One - ĐMX'"),
        group_rank: I("Hạng x trong 'Hạng x / y'"), group_size: I("y trong 'Hạng x / y'"), score: N("Số trong vòng tròn (13 trong 13/27)"), score_max: N("27 trong 13/27"),
        complete_pct: N("Hoàn thành ..%"), revenue_qd: N("DOANH THU QĐ, triệu đồng"), revenue_target: N("MT (target DT), triệu đồng"), pct_target: N("% TARGET"),
        bills: I("SỐ LƯỢT BILL BÁN HÀNG"), attach_pct: N("% BÁN KÈM"), erp_points: N("ĐIỂM THƯỞNG ERP"), contest_pct: N("% lớn ở mục THI ĐUA"),
        contest_passed: I("số chương trình đạt"), contest_total: I("tổng số chương trình tính tỷ lệ"), avg_price: N("TB SẢN PHẨM CHÍNH, triệu đồng"),
        // B16d — thẻ mẫu mới: số "TB" trong chip nhỏ cạnh mỗi số = trung bình nhóm để so sánh
        revenue_avg: N("TB của DOANH THU QĐ (chip 'TB 523.8 tr'), triệu"), pct_target_avg: N("TB của % TARGET (chip 'TB 88%')"),
        bills_avg: N("TB của SỐ LƯỢT BILL"), conversion_pct: N("% QUY ĐỔI"), installment_pct: N("% TRẢ CHẬM"), installment_avg: N("TB của % TRẢ CHẬM"),
        attach_avg: N("TB của % BÁN KÈM"), erp_avg: N("TB của ĐIỂM THƯỞNG ERP"), erp_per_hour: N("ĐIỂM THƯỞNG / GIỜ CÔNG"), erp_per_hour_avg: N("TB của ĐIỂM THƯỞNG / GIỜ CÔNG"),
        dtqd_per_hour: N("ĐTQĐ / GIỜ CÔNG"), dtqd_per_hour_avg: N("TB của ĐTQĐ / GIỜ CÔNG"), avg_price_avg: N("TB của TB SẢN PHẨM CHÍNH, triệu"),
        contest_store_avg: N("THI ĐUA: 'so với TB siêu thị x%' → x"), contest_near: I("THI ĐUA: số 'Gần đạt'"), contest_need: I("THI ĐUA: số 'Cần cố gắng'"), contest_nodata: I("THI ĐUA: số 'Chưa có số'"),
      },
    },
    sections: { type: "ARRAY", nullable: true, description: "Thẻ NV: các ô điểm từng mảng ở đầu thẻ, vd DOANH THU 4/6", items: { type: "OBJECT", properties: { name: { type: "STRING" }, got: N("số đạt"), total: N("tổng") }, required: ["name"] } },
    notes: { type: "ARRAY", nullable: true, description: "Thẻ NV: các dòng nhận xét (★ … / ● …) dưới các ô điểm, nguyên văn", items: { type: "STRING" } },
    efficiency: { type: "ARRAY", nullable: true, description: "Thẻ NV: mục HIỆU QUẢ KHAI THÁC — mỗi dòng '% Phụ kiện 128%' (so với 100% = TB)", items: { type: "OBJECT", properties: { name: { type: "STRING" }, pct: N("% bên phải, dấu gạch → null") }, required: ["name"] } },
    unit_prices: { type: "ARRAY", nullable: true, description: "Thẻ NV: mục ĐƠN GIÁ — mỗi ô (TB SẢN PHẨM CHÍNH, TIVI, TỦ LẠNH, MÁY GIẶT, MÁY LẠNH, MLN, ĐIỆN THOẠI, LAPTOP)", items: { type: "OBJECT", properties: { name: { type: "STRING" }, value: N("triệu, dấu gạch → null"), avg: N("chip TB, triệu") }, required: ["name"] } },
    category_mix: { type: "ARRAY", nullable: true, description: "Thẻ NV: TỶ TRỌNG NGÀNH HÀNG — tên + %", items: { type: "OBJECT", properties: { name: { type: "STRING" }, pct: N("%") }, required: ["name"] } },
    monthly: { type: "ARRAY", nullable: true, description: "Thẻ NV: DOANH THU QĐ TỪNG THÁNG — mỗi cột: tháng (dưới cột) + số (trên cột)", items: { type: "OBJECT", properties: { month: T("YYYY-MM"), value: N("triệu") }, required: ["month"] } },
    nodata_programs: { type: "ARRAY", nullable: true, description: "Thẻ NV: danh sách sau 'Chưa có số liệu (n):'", items: { type: "STRING" } },
    programs_count: I("Bảng thi đua: số chương trình ghi ở đầu ảnh (11 trong '11 chương trình')"),
    programs: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" }, unit: { type: "STRING", nullable: true, enum: ["SL", "DT"] },
          actual: N("THỰC HIỆN"), target: N("TARGET"), pct: N("% thực hiện / target (số nhỏ ở thanh tiến độ, hoặc % trong ô của thẻ NV)"),
          forecast: N("% DỰ KIẾN HOÀN THÀNH"), rank: T("HẠNG VÙNG"),
        },
        required: ["name"],
      },
    },
  },
  required: ["kind"],
};

export const BI_PROMPT = `Bạn đọc ẢNH CHỤP MÀN HÌNH app BI nội bộ của chuỗi bán lẻ (Thế Giới Di Động / TopZone / Điện Máy Xanh) và trả về JSON đúng khuôn.
Bỏ qua chữ watermark mờ lặp lại khắp ảnh (dạng "18450 Đỗ Xuân Hùng"): đó là người đang xem, KHÔNG phải số liệu, không phải tên nhân viên của thẻ.
Có 3 loại màn hình:
1) kind="store_revenue": tiêu đề "Doanh thu hợp nhất" của 1 siêu thị (dòng "933 – TGD_DNA_HCH - 351 Nguyễn Hữu Thọ", "Kênh: TGD" hoặc "Kênh: TopZone (AAR)").
   store_code = số đầu dòng siêu thị; channel = TGD nếu kênh TGD / TGD_..., AAR nếu TopZone / AAR_...
   revenue.dt_qd = "DT quy đổi" (lũy kế); days_elapsed / days_total từ "lũy kế 21/30 ngày"; revenue.pct_target = "% HT target DT"; revenue.target = số sau chữ "target";
   revenue.forecast = "DT dự kiến"; revenue.avg3m = "TB3T cùng cửa sổ"; revenue.vs3m_pct = "TT vs TB 3 tháng"; revenue.ssg_pct = "SSG lũy kế"; revenue.same_period = "Cùng kỳ";
   revenue.installment_pct = "Tỷ trọng trả chậm"; revenue.profit_pct = "% HT LNQĐ"; revenue.bills = số bill; revenue.avg_bill = "Giá trị TB bill"; revenue.visitors = "Lượt khách".
   view: màn hình có chữ "TARGET NGÀY" / "% HT TARGET NGÀY" (số bán TRONG NGÀY, thường liệt kê 1 hoặc 2 siêu thị, "Tổng (2 dòng)") → view="day" và điền stores = MỌI siêu thị trên ảnh (store_code, dt_qd, target_day, pct_day, avg3m, vs3m_pct, ssg_pct), bỏ dòng Tổng, KHÔNG điền revenue. Còn lại (lũy kế tháng) → view="month".
2) kind="store_contest": bảng "BC Thi đua - Tháng MM/YYYY - Lũy kế", dòng "Toàn công ty » Siêu thị 933 - ...". store_code = mã siêu thị.
   programs_count = số chương trình ghi ở đầu ảnh ("11 chương trình").
   programs = MỌI dòng của bảng: name = tên chương trình (bỏ tiền tố "T11 - "), unit = nhãn nhỏ SL hoặc DT cạnh tên, actual = THỰC HIỆN, target = TARGET (null nếu trống / "chưa có target"),
   pct = số % nhỏ ở đầu thanh tiến độ, forecast = "% DỰ KIẾN HOÀN THÀNH" (số % bên phải), rank = HẠNG VÙNG (dấu gạch → null).
   view: tiêu đề có chữ "Realtime" hoặc cột "TARGET NGÀY" / "% HT NGÀY" → view="day"; tiêu đề có chữ "Lũy kế" → view="month".
3) kind="staff_card": thẻ 1 nhân viên (đọc HẾT thẻ từ trên xuống dưới, không được chỉ đọc phần đầu) (tên to ở đầu, dưới là "mã - bộ phận - siêu thị", "Hạng x / y", vòng điểm "13 /27", "Hoàn thành 48%", "Tháng 11/2026 · 21/30 ngày").
   staff.code = mã NV (số đứng trước " - BP"); staff.name; staff.dept; channel theo tên siêu thị trên dòng đó (AAR_… → AAR, TGD_… → TGD; chữ "ĐMX" trong bộ phận KHÔNG phải kênh); staff.group_rank / group_size từ "Hạng 1 / 5";
   staff.score / score_max từ vòng "13 /27"; staff.complete_pct = "Hoàn thành ..%"; staff.revenue_qd = "DOANH THU QĐ"; staff.revenue_target = số sau "MT"; staff.pct_target = "% TARGET";
   staff.bills = "SỐ LƯỢT BILL BÁN HÀNG"; staff.attach_pct = "% BÁN KÈM"; staff.erp_points = "ĐIỂM THƯỞNG ERP"; staff.contest_pct = số % lớn ở mục THI ĐUA;
   staff.contest_passed / contest_total từ "3/13 chương trình đạt"; programs = các ô chương trình trong mục THI ĐUA (name + pct, actual / target / forecast = null); staff.avg_price = "TB SẢN PHẨM CHÍNH".
   Thẻ mẫu mới (nhiều mục màu): đọc thêm ĐỦ các mục — mỗi số thường có chip nhỏ "↓ TB x" / "↑ TB x" = trung bình nhóm → điền vào trường *_avg tương ứng; chip "MT 811.0 tr" = staff.revenue_target.
   sections = các ô đầu thẻ (DOANH THU 4/6, NĂNG SUẤT 0/3, HIỆU QUẢ 1/9, ĐƠN GIÁ 0/8, THI ĐUA 1/1); notes = các dòng nhận xét ★ / ● nguyên văn;
   DOANH THU: revenue_qd, pct_target, bills, conversion_pct (% QUY ĐỔI), installment_pct (% TRẢ CHẬM), attach_pct (% BÁN KÈM) + các TB;
   NĂNG SUẤT: erp_points, erp_per_hour (ĐIỂM THƯỞNG / GIỜ CÔNG), dtqd_per_hour (ĐTQĐ / GIỜ CÔNG) + các TB;
   efficiency = MỌI dòng của HIỆU QUẢ KHAI THÁC (bỏ tiền tố "% ", vd name "Phụ kiện", pct 128);
   THI ĐUA: contest_pct = số % lớn, contest_store_avg từ "so với TB siêu thị 6%", contest_passed/total từ "2/24 chương trình đạt", contest_near (Gần đạt), contest_need (Cần cố gắng), contest_nodata (Chưa có số); programs = MỌI ô chương trình (name + pct); nodata_programs = danh sách sau "Chưa có số liệu", các tên cách nhau bằng dấu "·" (không tách ở dấu "&");
   unit_prices = MỌI ô ĐƠN GIÁ (TB SẢN PHẨM CHÍNH, TIVI, TỦ LẠNH, MÁY GIẶT, MÁY LẠNH, MLN, ĐIỆN THOẠI, LAPTOP) với value + avg; category_mix = TỶ TRỌNG NGÀNH HÀNG; monthly = DOANH THU QĐ TỪNG THÁNG (06/2026 → month "2026-06").
Ảnh khác: kind="other".
Thời gian: captured_at từ "Cập nhật lúc HH:MM:SS DD/MM/YYYY" hoặc "Chụp lúc HH:MM DD/MM/YYYY" (trả "YYYY-MM-DD HH:MM"); data_through từ "Số tới hết ngày 21/11";
nếu chỉ có "lũy kế 21/30 ngày" thì data_through là ngày 21 của tháng đó; month = "YYYY-MM" (lấy năm từ giờ cập nhật / chụp).
Số: dấu phẩy là phân cách hàng nghìn, dấu chấm là thập phân ("1,192.08" = 1192.08; "2,299" = 2299; "3,982,932" = 3982932). Tiền tính bằng triệu đồng như trên ảnh.
Phần trăm trả về số (126.2 cho 126.2%). Dấu gạch / trống → null. Không bịa số; không chắc thì để null.`;

const key = async () => (await rest("private_settings?select=value&key=eq.GEMINI_API_KEY"))[0]?.value as string | undefined;
const setting = async (k: string) => (await rest("settings?select=value&key=eq." + k))[0]?.value;
const num = (x: unknown) => (x === null || x === undefined || x === "" || isNaN(Number(x)) ? null : Number(x));
const r1 = (x: number) => Math.round(x * 10) / 10;
const norm = (s: string) => String(s || "").replace(/Đ/g, "D").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").toLowerCase().replace(/\s+/g, " ").trim();
export const cleanProg = (s: string) => String(s || "").replace(/^\s*T\d{1,2}\s*[-–]\s*/i, "").replace(/\s+/g, " ").trim();
export const IMG = /^image\/(jpeg|jpg|png|webp|heic|heif)$/i;

// D54: QL úp ảnh đúng mục (Doanh thu / Thi đua / Nhân viên) → chỉ đưa AI phần hướng dẫn + khuôn của loại đó: ngắn hơn, đọc nhanh hơn
export const WANTS = ["store_revenue", "store_contest", "staff_card"];
const WANT_KEYS: Record<string, string[]> = { store_revenue: ["view", "stores", "revenue"], store_contest: ["view", "programs", "programs_count"], staff_card: ["staff", "sections", "notes", "efficiency", "unit_prices", "category_mix", "monthly", "nodata_programs", "programs"] };
export function biAsk(want = "") {
  const at = [1, 2, 3].map((n) => BI_PROMPT.indexOf(`\n${n}) kind=`)), end = BI_PROMPT.indexOf("\nẢnh khác:");
  const i = WANTS.indexOf(want);
  if (i < 0 || end < 0 || at.some((x) => x < 0)) return { prompt: BI_PROMPT, schema: BI_SCHEMA };
  const common = Object.entries(BI_SCHEMA.properties).filter(([k]) => ["captured_at", "data_through", "month", "days_elapsed", "days_total", "store_code", "store_label", "channel"].includes(k) || WANT_KEYS[want].includes(k));
  return { prompt: BI_PROMPT.slice(0, at[0]).replace("Có 3 loại màn hình:", "Người dùng cho biết ảnh thuộc loại màn hình sau (không đúng loại này thì kind=\"other\"):") + BI_PROMPT.slice(at[i], [...at, end][i + 1]) + BI_PROMPT.slice(end),
    schema: { type: "OBJECT", properties: { kind: { type: "STRING", enum: [want, "other"] }, ...Object.fromEntries(common) }, required: ["kind"] } };
}
export async function extract(mime: string, b64: string, hint = "", want = "", use: "bi" | "bi2" = "bi", until = 0) {
  const k = await key(), ask = biAsk(want);
  if (!k) throw new Error("Chưa có khoá AI (GEMINI_API_KEY).");
  const out = await gemini(k, {
    contents: [{ role: "user", parts: [{ text: ask.prompt + hint }, { inline_data: { mime_type: mime || "image/jpeg", data: b64 } }] }],
    // thinkingLevel "low": model Gemini 3 bớt "suy nghĩ" → nhanh hơn, không bị cắt câu trả lời (model không hỗ trợ thì gemini() tự bỏ)
    generationConfig: { temperature: 0, maxOutputTokens: 32000, responseMimeType: "application/json", responseSchema: ask.schema, thinkingConfig: { thinkingLevel: "low" } },
  }, use, until);
  return parseJson(out);
}
// Model mới đôi khi bọc JSON trong ```json … ``` hoặc thêm chữ trước / sau → lấy đoạn { … } ngoài cùng
export function parseJson(out: string) {
  const t = String(out || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { return JSON.parse(t); } catch { /* thử cắt */ }
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch { /* bỏ */ } }
  throw new Error(t.length > 200 && b < t.length - 5 ? "AI trả về bị cắt ngang (sẽ tự đọc lại)." : "AI trả về không đúng khuôn (sẽ tự đọc lại).");
}

// ---------- 30/11/2026 Đọc ảnh ít lỗi: (3) kiểm tra logic · (2) so chéo với số Tesseract đọc trên máy QL ----------
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
export const isDayView = (p: any) => p?.kind === "store_revenue" && p.view === "day";
// (3) Số tự mâu thuẫn: % = thực hiện / mục tiêu, đạt ≤ tổng, ngày đã qua ≤ số ngày, số âm
export function checkBi(p: any): string[] {
  const out: string[] = [], el0 = num(p?.days_elapsed), tot0 = num(p?.days_total);
  // prog: % trên BI có thể là % SO TIẾN ĐỘ (target chia theo ngày đã qua) → khớp 1 trong 2 cách là được (đã thử trên 61 ảnh thật)
  const pctOk = (a: unknown, t: unknown, pc: unknown, label: string, prog = false) => {
    const A = num(a), T = num(t), P = num(pc);
    if (A === null || !T || P === null) return;
    const abs = (A * 100) / T;
    if (near(abs, P, Math.max(1.5, P * 0.04))) return;
    if (prog) { if (!el0 || !tot0) return; if (near((abs * tot0) / el0, P, Math.max(2, P * 0.06))) return; }
    out.push(`${label}: ${A} / ${T} = ${r1(abs)}%${prog && el0 && tot0 ? ` (so tiến độ ${r1((abs * tot0) / el0)}%)` : ""} nhưng ảnh ghi ${P}%`);
  };
  if (isDayView(p)) {
    for (const x of p.stores || []) {
      pctOk(x.dt_qd, x.target_day, x.pct_day, `siêu thị ${x.store_code} / target ngày`);
      if (num(x.dt_qd) === null || num(x.target_day) === null) out.push(`siêu thị ${x.store_code}: thiếu doanh thu hoặc target ngày`);
    }
    if (!(p.stores || []).length) out.push("chưa đọc được dòng siêu thị nào");
  } else if (p?.kind === "store_revenue") {
    const v = p.revenue || {};
    pctOk(v.dt_qd, v.target, v.pct_target, "DT quy đổi / target", true);
    if (num(v.dt_qd) === null) out.push("thiếu DT quy đổi");
  }
  if (p?.kind === "store_contest" || p?.kind === "staff_card") for (const x of p.programs || []) {
    if (num(x.actual) !== null && num(x.target)) pctOk(x.actual, x.target, x.pct, `"${x.name}"`);
    if ((num(x.pct) ?? 0) < 0 || (num(x.actual) ?? 0) < 0) out.push(`"${x.name}": số âm`);
  }
  if (p?.kind === "store_contest") {
    const c = num(p.programs_count), k = (p.programs || []).length;
    if (!k) out.push("chưa đọc được dòng chương trình nào"); else if (c && c !== k) out.push(`ảnh ghi ${c} chương trình nhưng đọc được ${k} dòng`);
    // D63: AI bỏ sót cột TARGET thì mọi dòng bị coi là "chưa giao target" → mất số âm thầm
    const noT = (p.programs || []).filter((x: any) => num(x.target) === null).length;
    if (k && noT * 2 > k) out.push(`thiếu cột TARGET ở ${noT}/${k} chương trình`);
  }
  if (p?.kind === "staff_card") {
    const s = p.staff || {};
    const thieu = [["mã NV", s.code], ["DT QĐ", num(s.revenue_qd)], ["MT", num(s.revenue_target)], ["% target", num(s.pct_target)], ["số bill", num(s.bills)]].filter(([, v]) => v === null || v === undefined || v === "").map(([l]) => l);
    if (thieu.length) out.push("thẻ đọc thiếu: " + thieu.join(", "));
    pctOk(s.revenue_qd, s.revenue_target, s.pct_target, "DT QĐ NV / MT", true);
    if (num(s.contest_passed) !== null && num(s.contest_total) !== null && num(s.contest_passed)! > num(s.contest_total)!) out.push("thi đua đạt > tổng chương trình");
    if (num(s.group_rank) && num(s.group_size) && num(s.group_rank)! > num(s.group_size)!) out.push("hạng > số người trong nhóm");
  }
  if (el0 !== null && tot0 !== null && (el0 > tot0 || tot0 > 31)) out.push(`ngày ${el0}/${tot0} không hợp lệ`);
  return out;
}
// (2) Số chính của ảnh (để so với số Tesseract đọc được)
function keyNums(p: any): { label: string; v: number; main: boolean }[] {
  const L: { label: string; v: number; main: boolean }[] = [], add = (label: string, x: unknown, main = false) => { const v = num(x); if (v !== null && v !== 0) L.push({ label, v, main }); };
  if (isDayView(p)) for (const x of p.stores || []) { add(`${x.store_code} DT`, x.dt_qd, true); add(`${x.store_code} target ngày`, x.target_day, true); }
  else if (p?.kind === "store_revenue") { const v = p.revenue || {}; add("DT quy đổi", v.dt_qd, true); add("Target", v.target, true); add("% HT target", v.pct_target, true); add("DT dự kiến", v.forecast); }
  if (p?.kind === "staff_card") { const s = p.staff || {}; add("DT QĐ", s.revenue_qd, true); add("MT", s.revenue_target, true); add("% target", s.pct_target, true); add("Bill", s.bills); add("% thi đua", s.contest_pct); }
  for (const x of p?.programs || []) { add(`"${x.name}" thực hiện`, x.actual); add(`"${x.name}" target`, x.target); add(`"${x.name}" %`, x.pct); }
  return L;
}
// So với danh sách số Tesseract đọc được: thiếu số chính / quá 1/3 số phụ → giữ lại (không tự ghi vào lũy kế) chờ QL xem
export function ocrCompare(p: any, ocr: number[]) {
  const nums = (ocr || []).map(Number).filter((x) => isFinite(x));
  if (nums.length < 8) return { skip: true, reason: "Tesseract đọc được quá ít số", n: nums.length };
  const has = (v: number) => nums.some((o) => near(o, v, Math.max(0.051, Math.abs(v) * 0.0005)));
  // Số chính tự khớp phép tính (thực đạt / mục tiêu = % theo tiến độ) thì coi là đúng dù Tesseract không thấy chữ số đó
  const el = num(p?.days_elapsed), tot = num(p?.days_total), same = (a: number | null, t: number | null, c: number | null) => a !== null && a > 0 && !!t && !!c && (near((a * 100) / t, c, Math.max(0.6, c * 0.01)) || (!!el && !!tot && near((a * 100 * tot) / t / el, c, Math.max(1, c * 0.02))));
  const proved = p?.kind === "staff_card" ? same(num(p.staff?.revenue_qd), num(p.staff?.revenue_target), num(p.staff?.pct_target)) : p?.kind === "store_revenue" ? same(num(p.revenue?.dt_qd), num(p.revenue?.target), num(p.revenue?.pct_target)) : false;
  const L = keyNums(p), miss = L.filter((x) => !has(x.v) && !(proved && x.main));
  const mainMiss = miss.filter((x) => x.main), sub = L.filter((x) => !x.main), subMiss = miss.filter((x) => !x.main);
  const bad = mainMiss.length > 0 || (sub.length >= 3 && subMiss.length / sub.length > 1 / 3);
  return { skip: false, total: L.length, matched: L.length - miss.length, miss: miss.slice(0, 12).map((x) => `${x.label} ${x.v}`), bad };
}
// Đọc 1 ảnh: AI đọc → kiểm tra logic (+ so Tesseract nếu có) → còn lỗi thì AI đọc lại 1 lần, chỉ rõ ô nghi sai → lấy lần ít lỗi hơn
export async function readBi(mime: string, b64: string, ocr?: number[], want = "", until = 0) {
  const score = (q: any) => { const iss = checkBi(q), oc = ocr ? ocrCompare(q, ocr) : null; return { iss, oc, n: iss.length + (oc && !oc.skip ? (oc.miss?.length || 0) : 0) }; };
  let p = await extract(mime, b64, "", want, "bi", until);
  const asked = want;
  if (want && p?.kind !== want) { want = ""; p = await extract(mime, b64, "", "", "bi", until); }   // úp nhầm mục → đọc lại, tự nhận loại
  let s = score(p), retried = false;
  if (s.n > 0) {
    if (until && until - Date.now() < 12000) throw new Error("AI lỗi: số nghi sai mà lượt này hết giờ kiểm lại (AI chậm quá), lượt sau đọc tiếp");   // D133
    const hint = `\n\nLẦN ĐỌC TRƯỚC CÓ SỐ NGHI SAI — đọc lại thật kỹ từng chữ số các ô sau (không đoán): ${[...s.iss, ...(s.oc?.miss || []).map((m: string) => "ô " + m + " không thấy trên ảnh")].slice(0, 15).join("; ")}.`;
    try { const p2 = await extract(mime, b64, hint, want, "bi2", until), s2 = score(p2); retried = true; if (s2.n < s.n) { p = p2; s = s2; } } catch { /* giữ lần 1 */ }
  }
  const hold = s.iss.length > 0 || !!(s.oc && !s.oc.skip && s.oc.bad);
  p._check = { issues: s.iss, ocr: s.oc, retried, hold, at: new Date().toISOString() };
  if (asked) p._want = asked;
  if (ocr?.length) p._ocr = ocr.slice(0, 1500);   // giữ số Tesseract để lần "Đọc lại" so tiếp
  return p;
}

// ---------- Tesseract trên máy QL (ảnh bỏ thẳng vào Drive): lấy ảnh · ghi kết quả so chéo · QL xác nhận số đúng ----------
const biPath = async () => { const p = await setting("BI_DRIVE_PATH"); return Array.isArray(p) ? p.map(String) : ["Tool Báo Cáo", "00 - Nhập doanh thu và thi đua"]; };
// ---------- 30/11/2026 Ảnh đã đọc xong + đã úp số lên tool → chuyển sang "<thư mục BI>/Đã úp lên tool/<ngày số liệu>" + đổi tên dễ nhận (Apps Script bản 7) ----------
export const DONE_DIR = "Đã úp lên tool";
// Lấy ảnh: trong thư mục BI hoặc đã chuyển vào thư mục "Đã úp lên tool"
export const getBiFile = async (id: string, path?: string[]) => { const pth = path || await biPath(); return drive({ action: "get", id, path: pth, path2: [...pth, DONE_DIR] }); };
const KIND_VN: Record<string, string> = { store_revenue: "Doanh thu", store_contest: "Thi đua", staff_card: "Thẻ NV" };
const CH_VN: Record<string, string> = { TGD: "TGDĐ", AAR: "Topzone" };
function doneName(r: any, staffName: (id: string) => string) {
  const d = r.data_through || vnParts().date, cap = r.captured_at ? vnParts(new Date(r.captured_at)).hm.replace(":", "h") : "";
  const who = r.kind === "staff_card" ? `${r.staff_id || r.data?.staff?.code || "?"} ${r.staff_id ? staffName(r.staff_id) : (r.data?.staff?.name || "")}`.trim() : (CH_VN[r.channel] || r.channel || "");
  return [d, cap, isDayView(r.data) ? "Doanh thu trong ngày" : KIND_VN[r.kind] || "Ảnh", who].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}
// Chuyển các ảnh đọc OK (không bị giữ vì số nghi sai) — rows = dòng bi_files; max ảnh / lần
export async function moveDone(rows: any[], path?: string[], max = 15) {
  if ((await driveVersion()) < 7) return { moved: 0, need: "Apps Script bản 7" };
  const pth = path || await biPath(), todo = rows.filter((r) => r.status === "ok" && r.kind !== "other" && !r.data?._check?.hold && !r.data?._moved).slice(0, max);
  if (!todo.length) return { moved: 0 };
  const staff: any[] = await rest("staff?select=id,name").catch(() => []), nm = (id: string) => staff.find((s) => s.id === id)?.name || "";
  let moved = 0;
  const mv1 = async (r: any) => {
    try {
      const name = doneName(r, nm), d = r.data_through || vnParts().date;
      const m = await drive({ action: "move", id: r.file_id, path: pth, path2: [...pth, DONE_DIR], to: [...pth, DONE_DIR, d], name });
      const data = { ...(r.data || {}), _moved: { at: new Date().toISOString(), name: m.name, from: r.name } };
      await rest(`bi_files?file_id=eq.${encodeURIComponent(r.file_id)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ name: m.name || name, url: m.url || r.url, data }) });
      moved++;
    } catch { /* file đã bị xoá / chuyển tay → bỏ qua */ }
  };
  // D133: ảnh đầu của mỗi ngày số liệu chuyển trước (tạo thư mục ngày 1 lần), còn lại chuyển 4 ảnh cùng lúc
  const seenD = new Set<string>(), first = todo.filter((r) => { const d = String(r.data_through || ""); if (seenD.has(d)) return false; seenD.add(d); return true; });
  for (const r of first) await mv1(r);
  await pool(todo.filter((r) => !first.includes(r)), 4, mv1);
  return { moved };
}
const BI_ROW = "file_id,name,url,kind,channel,staff_id,captured_at,data_through,status,data,file_updated";
export async function biImage(fileId: string) {
  const row = (await rest(`bi_files?select=file_id&file_id=eq.${encodeURIComponent(fileId)}`))[0];
  if (!row) throw new Error("Không có ảnh này trong danh sách BI.");
  const g = await getBiFile(fileId);
  return { mime: g.file?.mime || "image/jpeg", data: g.data };
}
export async function biOcr(fileId: string, ocr: number[], actor: string) {
  const row = (await rest(`bi_files?select=file_id,status,data&file_id=eq.${encodeURIComponent(fileId)}`))[0];
  if (!row || row.status !== "ok") return { skip: true };
  const d = row.data || {}, oc = ocrCompare(d, ocr), was = !!d._check?.hold;
  const iss = d._check?.issues || [], hold = !d._check?.accepted && (iss.length > 0 || (!oc.skip && !!oc.bad));
  d._check = { ...(d._check || {}), ocr: oc, hold, ocr_at: new Date().toISOString(), ocr_by: actor };
  d._ocr = (ocr || []).slice(0, 1500);
  await rest(`bi_files?file_id=eq.${encodeURIComponent(fileId)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ data: d }) });
  return { ...oc, hold, newHold: hold && !was };
}
// QL xem ảnh, thấy số đúng → bỏ giữ, ghi vào bảng thi đua / lũy kế NV như bình thường
export async function biAccept(fileId: string, actor: string) {
  const row = (await rest(`bi_files?select=file_id,data&file_id=eq.${encodeURIComponent(fileId)}`))[0];
  if (!row) throw new Error("Không có ảnh này.");
  const d = row.data || {}; d._check = { ...(d._check || {}), hold: false, accepted: true, accepted_by: actor, accepted_at: new Date().toISOString() };
  await rest(`bi_files?file_id=eq.${encodeURIComponent(fileId)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ data: d }) });
  const contest = await applyContest(actor).catch(() => null), proposals = await proposeFromCards(actor).catch(() => 0);
  const mv = await moveDone(await rest(`bi_files?select=${BI_ROW}&file_id=eq.${encodeURIComponent(fileId)}`)).catch(() => ({ moved: 0 }));
  return { contestRows: contest, proposals, moved: mv.moved };
}

type FileMeta = { id: string; name: string; updated?: string; url?: string };
// Ghi kết quả 1 ảnh: ghép kênh (TGD / AAR) và mã NV, chuẩn hoá ngày
export async function saveExtraction(f: FileMeta, p: any, actor: string) {
  // Thẻ NV mà AI không đọc ra mã lẫn tên (chữ nhỏ, AI bỏ sót) → coi là lỗi để lượt sau tự đọc lại
  if (p?.kind === "staff_card" && !String(p.staff?.code || "").trim() && !String(p.staff?.name || "").trim()) throw new Error("AI chưa đọc được mã / tên NV trên thẻ (sẽ tự đọc lại).");
  const stores = (await setting("BI_STORES")) || {};
  const code = String(p.store_code || "").replace(/\D/g, "") || null;
  let channel = ["TGD", "AAR"].includes(p.channel) ? p.channel : (code && stores[code]) || null;
  let staff_id: string | null = null;
  if (p.kind === "staff_card" && p.staff) {
    const staff: { id: string; name: string; dept?: string }[] = await rest("staff?select=id,name,dept");
    const sc = String(p.staff.code || "").trim();
    let st = staff.find((x) => x.id === sc);
    if (!st && p.staff.name) { const nn = norm(p.staff.name); const c = staff.filter((x) => norm(x.name) === nn); if (c.length === 1) st = c[0]; }
    staff_id = st?.id || null;
    channel = ({ "TGDĐ": "TGD", "Topzone": "AAR" } as Record<string, string>)[st?.dept || ""] || channel;   // kênh theo bộ phận NV trong tool
  }
  const month = /^\d{4}-\d{2}$/.test(String(p.month || "")) ? p.month : null;
  let through = /^\d{4}-\d{2}-\d{2}$/.test(String(p.data_through || "")) ? p.data_through : null;
  if (!through && month && num(p.days_elapsed)) through = `${month}-${String(p.days_elapsed).padStart(2, "0")}`;
  const cap = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(String(p.captured_at || "")) ? new Date(p.captured_at.replace(" ", "T") + ":00+07:00").toISOString() : null;
  const rawProgs = (p.programs || []).length;
  // D60: tên môn đổi ngay sang tên trong tool; bỏ môn chưa giao target (target < 0,05 hoặc % hàng nghìn); môn "chưa có số" gộp trùng
  const alias = await biAlias(), nm = (x: unknown) => alias(cleanProg(String(x ?? "")));
  if (p.programs) p.programs = p.programs.filter((x: any) => (num(x.pct) ?? 0) <= 2000 && !(p.kind === "store_contest" && (num(x.target) ?? 0) < NO_TARGET)).map((x: any) => ({ ...x, name: nm(x.name) }));
  if (p.nodata_programs) { const has = new Set((p.programs || []).map((x: any) => x.name)); p.nodata_programs = [...new Set(p.nodata_programs.map(nm) as string[])].filter((x) => x && !has.has(x)); }
  if (p.kind === "store_contest") {
    if (!(p.programs || []).length) throw new Error(rawProgs ? "AI đọc sót cột TARGET bảng thi đua (không còn chương trình nào), tool sẽ tự đọc lại." : "AI chưa đọc được môn nào trên bảng thi đua, tool sẽ tự đọc lại.");
    // D63: môn chạy thi đua chưa bán (ảnh để trống) = 0%
    p.programs = (p.programs || []).map((x: any) => ((num(x.target) ?? 0) > 0 ? { ...x, actual: num(x.actual) ?? 0, pct: num(x.pct) ?? (num(x.actual) ? null : 0) } : x));
    // D152: bảng Realtime chỉ có số hôm nay, không được thay bảng lũy kế → so target với ảnh lũy kế gần nhất, không chỉ dựa vào AI
    const old: any[] = channel && month ? (await rest(`bi_files?select=data&kind=eq.store_contest&status=eq.ok&channel=eq.${channel}&month=eq.${month}&file_id=neq.${encodeURIComponent(f.id)}&order=data_through.desc.nullslast,captured_at.desc.nullslast&limit=5`).catch(() => [])) : [];
    const last = old.find((r: any) => !r.data?._check?.hold)?.data?.programs || [], small = isDayTable(p.programs, last), bad: string[] = [];
    const fresh = !p._check?.accepted;
    if (small === true && p.view !== "day" && fresh) bad.push("target thấp hơn hẳn ảnh lũy kế trước, có thể là bảng Realtime");
    if (small === false) p.view = "month";
    if (p.view !== "day" && fresh && !num(p.programs_count) && p.programs.length < last.length) bad.push(`ảnh chỉ thấy ${p.programs.length}/${last.length} môn, có thể bị cắt`);
    if (bad.length) p._check = { ...(p._check || {}), issues: [...(p._check?.issues || []), ...bad], hold: true };
  }
  // thẻ thiếu doanh thu = AI đọc sót → lỗi để lượt sau tự đọc lại (không ghi thẻ trống)
  if (p.kind === "staff_card" && num(p.staff?.revenue_qd) === null) throw new Error("AI đọc sót thẻ NV (thiếu doanh thu), tool sẽ tự đọc lại.");
  // D151: thẻ ghi 12 môn mà chỉ đọc được 1–2 môn (23/12) → đọc lại; đã thử 3 lần vẫn vậy thì nhận số doanh thu, môn thiếu coi là chưa rõ
  if (p.kind === "staff_card" && (num(p.staff?.contest_total) ?? 0) >= 4 && ((p.programs || []).length + (p.nodata_programs || []).length) * 2 < num(p.staff?.contest_total)!) {
    const old: any[] = await rest(`bi_files?select=data&file_id=eq.${encodeURIComponent(f.id)}`).catch(() => []);
    if ((Number(old[0]?.data?.tries) || 0) < 3) throw new Error("AI đọc sót môn thi đua trên thẻ NV, tool sẽ tự đọc lại.");
  }
  // bảng thi đua chụp buổi sáng không ghi ngày: số là của hết ngày hôm trước
  // D63: ảnh không ghi ngày → lấy theo giờ chụp (trước đây để trống nên bị xếp sau ảnh cũ, không được dùng)
  if (p.kind === "store_contest" && cap) {
    const c = vnParts(new Date(cap));
    if (!through || through === c.date) through = c.hm < "09:30" ? addDays(c.date, -1) : c.date;
  }
  // D63: số TRONG NGÀY (target ngày, 1 hoặc 2 siêu thị) để riêng: channel / month trống nên không lẫn vào lũy kế tháng
  const day = isDayView(p);
  if (day) {
    p.stores = (p.stores || []).map((x: any) => { const c = String(x.store_code || "").replace(/\D/g, ""); return { ...x, store_code: c, channel: stores[c] || null }; });
    // D152: ảnh cắt ngang thẻ của 1 siêu thị → vẫn dùng siêu thị đã thấy đủ số
    const full = p.stores.filter((x: any) => num(x.dt_qd) !== null && num(x.target_day));
    if (full.length && full.length < p.stores.length) { p.stores = full; const iss = checkBi(p), oc = p._check?.ocr; p._check = { ...p._check, issues: iss, hold: iss.length > 0 || !!(oc && !oc.skip && oc.bad) }; }
    delete p.revenue;
    through = cap ? vnParts(new Date(cap)).date : through || vnParts().date;
  }
  const noCh = day || (p.kind === "store_contest" && p.view === "day");
  const row = {
    file_id: f.id, name: f.name || "", file_updated: f.updated || "", url: f.url || "", kind: ["store_revenue", "store_contest", "staff_card"].includes(p.kind) ? p.kind : "other",
    store_code: noCh ? null : code, channel: noCh ? null : channel, staff_id, captured_at: cap, data_through: through, month: noCh ? null : month || (through ? through.slice(0, 7) : null),
    data: p, status: "ok", error: "", processed_at: new Date().toISOString(), processed_by: actor,
  };
  await rest("bi_files?on_conflict=file_id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(row) });
  return row;
}
// Ảnh đọc lỗi: ghi lỗi + số lần đã thử (data.tries) để lượt sau tự đọc lại (tối đa BI_MAX_TRIES lần)
// (4) AI hết lượt / quá tải (busy) KHÔNG tính vào số lần thử: chờ 1 giờ rồi tự đọc lại (tối đa 24 lần ≈ 1 ngày)
async function saveError(f: FileMeta, msg: string, actor: string, tries = 1, busy = 0, want = "", sha = "", at = "") {
  // ảnh đã đọc được số thì không bao giờ ghi đè bằng lỗi
  if ((await rest(`bi_files?select=status&file_id=eq.${encodeURIComponent(f.id)}`).catch(() => []))[0]?.status === "ok") return;
  await rest("bi_files?on_conflict=file_id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ file_id: f.id, name: f.name || "", file_updated: f.updated || "", url: f.url || "", kind: "other", status: "error",
      error: (busy ? "⏳ AI hết lượt miễn phí — tool tự đọc lại sau ít phút. " : "") + msg.slice(0, 450), data: { tries, busy, ...(busy && !/\b429\b|quota|RESOURCE_EXHAUSTED/i.test(msg) ? { slow: true } : {}), ...(want ? { _want: want } : {}), ...(sha ? { _sha: sha } : {}), ...(at ? { _at: at } : {}) }, processed_at: new Date().toISOString(), processed_by: actor }) });
}
const BI_MAX_TRIES = 4, BUSY_MAX = 72;
const aiBusy = (msg: string) => /AI lỗi/.test(msg) && /\b(429|503|500)\b|quota|hết lượt|RESOURCE_EXHAUSTED|overload|UNAVAILABLE|chậm quá/i.test(msg);

// D59: tên môn trên BI → tên môn trong tool (BI_ALIAS); môn target < 0,05 trên BI = chưa giao target → bỏ
export const NO_TARGET = 0.05;
const STORE_TOTAL = /^(topzone|tgdd|the gioi di dong)$/;
export async function biAlias() {
  const m = (await setting("BI_ALIAS")) || {}, list = Object.entries(m as Record<string, string>);
  return (name: string) => { const k = ikey(name), hit = list.find(([a]) => a === k) || (/(\.\.\.|…)\s*$/.test(name) && k.length >= 12 ? list.find(([a]) => a.startsWith(k)) : undefined); return hit ? hit[1] : name; };
}
// Bảng thi đua siêu thị từ ảnh "BC Thi đua" mới nhất của mỗi kênh trong tháng mới nhất + dòng TỔNG (cộng 2 kênh)
export async function applyContest(actor: string) {
  const rows: any[] = await rest("bi_files?select=channel,month,data_through,captured_at,data&kind=eq.store_contest&status=eq.ok&channel=not.is.null&order=month.desc.nullslast,data_through.desc.nullslast,captured_at.desc.nullslast&limit=40");
  if (!rows.length) return null;
  const month = rows[0].month, latest = new Map<string, any>();
  for (const r of rows) if (r.month === month && !latest.has(r.channel) && !r.data?._check?.hold && (r.data?.programs || []).length) latest.set(r.channel, r);   // bỏ qua ảnh số nghi sai và ảnh đọc ra 0 môn (không để xoá mất số ngày trước)
  const rev: any[] = await rest(`bi_files?select=data&kind=eq.store_revenue&channel=not.is.null&status=eq.ok${month ? `&month=eq.${month}` : ""}&order=data_through.desc.nullslast&limit=1`);
  const el = num(rev[0]?.data?.days_elapsed), tot = num(rev[0]?.data?.days_total);
  const alias = await biAlias(), sync: any[] = [];
  const out: any[] = [], sum = new Map<string, { name: string; type: string; actual: number; target: number; fc: number[]; fw: number; rank: string }>();
  const live = [...latest.values()].some((r) => doneDay(r.data_through, r.captured_at) !== r.data_through);   // D152: ảnh giữa ngày thì số ngày đã qua của ảnh doanh thu không còn khớp
  for (const ch of ["TGD", "AAR"]) {
    const r = latest.get(ch); if (!r) continue;
    for (const p of r.data?.programs || []) {
      const name = alias(cleanProg(p.name)); if (!name) continue;
      if ((num(p.target) ?? 0) < NO_TARGET) continue;
      const type = p.unit === "SL" ? "SỐ LƯỢNG" : "DOANH THU", actual = num(p.actual) ?? 0, target = num(p.target) ?? 0;
      const rate = num(p.pct) ?? (target ? (actual * 100) / target : 0), fc = num(p.forecast) ?? (el && tot ? (rate * tot) / el : rate);
      out.push({ name, type, actual, target, rateMonth: r1(rate), forecast: r1(fc), rank: p.rank ? String(p.rank) : "-", branch: ch });
      // dòng tổng cả siêu thị ("Topzone", "TGDĐ") không phải môn → không chia cho NV
      if (!STORE_TOTAL.test(norm(name))) sync.push({ store: ch === "AAR" ? "Topzone" : "TGDĐ", name, target, pct: r1(rate) });
      const k = norm(name) + "|" + type, s = sum.get(k) || { name, type, actual: 0, target: 0, fc: [], fw: 0, rank: "-" };
      s.actual += actual; s.target += target; s.fc.push(fc); s.fw += fc * target; sum.set(k, s);
    }
  }
  for (const s of sum.values()) {
    const rate = s.target ? (s.actual * 100) / s.target : 0;
    const fc = s.target ? (live ? s.fw / s.target : el && tot ? (rate * tot) / el : s.fc.reduce((a, b) => a + b, 0) / s.fc.length) : 0;
    out.push({ name: s.name, type: s.type, actual: Math.round(s.actual * 100) / 100, target: Math.round(s.target * 100) / 100, rateMonth: r1(rate), forecast: r1(fc), rank: "-", branch: "TỔNG" });
  }
  if (!out.length) return null;
  await rpc("_store_contest_set", { p_rows: out, p_actor: actor });
  const thr = [...latest.values()].map((r) => r.data_through).filter(Boolean).sort().pop();
  if (month && thr) await rpc("_contest_sync", { p_rows: sync, p_month: month + "-01", p_through: thr, p_actor: "tu-dong (ảnh thi đua)" }).catch(() => 0);
  return out.length;
}

// ---------- B16b: thẻ NV → đề xuất chờ QL duyệt (bi_proposals) ----------
const ikey = (s: string) => norm(String(s || "").replace(/(\.\.\.|…)\s*$/, "")).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
// Ghép tên chương trình trên BI với môn thi đua tháng của NV trong tool: trùng tên, hoặc 1 bên là phần đầu của bên kia (chỉ khi duy nhất)
export function matchItem(biName: string, tool: { name: string; target: number }[], used: Set<string>, exact = false) {
  const b = ikey(biName); if (!b) return null;
  const free = tool.filter((t) => !used.has(t.name));
  let c = free.filter((t) => ikey(t.name) === b);
  if (c.length !== 1 && !exact) c = free.filter((t) => { const k = ikey(t.name); return k && (b.startsWith(k + " ") || k.startsWith(b + " ")); });
  return c.length === 1 ? c[0] : null;
}
// Ghép cả danh sách: lượt 1 trùng tên, lượt 2 theo phần đầu tên (để "Sim" không tranh với "Sim ĐMX")
export function matchAll(names: string[], tool: { name: string; target: number }[]) {
  const used = new Set<string>(), out = new Array(names.length).fill(null);
  for (const exact of [true, false]) names.forEach((nm, i) => { if (out[i]) return; const m = matchItem(nm, tool, used, exact); if (m) { used.add(m.name); out[i] = m; } });
  return out as ({ name: string; target: number } | null)[];
}
// Target mà BI dùng để tính % trên thẻ NV; không biết target siêu thị thì dùng target đã giao trong tool
export function biBase(it: { name: string; target: number }, dept: string, storeItems: { store: string; name: string; store_target: number }[], split: Record<string, number>) {
  const s = storeItems.find((x) => x.store === dept && x.name === it.name), n = Number(split?.[dept]);
  return s && Number(s.store_target) > 0 && n > 0 ? Math.round((Number(s.store_target) / n) * 100) / 100 : it.target;
}
export function zeroItems(nodata: string[], tool: { name: string; target: number }[], have: { name: string | null }[], alias: (s: string) => string) {
  const used = new Set(have.map((x) => x.name).filter(Boolean));
  return matchAll(nodata.map((x) => alias(String(x))), tool.filter((t) => !used.has(t.name))).filter(Boolean) as { name: string; target: number }[];
}
// D70: target mà BI dùng cho từng môn trên thẻ 1 NV (để đổi % → số còn thiếu). Trả { norm tên trên BI → { base, sl } }
export async function cardBases(cards: { staff_id: string; month: string; data: any }[]) {
  const out = new Map<string, Map<string, { base: number; sl: boolean }>>();
  if (!cards.length) return out;
  const [alias, split, storeItems, staff, measures] = await Promise.all([biAlias(), setting("CONTEST_BI_SPLIT"),
    rest("items?select=store,name,store_target&store_target=gt.0") as Promise<any[]>, rest("staff?select=id,dept") as Promise<any[]>, rest("item_measures?select=name,measure") as Promise<any[]>]);
  for (const c of cards) {
    const t = (await rest(`monthly_targets?select=items&staff_id=eq.${encodeURIComponent(c.staff_id)}&month=eq.${c.month}-01`))[0];
    const tool = ((t?.items || []) as any[]).map((x) => ({ name: String(x.name), target: Number(x.target) || 0 }));
    const names = [...((c.data?.programs || []) as any[]).map((p) => String(p.name)), ...((c.data?.nodata_programs || []) as string[]).map(String)];
    const hit = matchAll(names.map(alias), tool), m = new Map<string, { base: number; sl: boolean }>();
    const dept = String(staff.find((s) => s.id === c.staff_id)?.dept || "");
    names.forEach((nm, i) => { const it = hit[i]; if (!it) return; const base = biBase(it, dept, storeItems, split || {}); if (!(base > 0)) return;
      m.set(nm, { base, sl: (measures.find((x) => x.name === it.name)?.measure || (base === Math.trunc(base) && base <= 200 ? "sl" : "dtqd")) === "sl" }); });
    out.set(c.staff_id + "|" + c.month, m);
  }
  return out;
}
// Tạo đề xuất cho các thẻ NV chưa có đề xuất; trả số đề xuất mới (và báo QL qua thông báo đẩy)
export async function proposeFromCards(actor: string) {
  const cards: any[] = await rest("bi_files?select=file_id,staff_id,data_through,data&kind=eq.staff_card&status=eq.ok&staff_id=not.is.null&data_through=not.is.null&order=data_through&limit=500");
  if (!cards.length) return 0;
  const have = new Set(((await rest("bi_proposals?select=file_id&limit=5000")) as any[]).map((x) => x.file_id));
  const todo = cards.filter((c) => !have.has(c.file_id) && !c.data?._check?.hold);   // số nghi sai → chờ QL xem (✅ Số đúng) mới ghi
  if (!todo.length) return 0;
  const measures = new Map(((await rest("item_measures?select=name,measure")) as any[]).map((x) => [x.name, x.measure]));
  const alias = await biAlias();
  // D63: BI tính % trên thẻ theo target BI giao mỗi NV (target siêu thị ÷ CONTEST_BI_SPLIT), khác target mình giao (CONTEST_SPLIT)
  const biSplit = (await setting("CONTEST_BI_SPLIT")) || {};
  const storeItems: any[] = await rest("items?select=store,name,store_target&store_target=gt.0");
  const depts = new Map(((await rest("staff?select=id,dept")) as any[]).map((x) => [x.id, x.dept]));
  let made = 0, applied = 0; const who: string[] = [];
  for (const c of todo) {
    const month = c.data_through.slice(0, 7) + "-01";
    const t = (await rest(`monthly_targets?select=items,revenue_target&staff_id=eq.${encodeURIComponent(c.staff_id)}&month=eq.${month}`))[0];
    // D60: chưa khai target doanh thu tháng → lấy MT trên thẻ BI (không đè số QL đã nhập)
    const mt = num(c.data?.staff?.revenue_target);
    if (t && t.revenue_target === null && mt && mt > 0) await rest(`monthly_targets?staff_id=eq.${encodeURIComponent(c.staff_id)}&month=eq.${month}&revenue_target=is.null`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ revenue_target: mt, updated_at: new Date().toISOString() }) }).catch(() => {});
    const tool = ((t?.items || []) as any[]).map((x) => ({ name: String(x.name), target: Number(x.target) || 0 }));
    const progs = ((c.data?.programs || []) as any[]).filter((p) => num(p.pct) !== null && num(p.pct)! <= 2000);   // % hàng triệu = môn chưa giao target
    const hit = matchAll(progs.map((p) => alias(p.name)), tool), items: any[] = [];
    const dept = depts.get(c.staff_id) || "";
    for (const [i, p] of progs.entries()) {
      const pct = num(p.pct)!, it = hit[i];
      if (!it) { items.push({ name: null, bi_name: p.name, pct }); continue; }
      const base = biBase(it, dept, storeItems, biSplit);
      const sl = (measures.get(it.name) || (base === Math.trunc(base) && base <= 200 ? "sl" : "dtqd")) === "sl";
      const v = (pct * base) / 100;
      items.push({ name: it.name, bi_name: p.name, pct, target: it.target, base, value: base ? (sl ? Math.round(v) : Math.round(v * 100) / 100) : null, sl });
    }
    // D63: môn thẻ ghi "chưa có số liệu" = chưa bán → ghi 0%
    for (const it of zeroItems(c.data?.nodata_programs || [], tool, items, alias)) items.push({ name: it.name, bi_name: it.name, pct: 0, target: it.target, value: 0, nodata: true });
    const r = await rpc("_bi_propose", { p: { file_id: c.file_id, staff_id: c.staff_id, as_of: c.data_through, revenue: num(c.data?.staff?.revenue_qd), items }, p_actor: actor });
    if (r?.status === "applied") { made++; applied++; }
    else if (r?.status === "success") { made++; who.push(c.staff_id); }
  }
  // B16c: thường tự cập nhật luôn (BI_AUTO_APPLY) → chỉ báo QL khi còn thẻ phải duyệt tay (khoá sổ / tắt tự cập nhật)
  if (who.length) {
    try {
      const mgr: any[] = await rest("memberships?select=staff_id&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null");
      await pushMany(mgr.map((x) => ({ staff_id: x.staff_id, data: { title: `🟡 ${who.length} số BI của NV chờ duyệt`, body: "Không tự cập nhật được (tắt tự cập nhật hoặc ngày đã khoá sổ) — mở trang Siêu thị để xử lý", url: "https://dohung712.github.io/baocao/v2/#store", tag: "bi-approve" } })));
    } catch { /* không có máy nào bật thông báo */ }
  }
  return made;
}

// Đọc ảnh BI trong thư mục — CHỈ ảnh úp / sửa TRONG NGÀY (giờ VN), bỏ qua ảnh cũ cho nhanh (force = mã file QL bấm "Đọc lại").
//   Ảnh mới hoặc vừa sửa → đọc; ảnh lỗi → tự đọc lại (retryWait), tối đa 4 lần. Mỗi lần tối đa `limit` ảnh để không quá giờ chạy.
//   AI quá tải / hết hạn mức → dừng lượt này, lượt sau đọc tiếp.
//   budgetMs: chỉ bắt đầu ảnh mới khi lượt này chạy chưa quá budgetMs (Edge Function tối đa 150 giây / lần)
//   D133: đọc 4 ảnh cùng lúc; ảnh Antigravity đã đọc sẵn thì nhận hết trong lượt, không tính vào limit; mọi ảnh phải xong trước giây thứ 105
export async function biSync(actor: string, limit = 8, force: string[] = [], budgetMs = 45000) {
  const t0 = Date.now();
  if ((await driveVersion()) < 3) throw new Error("Apps Script trên Google Drive cần bản 3 (supabase/apps-script/drive-upload.gs).");
  const p = await setting("BI_DRIVE_PATH");
  const path = Array.isArray(p) ? p.map(String) : ["Tool Báo Cáo", "00 - Nhập doanh thu và thi đua"];
  const l = await drive({ action: "list", path, limit: 120 });
  const today = vnParts().date, forced = new Set(force.map(String));
  const files: any[] = (l.files || []).filter((f: any) => IMG.test(f.mime));
  const side = new Map<string, any>(((l.files || []) as any[]).filter((f) => String(f.name).endsWith(SIDE_EXT)).map((f) => [String(f.name), f]));   // D127 số do Antigravity trên máy QL đọc sẵn
  // ảnh hôm nay + ảnh đang chờ AI có lượt lại (busy) dù úp từ hôm qua
  const busyIds = new Set(((await rest("bi_files?select=file_id&status=eq.error&data->>busy=gt.0&limit=200").catch(() => [])) as any[]).map((x) => x.file_id));
  const fresh = files.filter((f) => forced.has(f.id) || busyIds.has(f.id) || (f.updated && vnParts(new Date(f.updated)).date === today));
  // "Đọc lại" ảnh đã chuyển sang thư mục Đã úp lên tool (không còn trong danh sách thư mục BI)
  const missing = [...new Set([...forced, ...busyIds])].filter((id) => !files.some((f) => f.id === id));
  if (missing.length) for (const r of (await rest(`bi_files?select=file_id,name,url,file_updated&file_id=in.(${missing.map(encodeURIComponent).join(",")})`)) as any[]) fresh.push({ id: r.file_id, name: r.name, url: r.url, updated: r.file_updated, mime: "image/jpeg" });
  const ids = fresh.map((f) => f.id);
  const done: any[] = ids.length ? await rest(`bi_files?select=file_id,file_updated,status,data,processed_at&file_id=in.(${ids.map((x) => encodeURIComponent(x)).join(",")})`) : [];
  const seen = new Map(done.map((d) => [d.file_id, d]));
  const now = Date.now();
  const todo = fresh.filter((f) => {
    const s = seen.get(f.id);
    if (!s && !forced.has(f.id) && waitSide(f.name, f.updated, side.has(f.name + SIDE_EXT), now)) return false;
    if (!s || forced.has(f.id)) return true;
    if (s.status === "error" && Number(s.data?.busy)) return Number(s.data.busy) < BUSY_MAX && now - Date.parse(s.processed_at) >= retryWait(s.data);
    if (s.status === "error") return (Number(s.data?.tries) || 1) < BI_MAX_TRIES && now - Date.parse(s.processed_at) >= retryWait(s.data);
    return s.file_updated !== f.updated && s.file_updated !== "upload";
  });
  let ok = 0, errors = 0, stopped = "", n = 0, lastErr = "";
  const until = t0 + 105000, sideOf = (f: any) => !forced.has(f.id) && seen.get(f.id)?.status !== "error" ? side.get(f.name + SIDE_EXT) : null;
  const one = async (f: any) => {
    n++;
    const prev = seen.get(f.id), prevBusy = prev?.status === "error" ? Number(prev.data?.busy) || 0 : 0;
    const tries = prev?.status === "error" ? (Number(prev.data?.tries) || 1) + (prevBusy ? 0 : 1) : 1;
    try {
      // D127: có file số của Antigravity và số không tự mâu thuẫn → dùng luôn, không tốn lượt Gemini. QL bấm Đọc lại hoặc lần trước lỗi → Gemini đọc
      const sd = sideOf(f);
      let p: any = null, spare: any = null;
      if (sd) try {
        const t = await getBiFile(sd.id, path), q = parseSide(new TextDecoder().decode(Uint8Array.from(atob(t.data), (c) => c.charCodeAt(0))), Object.keys(BI_SCHEMA.properties));
        if (q) { const iss = checkBi(q); q._check = { issues: iss, ocr: null, retried: false, hold: iss.length > 0, at: new Date().toISOString(), by: "antigravity" }; if (iss.length) spare = q; else p = q; }
      } catch { /* không lấy được file số → Gemini đọc */ }
      if (!p) try { const g = await getBiFile(f.id, path); p = await readBi(g.file?.mime || f.mime, g.data, prev?.data?._ocr, prev?.data?._want || "", until); } catch (e) { if (!spare) throw e; p = spare; }
      await saveExtraction({ id: f.id, name: f.name, updated: f.updated, url: f.url }, stamp(p, prev?.data?._at), actor);
      ok++;
      if (sd) await drive({ action: "move", id: sd.id, path, to: [...path, DONE_DIR, today] }).catch(() => null);
    } catch (e) {
      const msg = String((e as Error).message); errors++;
      // Đọc lại ảnh đã có số đúng mà lỗi → GIỮ số cũ, không ghi đè bằng lỗi
      const busy = aiBusy(msg);
      if (prev?.status !== "ok") await saveError({ id: f.id, name: f.name, updated: f.updated, url: f.url }, msg, actor, busy ? (Number(prev?.data?.tries) || 1) : tries, busy ? prevBusy + 1 : 0, prev?.data?._want || "", prev?.data?._sha || "", prev?.data?._at || "").catch(() => {});
      else lastErr = msg;
      if (aiBusy(msg)) { stopped = "AI đang quá tải / hết hạn mức — lượt sau đọc tiếp"; }
    }
  };
  const ready = todo.filter(sideOf).slice(0, 15), rest1 = todo.filter((f) => !sideOf(f)).slice(0, limit);
  const go = () => !stopped && Date.now() - t0 <= budgetMs;
  await pool(ready, 4, one, (i: number) => i === 0 || go());
  await pool(rest1, 4, one, (i: number) => n === 0 || go());
  const applied = ok ? await applyContest(actor).catch(() => null) : null;
  const proposals = ok ? await proposeFromCards(actor).catch(() => 0) : 0;
  // Ảnh đã đọc OK còn nằm trong thư mục BI (kể cả ảnh cũ) → chuyển sang Đã úp lên tool/<ngày> + đổi tên (ảnh vừa sửa sau lần đọc thì để lượt sau đọc lại trước)
  let moved = 0, moveNeed = "";
  try {
    const inDir = new Map(files.map((f) => [f.id, f]));
    const cand: any[] = inDir.size ? await rest(`bi_files?select=${BI_ROW}&status=eq.ok&file_id=in.(${[...inDir.keys()].slice(0, 120).map(encodeURIComponent).join(",")})`) : [];
    const mv = await moveDone(cand.filter((r) => r.file_updated === "upload" || r.file_updated === inDir.get(r.file_id)?.updated), path); moved = mv.moved; moveNeed = (mv as any).need || "";
  } catch { /* không chuyển được thì lượt sau thử lại */ }
  return { moved, moveNeed, total: files.length, today: fresh.length, read: ok, errors, remaining: stopped ? 0 : Math.max(0, todo.length - n), stopped, lastErr, contestRows: applied, proposals, folder: l.folder?.url || "" };
}

// D53: link thư mục BI trên Drive (lưu vào cài đặt BI_FOLDER để lần sau mở ngay)
export async function biFolder() {
  const l = await drive({ action: "list", path: await biPath(), limit: 1 }), url = String(l.folder?.url || "");
  if (url) await rest("settings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ key: "BI_FOLDER", value: { id: l.folder.id, url } }]) });
  return url;
}

// QL chọn ảnh từ máy: lưu vào thư mục BI trên Drive rồi đọc luôn
export async function biUpload(actor: string, items: { name: string; mime: string; data: string; ocr?: number[]; want?: string; at?: string }[]) {
  const t0 = Date.now();
  const p = await setting("BI_DRIVE_PATH");
  const path = Array.isArray(p) ? p.map(String) : ["Tool Báo Cáo", "00 - Nhập doanh thu và thi đua"];
  // các ảnh trong 1 lần gửi chạy cùng lúc; kết quả trả đúng thứ tự gửi lên
  const one = async (it: (typeof items)[number]): Promise<any> => {
    if (!IMG.test(it.mime) || !it.data || it.data.length > 14_000_000) return { name: it.name, saved: false, error: "Không phải ảnh hoặc quá lớn" };
    const want = WANTS.includes(it.want || "") ? it.want! : "", label = KIND_VN[want] ? KIND_VN[want] + " - " : "";
    const sha = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(it.data)))].map((x) => x.toString(16).padStart(2, "0")).join("");
    // D58: đúng ảnh này đã úp rồi → đã đọc được thì thôi; lần trước lỗi thì đọc lại trên file cũ (không tạo file trùng trên Drive)
    const dup = (await rest(`bi_files?select=file_id,name,url,kind,staff_id,channel,status,data&data->>_sha=eq.${sha}&order=processed_at.desc&limit=1`).catch(() => []))[0];
    if (dup?.status === "ok") return { id: dup.file_id, name: dup.name, kind: dup.kind, staff_id: dup.staff_id, channel: dup.channel, hold: !!dup.data?._check?.hold, dup: true };
    let f: any = dup ? { id: dup.file_id, name: dup.name, url: dup.url } : null;
    if (!f) try { f = await drive({ action: "upload", path, name: (label + String(it.name || "bi.jpg")).replace(/[\\/:*?"<>|]+/g, "_").slice(0, 120), mime: it.mime, data: it.data }); }
    catch (e) { return { name: it.name, saved: false, error: "Chưa lưu được lên Drive: " + String((e as Error).message).slice(0, 120) }; }
    // giữ chỗ trước khi đọc: lượt tự đọc 5 phút / lần không đọc trùng ảnh đang đọc
    if (!dup) await rest("bi_files?on_conflict=file_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify({ file_id: f.id, name: f.name || "", file_updated: "upload", url: f.url || "", kind: "other", status: "error", error: "⏳ Đang đọc…", data: { tries: 1, busy: 0, _want: want, _sha: sha, ...(it.at ? { _at: it.at } : {}) }, processed_at: new Date().toISOString(), processed_by: actor }) }).catch(() => {});
    else await rest(`bi_files?file_id=eq.${encodeURIComponent(f.id)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ processed_at: new Date().toISOString() }) }).catch(() => {});
    try { const p1 = await readBi(it.mime, it.data, it.ocr, want, t0 + 125000); p1._sha = sha; stamp(p1, it.at); const row = await saveExtraction({ id: f.id, name: f.name, updated: "upload", url: f.url }, p1, actor); return { id: f.id, name: f.name, kind: row.kind, staff_id: row.staff_id, channel: row.channel, hold: !!row.data?._check?.hold }; }
    catch (e) { const m = String((e as Error).message), busy = aiBusy(m); await saveError({ id: f.id, name: f.name, updated: "upload", url: f.url }, m, actor, 1, busy ? 1 : 0, want, sha, it.at || "").catch(() => {}); return { name: f.name, error: busy ? "AI hết lượt miễn phí — ảnh đã lưu, tool tự đọc lại sau ít phút" : m }; }
  };
  const res: any[] = await Promise.all(items.slice(0, 4).map(one));
  const applied = res.some((r) => r.kind === "store_contest") ? await applyContest(actor).catch(() => null) : null;
  const proposals = res.some((r) => r.kind === "staff_card") ? await proposeFromCards(actor).catch(() => 0) : 0;
  const ids = res.filter((r) => r.id && !r.error && !r.hold).map((r) => r.id);
  const mv = ids.length ? await moveDone(await rest(`bi_files?select=${BI_ROW}&file_id=in.(${ids.map(encodeURIComponent).join(",")})`), path).catch(() => ({ moved: 0 })) : { moved: 0 };
  return { files: res, contestRows: applied, proposals, moved: mv.moved };
}
