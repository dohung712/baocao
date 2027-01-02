// D24 Việc lặp lại mẫu mới: tab "Việc lặp lại (mẫu mới)" — mỗi cột 1 ý, phần lớn là ô chọn sẵn (xem tab "Cách điền").
// Cột: STT | Tên việc | Báo cáo gì | Siêu thị | Ai nhận | Mã NV | Lặp lại | Thứ / ngày | Ca áp dụng | Giờ hạn | Không có ca thì hạn |
//      Mở nộp | Giờ mở nộp | Quá hạn | Trừ sao khi trễ | Cách xác nhận | Chi tiết xác nhận | Giờ diễn ra | Nhóm việc | Báo Telegram |
//      Ngày không giao | Đang dùng | Tool hiểu (tool tự ghi)
// Không dùng AI: chữ trong ô chọn cố định → quy tắc. Dòng lỗi không giao việc, ghi lỗi vào cột "Tool hiểu".
// 01/12/2026 (chủ quản: "báo lỗi phải rà lại link mất thời gian — fix nhanh, đưa công việc chạy luôn"): ô thiếu / ghi chưa chuẩn mà có cách hiểu
// mặc định an toàn → TOOL TỰ SỬA (fixes) và VẪN GIAO; cột "Tool hiểu" ghi "⚠️ Tool tự sửa: …". Chỉ báo LỖI khi không đoán được (ai nhận, ngày…).
const s = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
const nv = (v: unknown) => s(v).replace(/Đ/g, "D").replace(/đ/g, "d").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const pad = (n: number) => String(n).padStart(2, "0");
// "14:00" · "14h" · "14h30" · "8:5" → "HH:MM"
function hmOf(x: string): string | null {
  const m = nv(x).match(/^(\d{1,2})\s*(?:[:h]\s*(\d{1,2})?)?$/);
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2] || 0);
  return h < 24 && mi < 60 ? `${pad(h)}:${pad(mi)}` : null;
}
const hmList = (x: string) => s(x).split(/[,;]| va /i).map((t) => t.trim()).filter(Boolean);
const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3));
const fromMin = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

export const NEW_TAB = "Việc lặp lại (mẫu mới)";
export const isNewLayout = (values: string[][]) => values.slice(0, 3).some((r) => r.some((c) => nv(c) === "ai nhan") && r.some((c) => nv(c) === "mo nop"));

const DOW: Record<string, number> = { cn: 0, t2: 1, t3: 2, t4: 3, t5: 4, t6: 5, t7: 6 };
const DOWTXT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const STORE_TXT: Record<string, string> = { TGDD: "TGDĐ", TOPZONE: "Topzone", PG: "PG" };

