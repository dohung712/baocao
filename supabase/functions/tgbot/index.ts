// D27 Edge Function "tgbot": Admin nhắn bot Telegram → AI soạn bản xem trước → bấm ✅ Lưu mới làm:
//   • thêm / sửa / tắt / bật việc lặp lại → ghi tab "Việc lặp lại (mẫu mới)" (Apps Script bản 6 sheet_row) → tool đọc lại + giao việc ngay
//   • giao việc 1 lần cho NV / bộ phận · 📢 thông báo cho mọi người (NV bấm Đã nhận, nhắc trước giờ diễn ra) · chữ chạy đầu trang
// Gọi từ Telegram (webhook, kèm X-Telegram-Bot-Api-Secret-Token) hoặc từ tool (Admin: setup / status / off).
// Nối: tool → Cài đặt → Telegram → 💬 Bot nhắc việc → Bật bot → nhắn /noi <mã> cho bot.
import { json, CORS, rest, rpc, member, gemini, vnParts, addDays, tgFetch, URL_BASE } from "../_shared/common.ts";
import { aiKey } from "../_shared/advisor.ts";
import { drive, driveVersion } from "../_shared/drive.ts";
import { rtSync } from "../_shared/rtask.ts";
import { NEW_TAB, parseRow2 } from "../_shared/rtask2.ts";
import { pushMany } from "../_shared/webpush.ts";
import { askMsg, isAsk, matchedIds } from "../_shared/greview-tg.ts";   // D156
import { cfgText, dmS, parseStar, planText, setText, starCfg, starOn } from "../_shared/star-lib.js";   // D159
import { QL_TAG, qlAddFromText, qlDone, dlTxt, leftTxt, doneKb } from "../_shared/qlpost.ts";   // D44c #quantrong

