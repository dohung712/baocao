// D167 Truyền thông hằng ngày: phần tính toán thuần (không gọi mạng) để chạy thử được bằng node. Dùng ở functions/media.
export type Facts = { d: string; cfg: any; days: any[]; rs: any[]; region: any; owe?: any[] };
export const CH: Record<string, string> = { tz: "Topzone", tgdd: "TGDĐ" };
const KIND: Record<string, string> = { mxh: "Bài MXH", live: "Livestream" };
const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const short = (n: unknown) => String(n || "").trim().split(/\s+/).slice(-2).join(" ");
const m = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
export const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const people = (l: any[]) => new Set(l.map((r) => r.staff)).size;
const lack = (f: Facts, kind: string) => f.days.filter((x) => x.kind === kind && x.n < x.min);
const lackTxt = (l: any[]) => l.map((x) => `• ${KIND[x.kind]} ${CH[x.channel]}: ${x.n}/${x.min} (${esc(short(x.name)) || "chưa chọn người"}${x.off ? ", hôm nay nghỉ" : ""})`);

// Tới mốc nào trong ngày (cửa sổ 30 phút, mỗi mốc gửi 1 lần nhờ notify_log). to: "ql" = nhắn chủ quản, "nv" = đẩy cho người phụ trách
export type Note = { key: string; to: "ql" | "nv"; text?: string; push?: { staff: string; title: string; body: string }[] };
export function notes(f: Facts, hm: string): Note[] {
  const c = f.cfg, now = m(hm), out: Note[] = [], at = (t: number) => now >= t && now < t + 30;
  const ran = people(f.rs), done = people(f.rs.filter((r) => r.done)), need = Number(c.rs_people), names = (l: any[]) => [...new Set(l.map((r) => esc(short(r.name))))].join(", ");
  const nv = (key: string, kind: string, hmDue: string) => {
    const l = lack(f, kind).filter((x) => x.staff && !x.off);
    if (l.length) out.push({ key, to: "nv", push: l.map((x) => ({ staff: x.staff, title: `${KIND[kind]} ${CH[x.channel]}: còn thiếu ${x.min - x.n} ảnh`, body: now < m(hmDue) ? `Hạn ${hmDue} hôm nay. Quá giờ thì phải nộp xong mới dùng được chức năng khác.` : `Đã quá hạn ${hmDue}. Nộp đủ là dùng lại được các chức năng khác.` })) });
  };
  if (at(9 * 60)) {   // sáng: người phụ trách hôm nay nghỉ thì nhắc đổi người
    const l = f.days.filter((x) => x.off || !x.staff);
    if (l.length) out.push({ key: "off", to: "ql", text: [`⚠️ <b>Truyền thông hôm nay cần đổi người</b> · ${dm(f.d)}`, ...l.map((x) => `• ${KIND[x.kind]} ${CH[x.channel]}: ${x.staff ? esc(short(x.name)) + " nghỉ hôm nay" : "chưa chọn người"}`)].join("\n") });
  }
  if (at(m(c.mxh_hm) - 60) && now < m(c.mxh_hm)) nv("mxh60", "mxh", c.mxh_hm);
  if (at(m(c.mxh_hm) - 15) && now < m(c.mxh_hm)) nv("mxh15", "mxh", c.mxh_hm);
  if (at(m(c.live_hm) - 45) && now < m(c.live_hm)) nv("live45", "live", c.live_hm);
  if (at(m(c.mxh_hm))) {
    nv("mxhqua", "mxh", c.mxh_hm);
    const l = lack(f, "mxh");
    if (l.length) out.push({ key: "mxh", to: "ql", text: [`⚠️ <b>Chưa đủ bài MXH lúc ${c.mxh_hm}</b> · ${dm(f.d)}`, ...lackTxt(l), "", "Người phụ trách phải nộp đủ mới dùng được chức năng khác. Bạn đổi người hoặc nộp hộ ở tab Truyền thông.", ran < need ? `Roadshow: ${ran}/${need} bạn đã chạy.` : ""].filter((x, i, a) => x || i < a.length - 1).join("\n") });
  }
  if (at(m(c.live_hm))) nv("livequa", "live", c.live_hm);
  if (at(m(c.rs_run_hm)) && ran < need) out.push({ key: "rsrun", to: "ql", text: `⚠️ <b>Roadshow mới có ${ran}/${need} bạn chạy</b> trước ${c.rs_run_hm} · ${dm(f.d)}${ran ? `\nĐã chạy: ${names(f.rs)}` : ""}` });
  if (at(m(c.rs_hm))) {
    if (f.owe?.length) out.push({ key: "rsdoi", to: "nv", push: f.owe.map((x) => ({ staff: x.staff, title: "Hôm nay bạn chưa chạy roadshow", body: "Chọn lịch chạy bù ở tab Truyền thông để dùng tiếp các chức năng khác." })) });
    const wait = f.rs.filter((r) => !r.done), lv = m(c.live_hm) <= m(c.rs_hm) ? lack(f, "live") : [];
    if (done < need || wait.length || lv.length) out.push({ key: "end", to: "ql", text: [`⚠️ <b>Còn thiếu báo cáo lúc ${c.rs_hm}</b> · ${dm(f.d)}`, done < need ? `• Roadshow: ${done}/${need} bạn đã báo cáo` : "", f.owe?.length ? `• Đi ca chưa chạy, phải chọn lịch chạy bù: ${names(f.owe)}` : "", wait.length ? `• Chạy rồi chưa báo cáo: ${names(wait)}` : "", ...lackTxt(lv)].filter(Boolean).join("\n") });
  }
  if (m(c.live_hm) > m(c.rs_hm) && at(m(c.live_hm)) && lack(f, "live").length) out.push({ key: "live", to: "ql", text: [`⚠️ <b>Chưa đủ livestream lúc ${c.live_hm}</b> · ${dm(f.d)}`, ...lackTxt(lack(f, "live"))].join("\n") });
  return out;
}