export function parseRow2(c: string[], rowNo: number, col: Record<string, number>) {
  const g = (k: string) => s(c[col[k]] ?? "");
  const title = g("ten viec"), errs: string[] = [], fixes: string[] = [];
  const report = g("bao cao gi"), storeT = nv(g("sieu thi")), whoT = nv(g("ai nhan")), rep = nv(g("lap lai")), dayT = g("thu / ngay");
  // Siêu thị
  const stores = /tat ca/.test(storeT) ? ["TGDD", "TOPZONE", "PG"]
    : [/tgd/.test(storeT) && "TGDD", /topzone/.test(storeT) && "TOPZONE", /\bpg\b/.test(storeT) && "PG"].filter(Boolean) as string[];
  if (!stores.length) { stores.push("TGDD", "TOPZONE"); fixes.push("chưa chọn Siêu thị → giao TGDĐ + Topzone"); }
  // Lặp lại
  let days: "daily" | number[] = "daily", dom: number[] | undefined, once: string | undefined;
  // "Thứ 2 hàng tuần" / "hàng tuần T2, T5" ghi thẳng ở Lặp lại cũng hiểu là Theo thứ
  if (/theo thu|hang tuan|moi tuan|\bthu\s*[2-7]\b|chu nhat/.test(rep)) {
    const t = (nv(dayT) + " " + (/theo thu/.test(rep) ? "" : rep)).replace(/thu\s*([2-7])/g, "t$1").replace(/chu nhat/g, "cn");
    const ds = [...new Set([...t.matchAll(/\b(t[2-7]|cn)\b/g)].map((m) => DOW[m[1]]))].sort();
    if (ds.length) days = ds; else errs.push("Theo thứ nhưng chưa ghi thứ (vd T2, T5)");
  } else if (/ngay trong thang/.test(rep)) {
    const t = nv(dayT);
    dom = [...new Set([...t.matchAll(/\b(\d{1,2})\b/g)].map((m) => Number(m[1])).filter((n) => n >= 1 && n <= 31).concat(/cuoi thang/.test(t) ? [-1] : []))];
    if (!dom.length) errs.push("Ngày trong tháng nhưng chưa ghi ngày (vd 29 hoặc Cuối tháng)");
  } else if (/1 lan/.test(rep)) {
    const m = dayT.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) once = `${m[3]}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`; else errs.push("1 lần nhưng chưa ghi ngày dd/mm/yyyy");
  } else if (rep && !/hang ngay/.test(rep)) fixes.push(`Lặp lại "${g("lap lai")}" chưa hiểu → giao hằng ngày`);
  // Ca + giờ hạn
  const slots = [...new Set([...nv(g("ca ap dung")).matchAll(/ca\s*([1-6])/g)].map((m) => Number(m[1])))];
  const dueT = nv(g("gio han"));
  let times: { hm?: string; slot?: number; start?: string }[] = [], shift_end: { minus: number; fallback: string } | null = null;
  const se = dueT.match(/het ca\s*(?:-|tru|truoc)?\s*(\d+)\s*(?:p|phut)?/), ev = dueT.match(/moi\s*(\d+)\s*(gio|g|phut|p)\b\s*(\d{1,2}[:h]\d{2})\s*-\s*(\d{1,2}[:h]\d{2})/);
  if (se) { shift_end = { minus: Number(se[1]), fallback: hmOf(g("khong co ca thi han")) || "17:00" }; times = [{}]; }
  else if (/het ca/.test(dueT)) { shift_end = { minus: 0, fallback: hmOf(g("khong co ca thi han")) || "17:00" }; times = [{}]; }
  else if (ev) {
    const step = Number(ev[1]) * (/^g/.test(ev[2]) ? 60 : 1), a = hmOf(ev[3]), b = hmOf(ev[4]);
    if (!a || !b || step < 15) errs.push("Giờ hạn 'Mỗi … giờ' không hiểu (vd Mỗi 2 giờ 08:30-18:30)");
    else for (let m = toMin(a), prev = -1; m <= toMin(b) && times.length < 30; prev = m, m += step) times.push({ hm: fromMin(m), ...(prev >= 0 ? { start: fromMin(prev) } : {}) });
  } else {
    const bad: string[] = [];
    for (const x of hmList(g("gio han"))) { const h = hmOf(x); if (h) times.push({ hm: h }); else bad.push(x); }
    if (bad.length && times.length) fixes.push(`bỏ giờ hạn không hiểu: ${bad.join(", ")}`);
    else if (bad.length) errs.push(`Giờ hạn không hiểu: ${bad.join(", ")}`);
    if (!times.length && !bad.length) { times.push({ hm: "21:00" }); fixes.push("chưa ghi Giờ hạn → hạn 21:00"); }
  }
  // Ai nhận
  let who = "at", kind = "group", need_shift = false, scope = "group", staff_ids: string[] | undefined;
  if (/1 nguoi lam la xong/.test(whoT)) { who = slots.length ? "slots" : "at"; kind = "group"; scope = "group"; }
  else if (/ai cung lam/.test(whoT)) { scope = "shift_each"; kind = "each"; if (slots.length) who = "slots"; else if (shift_end) { who = "all"; need_shift = true; } else who = "at"; }
  else if (/co ca hay khong/.test(whoT)) { who = "all"; kind = "each"; scope = "always"; }
  else if (/chia luot/.test(whoT)) { who = "rotate"; kind = "each"; scope = "rotate"; }
  else if (/ve sinh/.test(whoT)) { who = "cleaning"; kind = "each"; scope = "cleaning"; }
  else if (/nguoi cu the/.test(whoT)) {
    who = "staff"; kind = "each"; scope = "own"; // Mã NV ở cột riêng; lỡ ghi trong ngoặc ở "Ai nhận" (vd "Người cụ thể (204201, 3)") cũng nhận
    const inWho = (g("ai nhan").match(/\(([^)]*\d[^)]*)\)/) || [])[1] || "";
    staff_ids = [...new Set((g("ma nv") || inWho).split(/[,;\s]+/).map((x) => x.trim()).filter((x) => /^[0-9A-Za-z_.-]{1,20}$/.test(x)))];
    need_shift = /co ca/.test(whoT);   // D170 "Người cụ thể, có ca mới làm"
    if (!staff_ids.length) errs.push("Người cụ thể nhưng chưa ghi Mã NV");
  } else errs.push("chưa chọn Ai nhận");
  // "Hết ca" + Ca áp dụng: ai cũng làm → theo hết ca của từng NV · 1 người là xong → hạn cuối từng ca đã chọn
  if (who === "slots" && shift_end) {
    if (kind === "each") { who = "all"; need_shift = true; fixes.push("'Hết ca' kèm Ca áp dụng → bỏ Ca áp dụng, hạn hết ca của từng NV"); }
    else { shift_end = null; times = slots.map((sl) => ({ slot: sl })); fixes.push("'Hết ca' kèm Ca áp dụng → hạn cuối từng ca đã chọn"); }
  }
  if (who === "slots") {
    if (shift_end) times = slots.map((sl) => ({ slot: sl }));
    else if (times.length === slots.length) times = slots.map((sl, i) => ({ slot: sl, hm: times[i].hm }));
    else if (times.length === 1) times = slots.map((sl) => ({ slot: sl, hm: times[0].hm }));
    else errs.push(`${slots.length} ca nhưng ${times.length} giờ hạn (mỗi ca 1 giờ, theo thứ tự)`);

  }
  if ((who === "at" || who === "rotate") && shift_end) errs.push("'Hết ca' chỉ dùng với Ai nhận = ai cũng làm / Mọi NV");
  // Mở nộp
  const openT = nv(g("mo nop"));
  let open: Record<string, number | string> | undefined, early_days = 0;
  const ob = openT.match(/truoc han\s*(\d+)\s*(phut|p|gio|g)/), od = openT.match(/tu\s*(\d+)\s*ngay truoc/);
  if (ob) open = { before: Number(ob[1]) * (/^g/.test(ob[2]) ? 60 : 1) };
  else if (od) { early_days = Math.min(7, Number(od[1])); open = { days: early_days }; }
  else if (/gio co dinh/.test(openT)) { const h = hmOf(g("gio mo nop")); if (h) open = { fixed: h }; else fixes.push("Từ giờ cố định nhưng chưa ghi Giờ mở nộp → nộp ngay khi giao"); }
  else if (openT && !/ngay khi giao/.test(openT)) fixes.push(`Mở nộp "${g("mo nop")}" chưa hiểu → nộp ngay khi giao`);
  // Quá hạn
  const lateT = nv(g("qua han"));
  let late: Record<string, number | boolean> | undefined;
  const la = lateT.match(/khoa sau\s*(\d+)\s*(gio|g|phut|p)/);
  if (la) late = { after: Number(la[1]) * (/^g/.test(la[2]) ? 60 : 1) };
  else if (/khoa cuoi ngay/.test(lateT)) late = { eod: true };
  else if (/khoa ngay/.test(lateT)) late = { after: 0 };
  else if (lateT && !/van nop/.test(lateT)) fixes.push(`Quá hạn "${g("qua han")}" chưa hiểu → trễ vẫn nộp`);
  // D123: "200" hoặc "200 +50" = trễ lần 1 trong tháng −200⭐, mỗi lần trễ sau trong tháng thêm −50⭐ (−250, −300…)
  const penT = nv(g("tru sao khi tre")).replace(",", ".");
  const pen_late = Math.max(0, Math.min(1000, Math.round(Number((penT.match(/^\s*(\d+(?:\.\d+)?)/) || [])[1]) || 0)));
  const pen_step = Math.max(0, Math.min(500, Number((penT.match(/(?:\+|them)\s*(\d+)/) || [])[1]) || 0));
  if (penT && !/^\s*\d/.test(penT)) fixes.push(`Trừ sao khi trễ "${g("tru sao khi tre")}" chưa hiểu → không trừ`);
  // Cách xác nhận
  const pT = nv(g("cach xac nhan")), detT = g("chi tiet xac nhan"), detN = nv(detT);
  const nIn = (re: RegExp, d: number) => Number((detN.match(re) || [])[1] || d);
  let proof = "photo", photo_min = 1, links_min = 0, screenshot = false, info = false, checklist: string[] = [];
  const items = () => detT.split(/[;\n]/).map((x) => x.trim()).filter((x) => x && !/^\d+\s*(anh|ảnh|hinh|hình|link)$/i.test(nv(x)));
  if (/da nhan thong tin/.test(pT)) { proof = "none"; photo_min = 0; info = true; }
  else if (/bam hoan tat/.test(pT)) { proof = "none"; photo_min = 0; }
  else if (/^link/.test(pT)) { proof = "none"; photo_min = 0; links_min = nIn(/(\d+)\s*link/, 1); }
  else if (/tick/.test(pT)) {
    checklist = items(); proof = "check";
    photo_min = /anh/.test(pT) ? nIn(/(\d+)\s*(?:anh|hinh)/, 1) : 0; screenshot = /man hinh/.test(pT);
    if (!checklist.length) { checklist = [`Đã làm xong: ${title}`.slice(0, 120)]; fixes.push("có tick nhưng chưa ghi mục tick → dùng 1 mục \"Đã làm xong\""); }
  } else if (/anh/.test(pT)) { photo_min = nIn(/(\d+)\s*(?:anh|hinh)/, 1); screenshot = /man hinh/.test(pT); }
  else if (pT) fixes.push(`Cách xác nhận "${g("cach xac nhan")}" chưa hiểu → nộp 1 ảnh`); else fixes.push("chưa chọn Cách xác nhận → nộp 1 ảnh");
  // Giờ diễn ra
  const evT = nv(g("gio dien ra"));
  let event: { hm: string; day: string } | undefined;
  if (evT) {
    const h = hmOf((evT.match(/\d{1,2}\s*[:h]\s*\d{0,2}/) || [""])[0].replace(/\s/g, ""));
    const dn = evT.match(/ngay\s*(\d{1,2})/);
    if (!h) fixes.push(`Giờ diễn ra "${g("gio dien ra")}" chưa hiểu → bỏ qua`);
    else event = { hm: h, day: /cuoi thang/.test(evT) ? "last" : dn ? dn[1] : "same" };
  }
  // Ngày không giao
  const skip: string[] = [];
  for (const m of g("ngay khong giao").matchAll(/(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/g)) skip.push(m[3] ? `${m[3]}-${pad(Number(m[2]))}-${pad(Number(m[1]))}` : `${pad(Number(m[2]))}-${pad(Number(m[1]))}`);
  const tgT = nv(g("bao telegram")), tg = !!tgT && !/^khong/.test(tgT);
  const activeT = nv(g("dang dung")), active = !activeT || /^(true|co|x|1|✓)/.test(activeT);
  // D122 cột "Gộp vào": Đầu ca / Cuối ca / Truyền thông / Vệ sinh tuần (nhiều ô: "Đầu ca + Cuối ca") · Riêng (thẻ riêng như cũ) · Bỏ (không giao nữa)
  //   thêm "(khi có)" = Không phát sinh / Có + ảnh · "(tick)" = chỉ tick · "(ảnh)" = cần ảnh
  const gT = nv(g("gop vao"));
  let combo: { k: string; m?: string }[] | undefined;
  if (gT && !/^rieng/.test(gT)) {
    if (/^(bo|khong giao|ngung)\b/.test(gT)) combo = [{ k: "off" }];
    else {
      const vscn = /ve sinh cuoi ngay/.test(gT), g2 = gT.replace(/ve sinh cuoi ngay/g, "");   // D123: thẻ riêng 🧽 Vệ sinh cuối ngày (tick từng mục + ảnh)
      const ks = [/dau ca/.test(g2) && "dau", /cuoi ca/.test(g2) && "cuoi", /truyen thong/.test(g2) && "tt", /ve sinh/.test(g2) && "vs", vscn && "vscn"].filter(Boolean) as string[];
      const m = /khi co|phat sinh/.test(gT) ? "yn" : /\btick\b/.test(gT) ? "tick" : /\banh\b/.test(gT) ? "photo" : undefined;
      if (ks.length) combo = ks.map((k) => ({ k, ...(m ? { m } : {}) }));
      else fixes.push(`Gộp vào "${g("gop vao")}" chưa hiểu → giao thẻ riêng`);
    }
  }
  // D178 "1 ảnh; Kiểm ảnh: <ảnh đúng phải có gì>" → ảnh sai thì không nộp được, mỗi lần đúng số ảnh đã ghi
  const verify = screenshot && proof === "photo" ? (detT.normalize("NFC").match(/ki[ểe]m\s+[ảa]nh\s*:\s*([\s\S]+)/i) || [])[1]?.trim().slice(0, 600) : undefined;
  const photo_max = verify ? photo_min : Math.max(6, photo_min);
  const rule: Record<string, unknown> = {
    stores, days, ...(dom ? { dom } : {}), ...(once ? { once } : {}), ...(skip.length ? { skip } : {}),
    who, kind, need_shift, ...(staff_ids ? { staff_ids } : {}), early_days, times, shift_end,
    ...(open ? { open } : {}), ...(late ? { late } : {}), pen_late, ...(pen_step ? { pen_step } : {}), proof, photo_min, photo_max, links_min, checklist, info, screenshot,
    links_opt: proof === "photo" && !screenshot, ...(event ? { event } : {}), tg, tg_mode: g("bao telegram"), scope,
    ...(combo ? { combo } : {}), ...(verify ? { verify } : {}),
    detail: [report && `📷 Báo cáo: ${report}`, photo_min > 1 && detT && !checklist.length ? `Đủ ${photo_min} ảnh: ${detT}` : ""].filter(Boolean).join("\n"),
    v: 2, text: "",
  };
  rule.text = describe2(rule);
  return { key: nv(title).replace(/[^a-z0-9]+/g, " ").trim().slice(0, 120), row: rowNo, title, type: g("nhom viec") || "Việc lặp lại", rule,
    raw: Object.fromEntries(Object.keys(col).map((k) => [k, g(k)])), errs, fixes, active };
}