const APP_URL = "https://dohung712.github.io/baocao/v2/";
const s = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
const nv = (v: unknown) => s(v).replace(/Đ/g, "D").replace(/đ/g, "d").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const priv = async (k: string) => (await rest("private_settings?select=value&key=eq." + k))[0]?.value as string | undefined;
const setPriv = (k: string, v: string) => rest("private_settings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ key: k, value: v, updated_at: new Date().toISOString() }) });
const setting = async (k: string) => (await rest("settings?select=value&key=eq." + k))[0]?.value;

async function tg(method: string, body: unknown) {
  const token = await priv("TELEGRAM_BOT_TOKEN");
  if (!token) throw new Error("Chưa có token bot Telegram.");
  const r = await tgFetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error("Telegram: " + (j.description || r.status));
  return j.result;
}
const say = (chat: string | number, text: string, extra: Record<string, unknown> = {}) => tg("sendMessage", { chat_id: chat, text: text.slice(0, 4000), disable_web_page_preview: true, ...extra });
const admins = async () => { try { return (JSON.parse((await priv("TGBOT_ADMINS")) || "[]") as unknown[]).map(String); } catch { return []; } };

// ---------- Trang tính ----------
const COLS = ["STT", "Tên việc", "Báo cáo gì", "Siêu thị", "Ai nhận", "Mã NV", "Lặp lại", "Thứ / ngày", "Ca áp dụng", "Giờ hạn", "Không có ca thì hạn", "Mở nộp", "Giờ mở nộp",
  "Quá hạn", "Trừ sao khi trễ", "Cách xác nhận", "Chi tiết xác nhận", "Giờ diễn ra", "Nhóm việc", "Báo Telegram", "Ngày không giao", "Đang dùng"];
const CHOICES = `Siêu thị: Tất cả / TGDĐ / Topzone / PG / TGDĐ + Topzone / TGDĐ + PG / Topzone + PG
Ai nhận: Cả ca: 1 người làm là xong / Cả ca: ai cũng làm / Mọi NV: có ca hay không / Chia lượt trong ca / Theo lịch đăng ký vệ sinh / Người cụ thể (ghi Mã NV, cách nhau dấu phẩy)
Lặp lại: Hằng ngày / Theo thứ / Ngày trong tháng / 1 lần · Thứ / ngày: "T2, T5" · "29" hoặc "Cuối tháng" · "dd/mm/yyyy" (1 lần) · Hằng ngày để trống
Ca áp dụng: "Ca 3, Ca 6" (mỗi ca 1 giờ hạn theo thứ tự) hoặc để trống
Giờ hạn: "14:00, 21:15" · "Mỗi 2 giờ 08:30-18:30" · "Hết ca -30p" (+ Không có ca thì hạn "17:00")
Mở nộp: Ngay khi giao / Trước hạn 30 phút / Trước hạn 60 phút / Trước hạn 2 giờ / Từ giờ cố định (+ Giờ mở nộp "08:00") / Từ 1 ngày trước / Từ 3 ngày trước
Quá hạn: Vẫn nộp, ghi trễ / Khoá sau 2 giờ / Khoá cuối ngày / Khoá ngay khi hết hạn · Trừ sao khi trễ: số
Cách xác nhận: Ảnh / Ảnh chụp màn hình / Link / Tick từng mục / Ảnh + tick / Ảnh chụp màn hình + tick / Bấm hoàn tất / Đã nhận thông tin
Chi tiết xác nhận: "2 ảnh" · "2 link" · các mục tick cách nhau dấu ;
Giờ diễn ra: "20:00" · "20:00 cuối tháng" · "20:00 ngày 30" · Báo Telegram: Không / Ngày / Tuần / Ngày + Tuần
Ngày không giao: "01/01, 30/04" · Đang dùng: TRUE / FALSE`;
async function readSheet() {
  const sheet = await setting("RT_SHEET_ID"), tab = String((await setting("RT_SHEET_TAB")) || NEW_TAB);
  if (!sheet) throw new Error("Chưa có link trang tính việc lặp lại.");
  const r = await drive({ action: "sheet_read", sheet: String(sheet), tab });
  const values = (r.values || []) as string[][];
  const hi = values.findIndex((x) => x.some((c) => nv(c) === "ai nhan"));
  if (hi < 0) throw new Error("Không thấy tab việc lặp lại mẫu mới.");
  const col: Record<string, number> = {};
  values[hi].forEach((h, i) => { const k = nv(h).replace(/\s*\(.*\)\s*$/, "").trim(); if (k && !(k in col)) col[k] = i; });
  const rows = values.slice(hi + 1).map((c, i) => ({ row: hi + 2 + i, c })).filter((x) => s(x.c[col["ten viec"]]));
  return { sheet: String(sheet), tab: r.tab || tab, values, col, rows, hi };
}
const rowLine = (x: { row: number; c: string[] }, col: Record<string, number>) => {
  const g = (k: string) => s(x.c[col[k]]);
  return `Dòng ${x.row}: ${g("ten viec")} | ${g("sieu thi")} | ${g("ai nhan")} | ${g("lap lai")} ${g("thu / ngay")} | ${g("ca ap dung")} ${g("gio han")} | ${g("cach xac nhan")} ${g("chi tiet xac nhan")} | ${g("nhom viec")}${/^false$/i.test(g("dang dung")) ? " | ĐANG TẮT" : ""}`;
};

// ---------- AI hiểu tin nhắn ----------
const S_ = (d: string) => ({ type: "STRING", description: d });
const SCHEMA = {
  type: "OBJECT", required: ["action", "summary"], propertyOrdering: ["action", "summary", "row", "fields", "job", "ticker", "question", "memo", "forget_no", "lesson"],
  properties: {
    action: { type: "STRING", enum: ["rt_add", "rt_edit", "rt_off", "rt_on", "job_once", "notice", "ticker", "list", "help", "remember", "forget", "memory", "unclear"] },
    memo: S_("remember: luật cần nhớ, viết gọn thành 1 câu quy tắc"), forget_no: { type: "INTEGER", description: "forget: số thứ tự luật cần quên" },
    lesson: S_("khi tin nhắn là SỬA LỖI bản nháp / việc bot vừa làm sai: rút ra 1 câu quy tắc để lần sau không sai nữa (để trống nếu không phải sửa lỗi)"),
    summary: S_("1 câu tiếng Việt: sẽ làm gì"), question: S_("khi unclear hoặc thiếu thông tin bắt buộc: hỏi lại ngắn gọn"),
    row: { type: "INTEGER", description: "số dòng trang tính (rt_edit / rt_off / rt_on)" },
    fields: { type: "ARRAY", description: "rt_add / rt_edit: các cột cần ghi", items: { type: "OBJECT", required: ["col", "value"], properties: { col: S_("tên cột đúng như danh sách"), value: S_("giá trị đúng ô chọn") } } },
    job: { type: "OBJECT", description: "job_once / notice", propertyOrdering: ["staff_ids", "all", "depts", "due_date", "due_hm", "proof", "photo_min", "checklist", "title", "detail", "event_date", "event_hm", "ticker"], properties: {
      title: S_("tên việc ngắn, tối đa 8 chữ"), detail: S_("nội dung / cần nộp gì"), staff_ids: { type: "ARRAY", items: { type: "STRING" } }, all: { type: "BOOLEAN", description: "giao cho mọi NV" },
      depts: { type: "ARRAY", items: { type: "STRING" }, description: "bộ phận: TGDĐ / Topzone / PG" }, due_date: S_("YYYY-MM-DD"), due_hm: S_("HH:MM"),
      proof: { type: "STRING", enum: ["photo", "check", "none"] }, photo_min: { type: "INTEGER" }, checklist: { type: "ARRAY", items: { type: "STRING" } },
      ack: { type: "BOOLEAN", description: "job_once: NV phải bấm 👍 Đã nhận việc (mặc định true; false khi anh nói không cần xác nhận)" }, event_date: S_("YYYY-MM-DD giờ diễn ra (họp, học)"), event_hm: S_("HH:MM"), ticker: { type: "BOOLEAN", description: "notice: đăng thêm chữ chạy đầu trang" } } },
    ticker: { type: "OBJECT", properties: { text: S_("nội dung"), link: S_("link nếu có"), to_date: S_("YYYY-MM-DD hiện tới ngày"), to_hm: S_("HH:MM"), depts: { type: "ARRAY", items: { type: "STRING" } } } },
  },
};
async function plan(text: string, ctx: { sheet: Awaited<ReturnType<typeof readSheet>> | null; staff: any[]; groups: string[]; draft: any; rules: string[]; examples: string[]; habits: string[]; last: string }) {
  const vn = vnParts(), dow = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"][vn.dow];
  const sys = `Bạn là trợ lý nhắc việc của giám đốc siêu thị (TGDĐ, Topzone, PG). Hiểu tin nhắn tiếng Việt (có thể viết tắt, không dấu) và trả JSON đúng khuôn.
Hôm nay ${dow} ${vn.date}, ${vn.hm} (giờ Việt Nam). "mai" = ${addDays(vn.date, 1)}.
Loại việc:
- rt_add: thêm việc LẶP LẠI (hằng ngày / tuần / tháng) vào trang tính · rt_edit: sửa cột của 1 dòng có sẵn · rt_off / rt_on: tắt / bật 1 dòng (không xoá)
- job_once: giao việc 1 LẦN (có hạn cụ thể) cho NV / bộ phận / mọi người, cần nộp ảnh / tick / bấm xong
- notice: THÔNG BÁO cho mọi người hoặc bộ phận (họp, học, triển khai, quy định): NV chỉ bấm Đã nhận; có giờ diễn ra thì điền event_*
- ticker: chữ chạy đầu trang tool tới 1 thời điểm · list: xem danh sách việc lặp lại · help: hỏi cách dùng · unclear: không rõ → question
- remember: Admin dạy luật ("nhớ:", "lần sau", "từ giờ", "luôn luôn") → memo · forget: "quên luật số N" → forget_no · memory: xem các luật đã nhớ
TRƯỚC KHI rt_add: nếu đã có việc cùng tên / gần giống trong "Việc lặp lại đang có" → dùng rt_edit dòng đó (không thêm trùng).
Cột "Ai nhận": CHỈ ghi đúng 1 lựa chọn (vd "Người cụ thể"), KHÔNG ghi mã / tên vào đây. Giao đích danh → "Ai nhận" = "Người cụ thể" và cột "Mã NV" = các MÃ trong danh sách NV (khớp tên, cách nhau dấu phẩy, kể cả mã ngắn như "3"), không ghi tên. "Báo cáo gì": câu rõ ràng NV phải nộp gì (không chỉ 1 chữ "Ảnh").
Tin nhắn chê "sai", "không phải", "ý anh là…" sau việc bot vừa làm → sửa lại (thường rt_edit đúng dòng vừa ghi) + điền lesson.
Quy tắc rt_add / rt_edit: chỉ dùng tên cột trong danh sách, giá trị đúng ô chọn. rt_add tối thiểu: Tên việc, Báo cáo gì, Siêu thị, Ai nhận, Lặp lại (+ Thứ / ngày), Giờ hạn, Cách xác nhận, Nhóm việc.
Thiếu thông tin quan trọng (giờ hạn, ai làm) thì vẫn trả action đúng loại kèm question để hỏi thêm.
Có "Bản nháp trước" mà tin mới là bổ sung / sửa nháp → trả lại TOÀN BỘ nháp đã cập nhật (cùng action).
job_once / notice: staff_ids lấy đúng mã trong danh sách NV (khớp tên gần đúng); "mọi người" → all = true; "Topzone" → depts. Không ghi giờ hạn → notice hạn 22:00 hôm nay, job_once hỏi lại.
Danh sách cột: ${COLS.join(" | ")}
Ô chọn:
${CHOICES}
Nhóm việc: ${ctx.groups.join(" / ")}`;
  const user = [ctx.sheet ? `Việc lặp lại đang có:\n${ctx.sheet.rows.map((x) => rowLine(x, ctx.sheet!.col)).join("\n")}` : "",
    `Nhân viên (mã | tên | bộ phận):\n${ctx.staff.map((x) => `${x.id} | ${x.name} | ${x.dept}`).join("\n")}`,
    ctx.rules.length ? `LUẬT ANH ĐÃ DẠY (luôn làm theo, ưu tiên hơn mọi mặc định):\n${ctx.rules.map((r, i) => `${i + 1}. ${r}`).join("\n")}` : "",
    ctx.examples.length ? `Ví dụ anh đã duyệt (học cách anh muốn, cách đặt tên, số ảnh, giờ, ai làm):\n${ctx.examples.join("\n")}` : "",
    ctx.habits.length ? `Thói quen giao việc gần đây của anh trong app (tên việc | cho ai | giờ hạn | nộp gì):\n${ctx.habits.join("\n")}` : "",
    ctx.last ? `Việc bot vừa làm gần nhất: ${ctx.last}` : "",
    ctx.draft ? `Bản nháp trước (chưa lưu): ${JSON.stringify(ctx.draft)}` : "", `TIN NHẮN: ${text}`].filter(Boolean).join("\n\n");
  // AI đôi khi "lạc" (chữ dài vô nghĩa, bỏ trống người nhận / hạn) → thử lại 1 lần, nhiệt độ khác
  const bad = (p: any) => !p || !p.action || [p.summary, p.job?.title, p.job?.detail, ...(p.fields || []).map((f: any) => f?.value)].some((x) => String(x || "").length > 400)
    || String(p.job?.title || "").length > 120 || (p.action === "job_once" && !(p.job?.staff_ids?.length || p.job?.all || p.job?.depts?.length) && !p.question);
  let p: any = null;
  for (const temp of [0.1, 0.5]) {
    try { p = JSON.parse(await gemini(await aiKey(), { systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { temperature: temp, maxOutputTokens: 3000, responseMimeType: "application/json", responseSchema: SCHEMA } })); } catch { p = null; }
    if (!bad(p)) break;
  }
  if (!p) return { action: "unclear", summary: "", question: "Mình chưa hiểu, anh nói rõ hơn giúp mình nhé." };
  if (p.job?.title) p.job.title = s(p.job.title).slice(0, 120);
  return p;
}

// ---------- Bản xem trước ----------
const storeOf = (dept: string) => { const x = nv(dept).toUpperCase().replace(/\s/g, ""); return x.includes("TGD") ? "TGDD" : x.includes("TOPZONE") || x.includes("AAR") ? "TOPZONE" : x.startsWith("PG") ? "PG" : x; };
const fmtD = (d: string) => d.split("-").reverse().slice(0, 2).join("/");
function pickStaff(job: any, staff: any[]) {
  const want = new Set((job.depts || []).map((d: string) => storeOf(d)));
  if (job.all || (!job.staff_ids?.length && want.size)) return staff.filter((x) => !want.size || want.has(storeOf(x.dept)));
  const ids = new Set((job.staff_ids || []).map(String));
  return staff.filter((x) => ids.has(String(x.id)));
}
const tkey = (x: string) => nv(x).replace(/[^a-z0-9]+/g, " ").trim();
// Mã NV: nhận mã hoặc tên (khớp gần đúng) → mã; trả về [mã đã khớp, chữ không khớp]
function resolveIds(v: string, staff: any[]): [string[], string[]] {
  const ids: string[] = [], bad: string[] = [];
  for (const tok of String(v).split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean)) {
    const byId = staff.find((x) => String(x.id) === tok);
    if (byId) { ids.push(String(byId.id)); continue; }
    const k = tkey(tok), hit = staff.filter((x) => tkey(x.name).includes(k) || k.includes(tkey(x.name).split(" ").slice(-2).join(" ")));
    if (k && hit.length === 1) ids.push(String(hit[0].id)); else bad.push(tok);
  }
  return [[...new Set(ids)], bad];
}
async function preview(p: any, sh: Awaited<ReturnType<typeof readSheet>> | null, staff: any[], groups: string[] = []) {
  let A = p.action, note = "";
  // rt_add trùng tên việc đã có → sửa dòng đó (không thêm trùng)
  if (A === "rt_add" && sh) {
    const nt = tkey(s((p.fields || []).find((f: any) => nv(f.col) === "ten viec")?.value));
    const dup = nt && sh.rows.find((x) => tkey(s(x.c[sh.col["ten viec"]])) === nt);
    if (dup) { A = "rt_edit"; p.row = dup.row; note = `ℹ️ Đã có việc này ở dòng ${dup.row} → mình sửa dòng đó, không thêm trùng.\n`; }
  }
  if (["rt_add", "rt_edit", "rt_off", "rt_on"].includes(A)) {
    if (!sh) throw new Error("Không đọc được trang tính.");
    const cur = A === "rt_add" ? null : sh.rows.find((x) => x.row === Number(p.row));
    if (A !== "rt_add" && !cur) return { ok: false, text: `Không thấy dòng ${p.row ?? "?"} trong trang tính. Nhắn "danh sách" để xem số dòng.` };
    const width = Math.max(...Object.values(sh.col)) + 1;
    const cells = cur ? [...cur.c] : Array(width).fill("");
    while (cells.length < width) cells.push("");
    const set: [number, unknown][] = [], diff: string[] = [];
    const put = (k: string, v: unknown, label: string) => { const i = sh.col[k]; if (i === undefined) return; if (s(cells[i]) !== s(v)) { diff.push(`${label}: ${s(cells[i]) || "∅"} → ${s(v) || "∅"}`); } cells[i] = typeof v === "boolean" ? String(v).toUpperCase() : String(v); set.push([i + 1, v]); };
    if (A === "rt_add") {
      const stt = Math.max(0, ...sh.rows.map((x) => Number(s(x.c[sh.col["stt"]])) || 0)) + 1;
      const def: Record<string, unknown> = { stt: String(stt), "lap lai": "Hằng ngày", "mo nop": "Ngay khi giao", "qua han": "Vẫn nộp, ghi trễ", "tru sao khi tre": "0", "bao telegram": "Ngày", "dang dung": true };
      for (const [k, v] of Object.entries(def)) put(k, v, k);
    }
    if (A === "rt_off" || A === "rt_on") put("dang dung", A === "rt_on", "Đang dùng");
    // AI hay ghi mã NV vào "Ai nhận" ("Người cụ thể (204201, 3)") → tách sang cột "Mã NV"
    const F: any[] = (p.fields || []).map((f: any) => ({ col: s(f.col), value: s(f.value) }));
    const fk = (k: string) => F.find((f) => nv(f.col).replace(/\s*\(.*\)\s*$/, "").trim() === k);
    const wf = fk("ai nhan"), mf = fk("ma nv");
    if (wf && /cu the|dich danh/.test(nv(wf.value))) {
      const m = wf.value.match(/\(([^)]*)\)|[:：]\s*(.+)$/), inner = s(m?.[1] ?? m?.[2] ?? "");
      wf.value = "Người cụ thể";
      if (inner && !/ghi ma nv/.test(nv(inner)) && !s(mf?.value)) { if (mf) mf.value = inner; else F.push({ col: "Mã NV", value: inner }); }
    } else if (!wf && s(mf?.value) && A === "rt_add") F.push({ col: "Ai nhận", value: "Người cụ thể" });
    for (const f of F) {
      const k = nv(f.col).replace(/\s*\(.*\)\s*$/, "").trim();
      if (k === "tool hieu" || k === "stt" || !(k in sh.col)) continue;
      if (k === "ma nv" && s(f.value)) {
        const [ids, bad] = resolveIds(f.value, staff);
        if (bad.length) return { ok: false, text: `Không tìm thấy nhân viên: ${bad.join(", ")}. Anh ghi rõ tên hoặc mã NV giúp mình.`, draft: true };
        put(k, ids.join(", "), "Mã NV"); continue;
      }
      if (k === "nhom viec" && s(f.value) && groups.length) {
        const g = groups.find((x) => nv(x) === nv(f.value)) || groups.find((x) => nv(x).includes(nv(f.value)) || nv(f.value).includes(nv(x)));
        if (!g) return { ok: false, text: `Nhóm việc "${s(f.value)}" chưa có trong tab Hạng mục (${groups.join(" / ")}). Anh chọn 1 nhóm giúp mình.`, draft: true };
        put(k, g, "Nhóm việc"); continue;
      }
      put(k, k === "dang dung" ? /^(true|co|bat|x|1)$/i.test(nv(f.value)) : s(f.value), COLS.find((c) => nv(c) === k) || f.col);
    }
    if (!set.length) return { ok: false, text: "Không có gì thay đổi." };
    const rowNo = cur ? cur.row : sh.rows.reduce((a, x) => Math.max(a, x.row), sh.hi + 1) + 1;
    const pr = parseRow2(cells.map((x) => String(x ?? "")), rowNo, sh.col);
    const title = s(cells[sh.col["ten viec"]]);
    const head = { rt_add: "➕ THÊM VIỆC LẶP LẠI", rt_edit: `✏️ SỬA DÒNG ${rowNo}`, rt_off: `⏸️ TẮT DÒNG ${rowNo}`, rt_on: `▶️ BẬT LẠI DÒNG ${rowNo}` }[A as "rt_add"];
    const body = note + `${head}: ${title}\n` + (A === "rt_add" ? COLS.slice(1).map((c) => { const v = s(cells[sh.col[nv(c)]]); return v ? `• ${c}: ${v}` : ""; }).filter(Boolean).join("\n") : diff.map((d) => "• " + d).join("\n"));
    if (pr.errs.length && pr.active) return { ok: false, text: `${body}\n\n⚠️ Chưa lưu được: ${pr.errs.join("; ")}\nAnh nhắn bổ sung (vd "giờ hạn 17:00, 2 ảnh") — mình sửa tiếp bản nháp này.`, draft: true };
    return { ok: true, text: `${body}\n\n🤖 Tool sẽ hiểu: ${pr.active ? pr.rule.text : "đang tắt, không giao"}`, exec: { kind: "row", row: cur ? cur.row : 0, cells: set, title } };
  }
  if (A === "job_once" || A === "notice") {
    const j = p.job || {}, who = pickStaff(j, staff), info = A === "notice";
    const vn = vnParts(), due_date = /^\d{4}-\d{2}-\d{2}$/.test(j.due_date || "") ? j.due_date : info ? vn.date : "", due_hm = /^\d{2}:\d{2}$/.test(j.due_hm || "") ? j.due_hm : info ? "22:00" : "";
    const miss = [!s(j.title) && "tên việc", !who.length && "giao cho ai", !due_date && "ngày hạn", !due_hm && "giờ hạn"].filter(Boolean);
    if (miss.length) return { ok: false, text: `${info ? "📢 THÔNG BÁO" : "📌 VIỆC 1 LẦN"}: ${s(j.title) || "?"}\nCòn thiếu: ${miss.join(", ")}. Anh nhắn bổ sung giúp mình.`, draft: true };
    if (Date.parse(`${due_date}T${due_hm}:00+07:00`) < Date.now()) return { ok: false, text: `Giờ hạn ${due_hm} ${fmtD(due_date)} đã qua. Anh cho giờ khác nhé.`, draft: true };
    const proof = info ? "none" : (["photo", "check", "none"].includes(j.proof) ? j.proof : "photo");
    const checklist = (j.checklist || []).map(s).filter(Boolean);
    const pmin = proof === "none" ? 0 : Math.max(proof === "check" ? 0 : 1, Math.min(10, Number(j.photo_min) || (proof === "check" ? 0 : 1)));
    if (proof === "check" && !checklist.length) return { ok: false, text: "Việc tick cần các mục tick. Anh nhắn các mục giúp mình.", draft: true };
    const ev = info && /^\d{2}:\d{2}$/.test(j.event_hm || "") ? { event_hm: j.event_hm, event_date: /^\d{4}-\d{2}-\d{2}$/.test(j.event_date || "") ? j.event_date : due_date } : {};
    const ack = !info && j.ack !== false;   // D39: việc 1 lần qua bot mặc định bắt buộc NV bấm Đã nhận
    const payload = { title: s(j.title).slice(0, 200), detail: s(j.detail), staff_ids: who.map((x) => x.id), due_date, due_hm, proof, photo_min: pmin, photo_max: Math.max(6, pmin), checklist, info, ack, ...ev };
    const names = who.length > 12 ? `${who.slice(0, 12).map((x) => x.name).join(", ")} … (+${who.length - 12})` : who.map((x) => x.name).join(", ");
    const tk = info && j.ticker ? { text: `📢 ${s(j.title)}${ev.event_hm ? ` · ${ev.event_hm} ${fmtD(ev.event_date)}` : ""}`, to_at: new Date(Date.parse(`${ev.event_date || due_date}T${ev.event_hm || due_hm}:00+07:00`) + 3600e3).toISOString(), audience: tickAud(j.depts, staff) } : null;
    return { ok: true, exec: { kind: "job", payload, ticker: tk },
      text: `${info ? "📢 THÔNG BÁO (NV bấm Đã nhận)" : "📌 GIAO VIỆC 1 LẦN"}: ${payload.title}\n${payload.detail ? `• Nội dung: ${payload.detail}\n` : ""}• Cho ${who.length} NV: ${names}\n• Hạn: ${due_hm} ${fmtD(due_date)}${ev.event_hm ? `\n• Diễn ra: ${ev.event_hm} ${fmtD(ev.event_date)} (nhắc trước 60 / 15 phút)` : ""}\n• Nộp: ${info ? "bấm Đã nhận" : proof === "none" ? "bấm hoàn thành" : proof === "check" ? `tick ${checklist.length} mục${pmin ? ` + ${pmin} ảnh` : ""}` : `${pmin} ảnh`}${ack ? "\n• NV phải bấm 👍 Đã nhận việc" : ""}${tk ? "\n• Kèm chữ chạy đầu trang tới hết giờ diễn ra" : ""}\nNV nhận thông báo đẩy ngay khi lưu · ~20 phút sau mình báo lại ai đã nhận / chưa.` };
  }
  if (A === "ticker") {
    const t = p.ticker || {}, vn = vnParts();
    const to = `${/^\d{4}-\d{2}-\d{2}$/.test(t.to_date || "") ? t.to_date : vn.date}T${/^\d{2}:\d{2}$/.test(t.to_hm || "") ? t.to_hm : "22:00"}:00+07:00`;
    if (!s(t.text)) return { ok: false, text: "Chữ chạy cần nội dung.", draft: true };
    if (Date.parse(to) <= Date.now()) return { ok: false, text: "Thời điểm kết thúc đã qua.", draft: true };
    const link = /^https?:\/\/\S+$/i.test(s(t.link)) ? s(t.link) : "";
    const aud = tickAud(t.depts, staff);
    return { ok: true, exec: { kind: "ticker", payload: { text: s(t.text).slice(0, 500), link, to_at: new Date(Date.parse(to)).toISOString(), audience: aud } },
      text: `📢 CHỮ CHẠY ĐẦU TRANG\n• ${s(t.text)}${link ? `\n• Link: ${link}` : ""}\n• Hiện tới: ${to.slice(11, 16)} ${fmtD(to.slice(0, 10))}\n• Ai thấy: ${aud[0] === "*" ? "mọi người" : aud.join(", ")}` };
  }
  return { ok: false, text: p.question || "Mình chưa hiểu, anh nói rõ hơn giúp mình nhé." };
}
function tickAud(depts: string[] | undefined, staff: any[]) {
  const want = new Set((depts || []).map(storeOf));
  if (!want.size) return ["*"];
  return [...new Set(staff.filter((x) => want.has(storeOf(x.dept))).map((x) => x.dept))];
}