// Tin LINE cho quản lý khi có bạn dời lịch roadshow. Chữ thường, gom nhiều bạn vào 1 tin
export const moveText = (l: any[]) => ["🔁 Dời lịch roadshow", ...l.map((x) => `• ${String(x.name || "").trim()}${x.dept ? ` (${x.dept})` : ""}: ngày ${dm(x.for)} chưa chạy, hẹn chạy bù ${x.time} ngày ${dm(x.d)}${x.n > 1 ? `, dời lần ${x.n}` : ""}`)].join("\n");

// D169 Tin LINE khi có bạn dời TikTok hoặc trực vệ sinh (work_moves_out)
const vnD = (t: string) => { const x = new Date(Date.parse(t) + 7 * 3600e3).toISOString(); return { d: x.slice(0, 10), hm: x.slice(11, 16) }; };
export const workText = (l: any[]) => ["🔁 Dời lịch công việc", ...l.map((x) => { const o = vnD(x.old), n = x.new ? vnD(x.new) : null;
  return `• ${String(x.name || "").trim()}${x.dept ? ` (${x.dept})` : ""}: ${x.kind === "clean" ? `trực vệ sinh ngày ${dm(o.d)}, trực bù ${(x.days || []).map(dm).join(" và ")}` : `${x.title} hạn ${o.hm} ${dm(o.d)}, dời tới ${n?.hm} ${dm(n?.d || o.d)}`}${x.late ? ", xin sau hạn" : ""}${Number(x.star) ? `, trừ ${x.star} sao` : ""}. Lý do: ${String(x.reason || "").replace(/\s+/g, " ").trim()}`; })].join("\n");