// D122 chữ "Gộp vào" cho cột Tool hiểu
export const COMBO_NAME: Record<string, string> = { dau: "🌅 Đầu ca", cuoi: "🌙 Cuối ca", tt: "📣 Truyền thông", vs: "🧹 Vệ sinh tuần", td: "🎯 Thi đua", vscn: "🧽 Vệ sinh cuối ngày" };
const COMBO_MODE: Record<string, string> = { yn: "Không phát sinh / Có + ảnh", tick: "chỉ tick", photo: "cần ảnh" };
export function comboTxt(c: { k: string; m?: string }[]) {
  if (c.some((x) => x.k === "off")) return "⛔ BỎ — không giao nữa (từ ngày áp dụng thẻ gộp)";
  return `🧩 gộp vào ${c.map((x) => COMBO_NAME[x.k] || x.k).join(" + ")}${c[0]?.m ? ` (${COMBO_MODE[c[0].m] || c[0].m})` : ""}`;
}

export function describe2(r: Record<string, any>) {
  const st = (r.stores || []).map((x: string) => STORE_TXT[x] || x).join(" + ") || "?";
  const day = r.once ? `1 lần ${r.once.split("-").reverse().join("/")}` : r.dom ? `ngày ${r.dom.map((d: number) => (d === -1 ? "cuối tháng" : d)).join(", ")} hằng tháng`
    : r.days === "daily" ? "hằng ngày" : (r.days || []).map((d: number) => DOWTXT[d]).join(", ");
  const tm = r.shift_end ? `hạn hết ca${r.shift_end.minus ? ` − ${r.shift_end.minus} phút` : ""} (không có ca: ${r.shift_end.fallback})`
    : `hạn ${(r.times || []).map((t: any) => `${t.slot ? `Ca ${t.slot} ` : ""}${t.hm || "hết ca"}`).join(", ")}`;
  const who = { slots: "cả ca, 1 người nộp là xong", at: r.kind === "group" ? "cả ca đang làm lúc đó, 1 người nộp là xong" : "từng NV đang trong ca lúc đó",
    all: r.need_shift ? "từng NV có ca hôm đó" : "từng NV, có ca hay không", rotate: "chia lượt: mỗi mốc giờ 1 người trong ca", cleaning: "người đăng ký lịch vệ sinh",
    staff: `NV ${(r.staff_ids || []).join(", ")}${r.need_shift ? " (hôm có ca)" : ""}` }[r.who as string] || r.who;
  const whoTxt = r.who === "slots" && r.kind === "each" ? "từng NV trong ca đó" : who;
  const pf = r.info ? "bấm Đã nhận" : r.proof === "none" ? (r.links_min ? `≥ ${r.links_min} link` : "bấm hoàn tất")
    : r.proof === "check" ? `tick ${r.checklist.length} mục${r.photo_min ? ` + ${r.photo_min} ảnh${r.screenshot ? " chụp màn hình" : ""}` : ""}`
    : `${r.photo_min} ảnh${r.screenshot ? " CHỤP MÀN HÌNH" : ""}${r.verify ? ", sai ảnh thì không nộp được" : ""}`;
  const op = r.open?.before ? `mở nộp trước hạn ${r.open.before} phút` : r.open?.fixed ? `mở nộp từ ${r.open.fixed}` : r.open?.days ? `nộp trước được ${r.open.days} ngày` : "nộp ngay khi giao";
  const lt = r.late ? (r.late.eod ? "khoá cuối ngày" : r.late.after ? `khoá sau hạn ${r.late.after >= 60 && r.late.after % 60 === 0 ? r.late.after / 60 + " giờ" : r.late.after + " phút"}` : "khoá ngay khi hết hạn") : "trễ vẫn nộp";
  const ev = r.event ? ` · diễn ra ${r.event.hm}${r.event.day === "last" ? " ngày cuối tháng" : r.event.day !== "same" ? ` ngày ${r.event.day}` : ""}` : "";
  const base = `${st} · ${day} · ${tm} · ${whoTxt} · ${pf} · ${op} · ${lt}${r.pen_late ? ` (−${r.pen_late}⭐${r.pen_step ? `, mỗi lần trễ sau trong tháng thêm −${r.pen_step}⭐` : ""})` : ""}${ev}${r.skip?.length ? ` · trừ ${r.skip.length} ngày nghỉ` : ""}`;
  return r.combo?.length ? `${comboTxt(r.combo)} · ${base}` : base;
}