// ---------- Thực hiện ----------
async function execute(e: any, email: string) {
  if (e.kind === "row") {
    if ((await driveVersion()) < 6) throw new Error("Apps Script trên Google Drive cần cập nhật bản 6 (ghi dòng). Anh cập nhật theo hướng dẫn rồi bấm lại.");
    const sheet = await setting("RT_SHEET_ID"), tab = String((await setting("RT_SHEET_TAB")) || NEW_TAB);
    const w = await drive({ action: "sheet_row", sheet: String(sheet), tab, row: e.row || 0, cells: e.cells });
    const r = await rtSync("telegram");
    const mine = (r.errList || []).find((x: any) => x.row === w.row);
    return `${mine ? "⚠️" : "✅"} Đã ghi dòng ${w.row} "${e.title}" vào trang tính.\n🔄 Tool đã đọc lại: ${r.rows} việc lặp lại · giao mới ${r.new} việc${r.removed ? ` · gỡ ${r.removed}` : ""}${r.errors ? ` · ⚠️ ${r.errors} dòng lỗi` : ""}. App cập nhật ngay.`
      + (mine ? `\n\n❌ DÒNG NÀY BỊ LỖI, CHƯA GIAO CHO AI: ${String(mine.text).replace(/^LỖI, chưa giao:\s*/, "")}\nAnh nhắn sửa giúp mình (vd "dòng ${w.row} …").` : "")
      + ((r.errList || []).filter((x: any) => x.row !== w.row).length ? `\nDòng lỗi khác: ${(r.errList || []).filter((x: any) => x.row !== w.row).slice(0, 6).map((x: any) => `${x.row} "${x.title}"`).join(", ")}` : "");
  }
  if (e.kind === "job") {
    const r = await rpc("_bot_job_assign2", { p: e.payload, p_email: email });
    let extra = "";
    if (e.ticker) { try { await rpc("_bot_ticker_save", { p: e.ticker, p_email: email }); extra = " · đã đăng chữ chạy"; } catch (x) { extra = ` · chữ chạy lỗi: ${(x as Error).message}`; } }
    const pushed = r.batch ? await pushNew(String(r.batch)) : "";
    return `✅ ${r.message}${extra}${pushed ? `\n🔔 ${pushed}` : ""}`;
  }
  if (e.kind === "ticker") { await rpc("_bot_ticker_save", { p: e.payload, p_email: email }); return "✅ Đã đăng chữ chạy đầu trang."; }
  throw new Error("Không rõ việc cần làm.");
}
async function pushNew(batch: string) {   // giống push mode job_new (D22)
  const jobs: any[] = await rest(`jobs?select=id,staff_id,title,due_at,info&batch=eq.${batch}&status=eq.todo&pushed_at=is.null&order=due_at&limit=1000`);
  if (!jobs.length) return "";
  const by = new Map<string, any[]>(); for (const j of jobs) by.set(j.staff_id, [...(by.get(j.staff_id) || []), j]);
  const when = (iso: string) => { const d = new Date(Date.parse(iso) + 7 * 3600e3).toISOString(); return `${d.slice(11, 16)} ${d.slice(8, 10)}/${d.slice(5, 7)}`; };
  const r = await pushMany([...by.entries()].map(([staff_id, l]) => ({ staff_id, data: { title: (l[0].info ? "📢 Thông báo: " : "📌 Việc mới: ") + l[0].title, body: `Hạn ${when(l[0].due_at)} · bấm để xem`, url: APP_URL + "#today", tag: "jobs-new-" + batch.slice(0, 8), kind: "new", now: l.some((j) => Date.parse(j.due_at) <= Date.now() + 3 * 3600e3), jobs: l.map((j) => j.id) } })));
  for (let i = 0; i < jobs.length; i += 150) await rest(`jobs?id=in.(${jobs.slice(i, i + 150).map((j) => j.id).join(",")})`, { method: "PATCH", body: JSON.stringify({ pushed_at: new Date().toISOString() }) });
  const off = by.size - r.staff - r.held;
  return `Đã báo ngay ${r.staff} NV${r.held ? ` · ${r.held} NV nhận trong tin ca kế tiếp` : ""}${off > 0 ? ` · ${off} NV chưa bật thông báo` : ""}`;
}