// ---------- Bảng của Vùng ----------
// Giờ chép (chủ quản 30/12): đúng 18:00, còn thiếu thì 22:00 chép lần nữa. Mỗi lượt mở 20 phút để chép nốt / thử lại khi mạng lỗi. Trả về lượt 1, 2 hoặc 0
export const REGION_AT = ["18:00", "22:00"];
export const pass = (hm: string) => REGION_AT.findIndex((t) => m(hm) >= m(t) && m(hm) < m(t) + 20) + 1;
// Apps Script chưa có bản 10: ảnh để tạm trong Drive của chủ quản, ghi "tam:<mã file>", chưa tính là đã chép sang Vùng
export const copied = (id?: string) => !!id && !id.startsWith("tam:");
export const FIELDS = [["rs", "Roadshow"], ["mxh", "MXH"], ["live", "Livestream"]] as const;
export type Counts = { rs: number | null; mxh: number | null; live: number | null };
// Báo cáo chung cho 1 siêu thị: gộp cả TGDĐ và Topzone (chủ quản 29/12). Mỗi lượt roadshow chỉ thuộc 1 kênh nên không đếm 2 lần. Chưa ai báo gì thì null: để trống ô (trống = chưa báo cáo), không tự ghi 0
export function counts(f: Facts): Counts {
  const n = (k: string) => f.days.filter((x) => x.kind === k).reduce((a, x) => a + Number(x.n || 0), 0) || null, r = f.rs.filter((x) => x.done).length;
  return { rs: r || null, mxh: n("mxh"), live: n("live") };
}
// "3 TGDĐ, 3 Topzone" khi có cả 2 kênh, để đọc tin là biết ngay
function split(f: Facts, k: string) {
  const n = (c: string) => k === "rs" ? f.rs.filter((x) => x.done && x.channel === c).length : Number(f.days.find((x) => x.kind === k && x.channel === c)?.n || 0), a = n("tgdd"), b = n("tz");
  return b ? ` (TGDĐ ${a}, Topzone ${b})` : "";
}
// Ảnh + tên file (tên bắt đầu bằng ngày như Vùng yêu cầu). key = đường dẫn ảnh, để chép 1 lần
export function files(f: Facts, store: string) {
  const o: { key: string; field: "rs" | "mxh" | "live"; name: string }[] = [];
  for (const ch of ["tgdd", "tz"]) f.rs.filter((x) => x.done && (x.channel || "tgdd") === ch).forEach((r, i) => (r.photos as string[]).forEach((p, j) => o.push({ key: p, field: "rs", name: `${f.d} ${store} ${CH[ch]} Roadshow ${i + 1} ${j === 0 ? "trước khi chạy" : j === 1 ? "quãng đường" : "ảnh " + (j + 1)}.jpg` })));
  for (const ch of ["tgdd", "tz"]) for (const [k, l] of [["mxh", "MXH"], ["live", "Livestream"]] as const) (f.days.find((x) => x.kind === k && x.channel === ch)?.shots || []).forEach((s: any, i: number) => o.push({ key: s.p, field: k, name: `${f.d} ${store} ${CH[ch]} ${l} ${i + 1}.jpg` }));
  // thêm mã ngắn của ảnh vào tên: ảnh bị thay thì tên cũng khác, không nhầm với ảnh cũ đã chép
  return o.filter((x) => x.key?.startsWith("v2:")).map((x) => ({ ...x, name: x.name.replace(/\.jpg$/, ` ${(/([a-z0-9]{4})\.jpg$/.exec(x.key) || ["", "0"])[1]}.jpg`) }));
}
const plain = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/\s+/g, " ").trim();
// Tìm dòng (ngày + mã siêu thị) và cột theo tên ở dòng tiêu đề, không tin số thứ tự cố định
export function locate(values: string[][], d: string, store: string, skip = 0) {
  const h = values.findIndex((r) => r.some((c) => plain(c) === "ngay") && r.some((c) => plain(c).startsWith("ma sieu thi")));
  if (h < 0) return null;
  const head = values[h].map(plain), col = (t: string) => head.findIndex((x) => x.startsWith(t) && !x.includes("co phi"));
  const cd = col("ngay"), cs = col("ma sieu thi"), at = { rs: col("roadshow doc lap"), mxh: col("mxh"), live: col("livestream") };
  if (Object.values(at).some((x) => x < 0)) return null;
  const want = `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`, day = (s: string) => { const p = String(s || "").trim().split("/"); return p.length === 3 ? `${p[0].padStart(2, "0")}/${p[1].padStart(2, "0")}/${p[2]}` : ""; };
  const rows = values.map((r, i) => ({ r, i })).filter(({ r, i }) => i > h && day(r[cd]) === want && String(r[cs] || "").trim() === store);
  if (rows.length !== 1) return { n: rows.length, head: { cd, cs, at }, row: 0, cells: null };
  return { n: 1, head: { cd, cs, at }, row: rows[0].i + 1 + skip, cells: { rs: rows[0].r[at.rs] ?? "", mxh: rows[0].r[at.mxh] ?? "", live: rows[0].r[at.live] ?? "" } };
}
// So ô đang có với số của tool. Ô trống hoặc đúng số tool ghi lần trước thì ghi; người khác điền số khác thì giữ nguyên và báo
export function diff(cells: Record<string, string>, want: Counts, sent: Record<string, number>) {
  const write: Record<string, number> = {}, clash: { k: string; has: string; want: number }[] = [], ok: Record<string, number> = {};
  for (const [k] of FIELDS) {
    const w = want[k]; if (w === null) continue;
    const has = String(cells[k] ?? "").trim();
    if (has !== "" && Number(has) === w) ok[k] = w;
    else if (has === "" || (sent[k] !== undefined && Number(has) === Number(sent[k]))) write[k] = w;
    else clash.push({ k, has, want: w });
  }
  return { write, clash, ok };
}
export function regionText(f: Facts, store: string, w: Counts, r: { clash: { k: string; has: string; want: number }[]; filesDone: number; filesAll: number; err: string }) {
  const L = Object.fromEntries(FIELDS), bad = FIELDS.filter(([k]) => w[k] === null).map(([, l]) => l), held = new Set(r.clash.map((c) => c.k)), got = FIELDS.filter(([k]) => w[k] !== null && !held.has(k)).map(([k, l]) => `${l} ${w[k]}${split(f, k)}`);
  const good = !r.err && !bad.length && !r.clash.length && r.filesDone === r.filesAll;
  return { good, text: [`${good ? "✅" : "⚠️"} <b>${r.err ? "Chưa báo cáo xong lên bảng Vùng" : `Đã báo cáo bảng Vùng ${esc(store)}`}</b> · ${dm(f.d)}`, got.length && !r.err ? got.join(" · ") : "", r.filesAll ? `Ảnh đã chép: ${r.filesDone}/${r.filesAll}` : "",
    bad.length ? `Chưa có số: ${bad.join(", ")}. Ô đang để trống.` : "", ...r.clash.map((c) => `${L[c.k]}: bảng đang ghi ${esc(c.has)}, tool đếm ${c.want}. Tool giữ nguyên ô đó, bạn xem lại.`), r.err ? `Lỗi: ${esc(r.err)}` : ""].filter(Boolean).join("\n") };
}