// values = toàn bộ tab (dòng tiêu đề + các dòng). Trả về dòng hợp lệ để lưu + chữ "Tool hiểu" cho từng dòng (để ghi ngược vào trang tính)
export function parseSheet2(values: string[][]) {
  const hi = values.findIndex((r) => r.some((c) => nv(c) === "ai nhan"));
  const col: Record<string, number> = {};
  values[hi].forEach((h, i) => { const k = nv(h).replace(/\s*\(.*\)\s*$/, "").trim(); if (k && !(k in col)) col[k] = i; });
  const understood: { row: number; text: string }[] = [], rows: any[] = [], seen = new Map<string, number>();
  values.slice(hi + 1).forEach((r, i) => {
    const rowNo = hi + 2 + i;
    if (!s(r[col["ten viec"]])) { understood.push({ row: rowNo, text: "" }); return; }
    const p = parseRow2(r, rowNo, col);
    if (p.key && seen.has(p.key)) p.errs.push(`trùng tên việc với dòng ${seen.get(p.key)}`);
    seen.set(p.key, rowNo);
    if (!p.active) { understood.push({ row: rowNo, text: "Đang tắt (bỏ tick Đang dùng)" }); return; }
    if (p.errs.length) { understood.push({ row: rowNo, text: "LỖI, chưa giao: " + p.errs.join("; ") }); return; }
    understood.push({ row: rowNo, text: String(p.rule.text) + (p.fixes.length ? " · ⚠️ Tool tự sửa: " + p.fixes.join("; ") : "") });
    const { errs: _e, fixes: _f, active: _a, ...keep } = p;
    rows.push(keep);
  });
  return { rows, understood, col: col["tool hieu"] ?? -1, header: hi };
}