const HELP = `🤖 Bot nhắc việc — nhắn bằng lời, mình soạn bản xem trước, anh bấm ✅ Lưu mới ghi:
• Việc lặp lại: "thêm việc kiểm kê phụ kiện T7 hàng tuần 17h, Topzone, cả ca 1 người làm, 2 ảnh"
• Sửa: "dòng 5 đổi giờ hạn 21:00" · Tắt / bật: "tắt việc chạy tủ LED" · "bật lại dòng 12"
• Việc 1 lần: "giao Trâm kiểm kho trước 17h mai, 3 ảnh"
• 📌 Việc quan trọng của QL (có deadline): dán nguyên văn + thêm #quantrong → lưu ngay vào trang 🗂️ Công việc, nhắc mỗi ngày tới khi bấm ✅ Xong
• Thông báo: "thông báo cả siêu thị họp 8h sáng mai, nhớ có mặt đúng giờ"
• Chữ chạy: "chữ chạy: tuần này đẩy mạnh trả góp 0%, hiện tới chủ nhật"
• ⭐ /duyet: duyệt khách đánh giá Google nhân viên báo, bấm nút là xong
• ⭐ /sao: xem nhóm môn · "sao laptop chủ lực" · "sao loa 400 200" · "sao việc trễ 50" · "sao duyệt"
• "danh sách" — xem việc lặp lại và số dòng · /huy — bỏ bản nháp
🧠 Dạy bot: "nhớ: việc hình ảnh luôn 2 ảnh", "nhớ: Trâm phụ trách kho" · "các luật đã nhớ" · "quên luật số 2"
Bot tự học từ những bản anh bấm ✅ Lưu và những lần anh sửa ("sai rồi, ý anh là…").`;

// ---------- Trí nhớ: luật anh dạy · ví dụ anh đã duyệt · thói quen giao việc trong app ----------
async function loadMemory(chat: string) {
  const [ruleRows, ex, last, email] = await Promise.all([
    rest("tg_memory?select=id,text&kind=eq.rule&active=eq.true&order=id&limit=60"),
    rest("tg_memory?select=text&kind=eq.example&active=eq.true&order=id.desc&limit=15"),
    rest(`tg_pending?select=payload,result,done_at&chat_id=eq.${chat}&status=eq.done&order=id.desc&limit=1`),
    priv("TGBOT_EMAIL")]);
  let habits: string[] = [];
  try {
    const jobs: any[] = email ? await rest(`jobs?select=batch,title,staff_id,due_at,proof,photo_min,info&created_by=eq.${encodeURIComponent(String(email))}&order=created_at.desc&limit=300`) : [];
    const staff: any[] = await rest("staff?select=id,name");
    const nm = (id: string) => staff.find((x) => x.id === id)?.name || id;
    const by = new Map<string, any[]>(); for (const j of jobs) if (j.batch) by.set(j.batch, [...(by.get(j.batch) || []), j]);
    habits = [...by.values()].slice(0, 25).map((l) => { const j = l[0], ids = [...new Set(l.map((x) => x.staff_id))];
      return `${j.title} | ${ids.length > 3 ? `${ids.length} NV` : ids.map(nm).join(", ")} | ${new Date(Date.parse(j.due_at) + 7 * 3600e3).toISOString().slice(11, 16)} | ${j.info ? "đã nhận" : j.proof === "none" ? "bấm xong" : j.proof === "check" ? "tick" : `${j.photo_min} ảnh`}`; });
  } catch { /* bỏ qua */ }
  const l = last[0], recent = l && Date.now() - Date.parse(l.done_at) < 60 * 60e3 ? `${String(l.payload?.text || "").split("\n")[0]} → ${String(l.result || "").split("\n")[0]}` : "";
  return { rules: ruleRows.map((r: any) => r.text), ruleRows, examples: ex.reverse().map((e: any) => e.text), habits, last: recent };
}
async function learn(row: any) {   // anh bấm ✅ → nhớ "tin nhắn → việc đã làm"; tin sửa lỗi → nhớ luật rút ra
  const p = row.payload?.plan || {}, msgs: string[] = row.msgs || [];
  const did = String(row.payload?.text || "").split("\n").filter((x: string) => x && !/^🤖|^ℹ️/.test(x)).slice(0, 8).join(" ¦ ");
  if (msgs.length && did) await rest("tg_memory", { method: "POST", body: JSON.stringify({ kind: "example", text: `Anh nhắn: "${msgs.join(" → ")}" ⇒ ${did}`.slice(0, 1500) }) });
  if (s(p.lesson)) await rest("tg_memory", { method: "POST", body: JSON.stringify({ kind: "rule", text: s(p.lesson).slice(0, 500) }) });
}

async function loadCtx() {
  const [sh, staff, groupsTab] = await Promise.all([readSheet().catch(() => null), rest("staff?select=id,name,dept&hidden=eq.false&order=name"),
    (async () => { const sheet = await setting("RT_SHEET_ID"); return sheet ? drive({ action: "sheet_read", sheet: String(sheet), tab: "Hạng mục" }).catch(() => null) : null; })()]);
  const groups = ((groupsTab?.values || []) as string[][]).slice(1).map((x) => s(x[0])).filter((x) => x && x.length <= 40);
  return { sh, staff: staff as any[], groups };
}
const okKb = (id: number) => ({ reply_markup: { inline_keyboard: [[{ text: "✅ Lưu", callback_data: `ok:${id}` }, { text: "❌ Huỷ", callback_data: `no:${id}` }]] } });