// D26: tab "Việc theo nhân viên" — mỗi NV: các việc của mình, xếp theo nhóm việc (thứ tự tab "Hạng mục") → hằng ngày / tuần / tháng / 1 lần → giờ
export const STAFF_TAB = "Việc theo nhân viên";
export const GROUP_TAB = "Hạng mục";
const storeOf = (dept: string) => { const x = nv(dept).toUpperCase().replace(/\s/g, ""); return x.includes("TGD") ? "TGDD" : x.includes("TOPZONE") || x.includes("AAR") ? "TOPZONE" : x.startsWith("PG") ? "PG" : x; };
const FREQ = ["Hằng ngày", "Hằng tuần", "Hằng tháng", "1 lần"];
function freqOf(r: Record<string, any>): [string, string] {
  if (r.once) return ["1 lần", r.once.split("-").reverse().join("/")];
  if (r.dom) return ["Hằng tháng", r.dom.map((d: number) => (d === -1 ? "Cuối tháng" : `Ngày ${d}`)).join(", ")];
  if (Array.isArray(r.days)) return ["Hằng tuần", r.days.map((d: number) => DOWTXT[d]).join(", ")];
  return ["Hằng ngày", "Mỗi ngày"];
}
function dueOf(r: Record<string, any>) {
  if (r.shift_end) return `Hết ca${r.shift_end.minus ? ` −${r.shift_end.minus}p` : ""} (không ca: ${r.shift_end.fallback})`;
  const t = (r.times || []) as { hm?: string; slot?: number }[];
  if (t.length > 4 && !t.some((x) => x.slot)) return `${t[0].hm} → ${t[t.length - 1].hm} (${t.length} mốc)`;
  return t.map((x) => `${x.slot ? `Ca ${x.slot} ` : ""}${x.hm || "hết ca"}`).join(", ");
}
const HOW: Record<string, string> = { group: "Cả ca, 1 người làm là xong", shift_each: "Ai có ca cũng làm", always: "Tự làm, có ca hay không", rotate: "Chia lượt trong ca", cleaning: "Khi đến lượt vệ sinh", own: "Giao riêng" };
function proofOf(r: Record<string, any>) {
  if (r.info) return "Bấm Đã nhận";
  if (r.proof === "none") return r.links_min ? `${r.links_min} link` : "Bấm hoàn tất";
  if (r.proof === "check") return `Tick ${r.checklist.length} mục${r.photo_min ? ` + ${r.photo_min} ảnh${r.screenshot ? " chụp màn hình" : ""}` : ""}`;
  return `${r.photo_min} ảnh${r.screenshot ? " chụp màn hình" : ""}`;
}
export function staffTabRows(rows: any[], staff: { id: string; name: string; dept: string }[], groupOrder: string[]) {
  const gi = (g: string) => { const i = groupOrder.findIndex((x) => nv(x) === nv(g)); return i < 0 ? 999 : i; };
  const so = ["TGDD", "TOPZONE", "PG"];
  const people = staff.map((s) => ({ ...s, st: storeOf(s.dept) })).sort((a, b) => (so.indexOf(a.st) + 1 || 9) - (so.indexOf(b.st) + 1 || 9) || a.name.localeCompare(b.name, "vi"));
  const out: string[][] = [["Nhân viên", "Bộ phận", "Nhóm việc", "Tần suất", "Việc", "Ngày làm", "Giờ hạn", "Cách giao", "Báo cáo bằng", "Mở nộp / quá hạn"]];
  for (const p of people) {
    const mine = rows.filter((x) => { const r = x.rule; return r.who === "staff" ? (r.staff_ids || []).includes(p.id) : (r.stores || []).includes(p.st); })
      .map((x) => { const r = x.rule, [fq, days] = freqOf(r); return { x, r, fq, days, g: x.type || "Việc lặp lại", hm: (r.times?.[0]?.hm || "99:99") }; })
      .sort((a, b) => gi(a.g) - gi(b.g) || a.g.localeCompare(b.g, "vi") || FREQ.indexOf(a.fq) - FREQ.indexOf(b.fq) || a.hm.localeCompare(b.hm));
    for (const m of mine) {
      const r = m.r;
      const op = r.open?.before ? `Mở trước hạn ${r.open.before}p` : r.open?.fixed ? `Mở từ ${r.open.fixed}` : r.open?.days ? `Nộp trước ${r.open.days} ngày` : "Nộp ngay khi giao";
      const lt = r.late ? (r.late.eod ? "khoá cuối ngày" : r.late.after ? `khoá sau ${r.late.after}p` : "khoá khi hết hạn") : "trễ vẫn nộp";
      out.push([p.name, p.dept, m.g, m.fq, m.x.title, m.days + (r.skip?.length ? ` (trừ ${r.skip.length} ngày nghỉ)` : ""), dueOf(r) + (r.event ? ` · diễn ra ${r.event.hm}` : ""), HOW[r.scope] || "", proofOf(r), `${op} · ${lt}${r.pen_late ? ` −${r.pen_late}⭐` : ""}`]);
    }
  }
  return out;
}