// D159 ⭐ lệnh "sao …": xem / duyệt / đổi nhóm môn / đổi mức. Trả null nếu tin không phải lệnh sao (để AI xử lý như cũ)
async function starSay(text: string): Promise<string | null> {
  if (!/^\/?\S{0,6}\s*sao(?=$|[\s:,])/i.test(text)) return null;
  const its: any[] = await rest("items?select=name,store&active=eq.true&limit=1000"), DEP = ["TGDĐ", "Topzone"];
  const items = its.flatMap((x) => (x.store === "Chung" ? DEP : [x.store]).filter((d: string) => DEP.includes(d)).map((dept: string) => ({ dept, name: x.name })));
  const p: any = parseStar(text, items); if (!p) return null;
  if (p.k === "ask") return p.msg;
  const c = starCfg(await setting("STAR_AUTO")), by = String((await priv("TGBOT_EMAIL")) || "telegram"), today = vnParts().date;
  if (p.k === "cfg") { await rpc("_star_cfg_set", { p: p.set, p_by: by }); return cfgText(p.set); }
  if (p.k === "set") { const out: string[] = []; for (const d of p.depts) out.push(setText(await rpc("_star_set", { p_dept: d, p_item: p.name, p_g: p.g, p_bonus: p.bonus, p_pen: p.pen, p_by: by }), c)); return out.join("\n"); }
  const plans: any[] = await rest("star_plans?select=*&order=d_from.desc,dept&limit=4"), cur = plans.filter((x) => x.d_from === plans[0]?.d_from);
  if (!cur.length) return `Chưa có danh sách nào. Mình gửi đề xuất đầu tiên ngày ${dmS(c.trial_from)}, tính thật từ ${dmS(c.from)}.`;
  if (p.k === "ok") {
    const open = cur.filter((x) => x.status === "open"); if (!open.length) return "Không có danh sách nào đang chờ.";
    for (const x of open) await rpc("_star_apply", { p_id: x.id, p_by: by });
    return `✅ Đã ${starOn(c, open[0].d_from) ? "áp dụng" : "ghi nhận bản xem thử"}: ${open.map((x) => x.dept).join(", ")}, từ ${dmS(open[0].d_from)}.`;
  }
  const lv: any[] = await rest(`star_levels?select=dept,item,g,bonus,pen,d_from&d_from=lte.${today}&order=d_from.desc,id.desc&limit=1000`);
  return cur.map((x) => { const on = x.status === "on"; return planText(on ? { ...x, rows: x.rows.map((r: any) => { const l = lv.find((y) => y.dept === x.dept && y.item === r.name); return l ? { ...r, g: l.g, bonus: l.bonus, pen: l.pen } : r; }) } : x, c, !starOn(c, x.d_from)).replace(/^⭐ Đề xuất/, on ? "⭐ Đang chạy:" : "⭐ Đề xuất").replace(on ? /\nTới [^\n]*tự áp dụng\./ : /$^/, ""); }).join("\n\n──────\n");
}

async function onMessage(m: any) {
  const chat = String(m.chat.id), from = String(m.from?.id || ""), text = s(m.text || m.caption || "");
  if (m.chat.type !== "private" || !text) return;
  const link = text.match(/^\/(?:noi|link|start)\s+(\d{6})$/i);
  if (link) {
    const L = JSON.parse((await priv("TGBOT_LINK")) || "{}");
    if (L.code === link[1] && Date.now() < Number(L.exp || 0)) {
      const a = await admins(); if (!a.includes(from)) a.push(from);
      await setPriv("TGBOT_ADMINS", JSON.stringify(a)); await setPriv("TGBOT_LINK", "{}");
      await say(chat, "✅ Đã nối Telegram của anh với tool. Từ giờ mình chỉ nhận lệnh từ tài khoản này.\n\n" + HELP);
    } else await say(chat, "Mã nối sai hoặc đã hết hạn. Vào tool → Cài đặt → Telegram → Bật bot để lấy mã mới.");
    return;
  }
  if (!(await admins()).includes(from)) return;   // người lạ: im lặng
  if (/^\/(start|help|huongdan)\b/i.test(text)) return void (await say(chat, HELP));
  if (isAsk(text)) {   // D156
    const a = askMsg(await rpc("greview_ask")); return void (await say(chat, a?.text || "✅ Không có khách nào chờ duyệt.", { parse_mode: "HTML", ...(a ? { reply_markup: a.kb } : {}) }));
  }
  { let a: string | null = null; try { a = await starSay(text); } catch (x) { a = "⚠️ " + (x as Error).message; } if (a) return void (await say(chat, a)); }   // D159
  // D44c 📌 #quantrong: việc có deadline của QL → trang 🗂️ Công việc (🔴 Gấp) + nhắc hằng ngày tới khi bấm ✅
  if (QL_TAG.test(text)) {
    try {
      const r = await qlAddFromText(text, String((await priv("TGBOT_EMAIL")) || "telegram"));
      return void (await say(chat, `📌 Đã đưa vào 🗂️ Công việc (🔴 Gấp):\n“${r.title}”\n${r.deadline ? `⏰ Hạn ${dlTxt(r.deadline)} · ${leftTxt(r.deadline)}` : "⏰ Không thấy hạn trong tin — vẫn nhắc hằng ngày (sửa hạn ở trang Công việc)"}\n🔔 Tool nhắc mỗi sáng (và chiều nếu sắp tới hạn) cho tới khi báo xong.`, { reply_markup: doneKb([{ id: r.id, title: r.title }]) }));
    } catch (x) { return void (await say(chat, "⚠️ Chưa lưu được: " + (x as Error).message)); }
  }
  const draftRow = (await rest(`tg_pending?select=id,payload,created_at,msgs&chat_id=eq.${chat}&status=eq.wait&order=id.desc&limit=1`))[0];
  if (/^\/huy\b|^huỷ$|^hủy$/i.test(text)) { if (draftRow) await rest(`tg_pending?id=eq.${draftRow.id}`, { method: "PATCH", body: JSON.stringify({ status: "cancel" }) }); return void (await say(chat, "Đã bỏ bản nháp.")); }
  await tg("sendChatAction", { chat_id: chat, action: "typing" }).catch(() => {});
  const { sh, staff, groups } = await loadCtx();
  const fresh = draftRow && Date.now() - Date.parse(draftRow.created_at) < 20 * 60e3 ? draftRow.payload?.plan : null;
  const mem = await loadMemory(chat);
  const p = await plan(text, { sheet: sh, staff, groups, draft: fresh, ...mem });
  if (p.action === "help") return void (await say(chat, HELP));
  if (p.action === "remember" && s(p.memo)) {
    await rest("tg_memory", { method: "POST", body: JSON.stringify({ kind: "rule", text: s(p.memo).slice(0, 500) }) });
    return void (await say(chat, `🧠 Đã nhớ: ${s(p.memo)}\nNhắn "các luật đã nhớ" để xem, "quên luật số N" để bỏ.`));
  }
  if (p.action === "memory" || (p.action === "forget" && !p.forget_no)) {
    return void (await say(chat, mem.rules.length ? `🧠 Luật đã nhớ:\n${mem.rules.map((r, i) => `${i + 1}. ${r}`).join("\n")}\n\nNhắn "quên luật số N" để bỏ.` : "Chưa có luật nào. Dạy mình bằng: nhớ: <luật>"));
  }
  if (p.action === "forget") {
    const r = mem.ruleRows[Number(p.forget_no) - 1];
    if (!r) return void (await say(chat, `Không có luật số ${p.forget_no}.`));
    await rest(`tg_memory?id=eq.${r.id}`, { method: "PATCH", body: JSON.stringify({ active: false }) });
    return void (await say(chat, `🗑️ Đã quên: ${r.text}`));
  }
  if (p.action === "list") {
    if (!sh) return void (await say(chat, "Không đọc được trang tính."));
    return void (await say(chat, `📋 Việc lặp lại (${sh.rows.length}):\n` + sh.rows.map((x) => `${x.row}. ${s(x.c[sh.col["ten viec"]])} — ${s(x.c[sh.col["lap lai"]])} ${s(x.c[sh.col["thu / ngay"]])} ${s(x.c[sh.col["gio han"]])}${/^false$/i.test(s(x.c[sh.col["dang dung"]])) ? " (đang tắt)" : ""}`).join("\n")));
  }
  if (p.action === "unclear") return void (await say(chat, p.question || "Mình chưa hiểu, anh nói rõ hơn giúp mình nhé. Nhắn /help để xem ví dụ."));
  const pv = await preview(p, sh, staff, groups);
  if (draftRow) await rest(`tg_pending?id=eq.${draftRow.id}&status=eq.wait`, { method: "PATCH", body: JSON.stringify({ status: "cancel" }) });
  const msgs = [...(fresh && draftRow?.msgs ? draftRow.msgs : []), text].slice(-6);
  const row = (await rest("tg_pending", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ chat_id: chat, msgs, payload: { plan: p, exec: pv.exec || null, text: pv.text.slice(0, 1500) } }) }))[0];
  if (!pv.ok) return void (await say(chat, pv.text));
  await say(chat, pv.text + (p.question ? `\n\n❓ ${p.question}` : ""), okKb(row.id));
}

async function onCallback(q: any) {
  const from = String(q.from?.id || ""), chat = String(q.message?.chat?.id || ""), msgId = q.message?.message_id;
  const [act, id] = String(q.data || "").split(":");
  if (!(await admins()).includes(from) || !/^\d+$/.test(id || "")) return void (await tg("answerCallbackQuery", { callback_query_id: q.id, text: "Không có quyền." }).catch(() => {}));
  if (act === "qd") {   // D44c ✅ báo xong việc quan trọng
    const r = await qlDone(Number(id), String((await priv("TGBOT_EMAIL")) || "telegram")).catch(() => null);
    await tg("answerCallbackQuery", { callback_query_id: q.id, text: r ? "✅ Đã báo xong — thôi nhắc việc này" : "Không tìm thấy việc" }).catch(() => {});
    if (r) await say(chat, `✅ Đã xong: “${r.title}” — tool thôi nhắc việc này.`).catch(() => {});
    return;
  }
  if (act === "sao") {   // D159 ⭐ áp dụng danh sách nhóm môn ngay
    const r = await rpc("_star_apply", { p_id: Number(id), p_by: String((await priv("TGBOT_EMAIL")) || "telegram") }).catch((e) => ({ error: (e as Error).message }));
    await tg("answerCallbackQuery", { callback_query_id: q.id, text: r.error ? String(r.error).slice(0, 190) : r.already ? "Danh sách này đã áp dụng rồi" : "Đã áp dụng" }).catch(() => {});
    if (!r.error) { await tg("editMessageReplyMarkup", { chat_id: chat, message_id: msgId, reply_markup: { inline_keyboard: [] } }).catch(() => {}); if (!r.already) await say(chat, `✅ Đã áp dụng nhóm môn ${r.dept} từ ${dmS(r.d_from)}. Đổi môn nào thì nhắn, ví dụ: sao laptop chủ lực`).catch(() => {}); }
    return;
  }
  if (/^gr[moxua]$/.test(act)) {   // D156 ⭐ duyệt khách đánh giá Google; xong thì vẽ lại chính tin đó
    const ans = (text: string) => tg("answerCallbackQuery", { callback_query_id: q.id, text: text.slice(0, 190) }).catch(() => {});
    try {
      const ids = act === "gra" ? matchedIds(q.message?.reply_markup) : [Number(id)], st = act === "grx" ? "no" : act === "gru" ? "new" : "ok";
      const r: any[] = await rpc("greview_check_tg", { p_ids: ids, p_st: st, p_email: String((await priv("TGBOT_EMAIL")) || "") });
      const one = r[0], h = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const did = !one ? "Khách này đã được xử lý trước đó." : r.length > 1 ? `✅ Vừa duyệt ${r.length} khách khớp tên.` : `${st === "ok" ? "✅ Vừa duyệt" : st === "no" ? "❌ Không duyệt" : "↩️ Đã đưa lại vào chờ duyệt"}: ${h(one.name)} (${h(one.staff)})`;
      await ans(one ? (st === "ok" ? `Đã duyệt ${r.length} khách` : st === "no" ? "Đã ghi không duyệt" : "Đã hoàn tác") : "Đã xử lý trước đó");
      const a = askMsg(await rpc("greview_ask"), { text: did, undo: r.length === 1 && st !== "new" ? Number(one.id) : undefined })!;
      await tg("editMessageText", { chat_id: chat, message_id: msgId, text: a.text, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: a.kb }).catch((e) => /not modified/.test((e as Error).message) ? null : say(chat, a.text, { parse_mode: "HTML", reply_markup: a.kb }));   // tin quá cũ không sửa được thì gửi tin mới
    } catch (e) { await ans((e as Error).message); await say(chat, "⚠️ " + (e as Error).message).catch(() => {}); }
    return;
  }
  if (/^ia[hdkxc]$/.test(act)) {   // D56 💤 tài khoản không hoạt động: ẩn · xoá (hỏi lại) · giữ
    const ans = (text: string) => tg("answerCallbackQuery", { callback_query_id: q.id, text: text.slice(0, 190) }).catch(() => {});
    if (act === "iac") { await ans("Không xoá"); return void (await tg("editMessageText", { chat_id: chat, message_id: msgId, text: "❌ Đã huỷ, không xoá tài khoản." }).catch(() => {})); }
    if (act === "iad") {
      const a = (await rest(`account_seen?select=email&id=eq.${id}`))[0], m = a ? (await rest(`memberships?select=staff_id&email=eq.${encodeURIComponent(a.email)}`))[0] : null;
      if (!m) return void (await ans("Tài khoản đã xử lý rồi"));
      const nm = m.staff_id ? (await rest(`staff?select=name&id=eq.${encodeURIComponent(m.staff_id)}`))[0]?.name : a.email.split("@")[0];
      await ans("Xác nhận xoá?");
      return void (await tg("sendMessage", { chat_id: chat, text: `🗑️ Xoá tài khoản đăng nhập của ${nm}?\nKhông hoàn lại được. Báo cáo và sao cũ vẫn giữ.`, reply_markup: { inline_keyboard: [[{ text: "🗑️ Xoá luôn", callback_data: `iax:${id}` }, { text: "Huỷ", callback_data: `iac:${id}` }]] } }).catch(() => {}));
    }
    try {
      const r: any = await rest("rpc/_account_act", { method: "POST", body: JSON.stringify({ p_id: Number(id), p_act: act === "iah" ? "hide" : act === "iax" ? "delete" : "keep", p_actor: String((await priv("TGBOT_EMAIL")) || "telegram") }) });
      await ans(r.message);
      if (act === "iax") await tg("editMessageText", { chat_id: chat, message_id: msgId, text: "✅ " + r.message }).catch(() => {}); else await say(chat, "✅ " + r.message).catch(() => {});
    } catch (e) { await ans((e as Error).message); await say(chat, "⚠️ " + (e as Error).message).catch(() => {}); }
    return;
  }
  const claimed = await rest(`tg_pending?id=eq.${id}&chat_id=eq.${chat}&status=eq.wait`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ status: act === "ok" ? "done" : "cancel", done_at: new Date().toISOString() }) });
  const old = String(q.message?.text || "");
  if (!claimed.length) { await tg("answerCallbackQuery", { callback_query_id: q.id, text: "Bản này đã xử lý hoặc đã hết hạn." }).catch(() => {}); return; }
  await tg("answerCallbackQuery", { callback_query_id: q.id, text: act === "ok" ? "Đang lưu…" : "Đã huỷ" }).catch(() => {});
  if (act !== "ok") return void (await tg("editMessageText", { chat_id: chat, message_id: msgId, text: old + "\n\n❌ Đã huỷ." }).catch(() => {}));
  if (Date.now() - Date.parse(claimed[0].created_at) > 30 * 60e3) {
    await rest(`tg_pending?id=eq.${id}`, { method: "PATCH", body: JSON.stringify({ status: "error", result: "hết hạn" }) });
    return void (await tg("editMessageText", { chat_id: chat, message_id: msgId, text: old + "\n\n⌛ Bản xem trước quá 30 phút, anh nhắn lại giúp mình." }).catch(() => {}));
  }
  let res: string;
  try {
    res = await execute(claimed[0].payload.exec, String(await priv("TGBOT_EMAIL")));
    await learn(claimed[0]).catch(() => {});
  }
  catch (x) { res = "⚠️ Lỗi, chưa lưu: " + (x as Error).message; await rest(`tg_pending?id=eq.${id}`, { method: "PATCH", body: JSON.stringify({ status: "error" }) }); }
  await rest(`tg_pending?id=eq.${id}`, { method: "PATCH", body: JSON.stringify({ result: res.slice(0, 1000) }) }).catch(() => {});
  await tg("editMessageText", { chat_id: chat, message_id: msgId, text: (old + "\n\n" + res).slice(0, 4000) }).catch(() => say(chat, res));
}

async function remember(u: any) {
  const c = u.message?.chat || u.my_chat_member?.chat || u.channel_post?.chat;
  if (!c) return;
  await rest("tg_chats?on_conflict=id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ id: String(c.id), title: c.title || [c.first_name, c.last_name].filter(Boolean).join(" ") || c.username || String(c.id), type: c.type, last_at: new Date().toISOString() }) }).catch(() => {});
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const tgSecret = req.headers.get("X-Telegram-Bot-Api-Secret-Token");
  if (tgSecret !== null) {   // Telegram gọi
    const sec = await priv("TGBOT_SECRET");
    if (!sec || tgSecret !== sec) return new Response("forbidden", { status: 403 });
    const u = await req.json().catch(() => ({}));
    try {
      await remember(u);
      if (u.callback_query) await onCallback(u.callback_query);
      else if (u.message) await onMessage(u.message);
    } catch (e) { const c = u.message?.chat?.id || u.callback_query?.message?.chat?.id; if (c && u.message?.chat?.type === "private") await say(c, "⚠️ Lỗi: " + (e as Error).message).catch(() => {}); }
    return new Response("ok");
  }
  try {   // Tool gọi (Admin)
    const m = await member(req);
    const me = (await rest(`memberships?select=is_admin&email=eq.${encodeURIComponent(m.email)}`))[0];
    if (m.role !== "owner" || !me?.is_admin) throw new Error("Chỉ Admin dùng được bot nhắc việc.");
    const body = await req.json().catch(() => ({}));
    if (body.mode === "status") {
      const [info, bot] = await Promise.all([tg("getWebhookInfo", {}).catch(() => null), tg("getMe", {}).catch(() => null)]);
      return json({ status: "success", bot: bot?.username || "", on: !!info?.url && info.url.includes("/functions/v1/tgbot"), linked: (await admins()).length, error: info?.last_error_message || "" });
    }
    if (body.mode === "setup") {
      const sec = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
      await setPriv("TGBOT_SECRET", sec); await setPriv("TGBOT_EMAIL", m.email);
      const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
      await setPriv("TGBOT_LINK", JSON.stringify({ code, exp: Date.now() + 10 * 60e3 }));
      await tg("setWebhook", { url: `${URL_BASE}/functions/v1/tgbot`, secret_token: sec, allowed_updates: ["message", "callback_query", "my_chat_member", "channel_post"], drop_pending_updates: true });
      await tg("setMyCommands", { commands: [{ command: "help", description: "Cách nhắn bot" }, { command: "huy", description: "Bỏ bản nháp" }] }).catch(() => {});
      const bot = await tg("getMe", {});
      return json({ status: "success", bot: bot.username, code, linked: (await admins()).length });
    }
    if (body.mode === "memory") {   // luật đã nhớ + 15 lần nhắn gần nhất
      const [rules, hist, nex] = await Promise.all([rest("tg_memory?select=id,text,created_at&kind=eq.rule&active=eq.true&order=id&limit=100"),
        rest("tg_pending?select=id,msgs,status,result,created_at,payload->>text&order=id.desc&limit=15"),
        rest("tg_memory?select=id&kind=eq.example&active=eq.true&limit=1000")]);
      return json({ status: "success", rules, examples: nex.length, history: hist.map((h: any) => ({ id: h.id, msgs: h.msgs, status: h.status, at: h.created_at, preview: String(h.text || "").slice(0, 300), result: String(h.result || "").slice(0, 300) })) });
    }
    if (body.mode === "rule_add") {
      const t = s(body.text).slice(0, 500); if (t.length < 3) throw new Error("Luật quá ngắn.");
      await rest("tg_memory", { method: "POST", body: JSON.stringify({ kind: "rule", text: t }) });
      return json({ status: "success" });
    }
    if (body.mode === "rule_del") {
      await rest(`tg_memory?id=eq.${Number(body.id) || 0}`, { method: "PATCH", body: JSON.stringify({ active: false }) });
      return json({ status: "success" });
    }
    if (body.mode === "dry") {   // chạy thử: AI hiểu + bản xem trước, không gửi Telegram, không lưu
      const t = s(body.text).slice(0, 2000); if (!t) throw new Error("Thiếu tin nhắn.");
      const { sh, staff, groups } = await loadCtx(), mem = await loadMemory("0");
      const p = await plan(t, { sheet: sh, staff, groups, draft: body.draft || null, ...mem });
      const pv = ["rt_add", "rt_edit", "rt_off", "rt_on", "job_once", "notice", "ticker"].includes(p.action) ? await preview(p, sh, staff, groups) : { ok: false, text: p.question || p.summary || p.action };
      return json({ status: "success", plan: p, ok: !!pv.ok, text: pv.text });
    }
    if (body.mode === "resend") {   // dựng lại bản xem trước của bản nháp đang chờ (theo code mới) và gửi lại kèm nút ✅ Lưu
      const d = (await rest("tg_pending?select=id,chat_id,payload,msgs&status=eq.wait&order=id.desc&limit=1"))[0];
      if (!d) throw new Error("Không có bản nháp nào đang chờ.");
      const { sh, staff, groups } = await loadCtx(), p = d.payload?.plan || {};
      const pv = await preview(p, sh, staff, groups);
      if (!pv.ok) return json({ status: "success", ok: false, text: pv.text });
      await rest(`tg_pending?id=eq.${d.id}&status=eq.wait`, { method: "PATCH", body: JSON.stringify({ status: "cancel" }) });
      const row = (await rest("tg_pending", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ chat_id: d.chat_id, msgs: d.msgs || [], payload: { plan: p, exec: pv.exec || null, text: pv.text.slice(0, 1500) } }) }))[0];
      await say(d.chat_id, "🔁 Đã sửa lỗi Mã NV — bản nháp của anh giờ lưu được:\n\n" + pv.text, okKb(row.id));
      return json({ status: "success", ok: true, text: pv.text });
    }
    if (body.mode === "off") {
      await tg("deleteWebhook", {}).catch(() => {});
      await setPriv("TGBOT_ADMINS", "[]"); await setPriv("TGBOT_LINK", "{}");
      return json({ status: "success", message: "Đã tắt bot nhắc việc." });
    }
    throw new Error("Chế độ không hợp lệ.");
  } catch (e) {
    return json({ status: "error", message: (e as Error).message || "Lỗi" });
  }
});
