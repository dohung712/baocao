// D45 🔎 Tìm kiếm toàn tool (01/12/2026, chủ quản chốt): chỉ tra dữ liệu có trong cơ sở dữ liệu, không AI, miễn phí.
// D45b (nâng cấp): hiểu câu tốt hơn + tìm chữ trên MỌI bảng có nội dung (search_all), phân quyền ở máy chủ.
//  • NGÀY: hôm nay / qua / mai / mốt · thứ 2–CN (+ tuần này / sau / trước) · "ngày 8 tháng 12" · "8/12" · "ngày 8" · "tháng 12" ·
//    "từ ngày 1 đến ngày 5 (tháng 12)" · "1/12 - 5/12" · tuần này / sau / trước · tháng này / trước
//  • NGƯỜI / BỘ PHẬN: tên NV (viết hoa hoặc đủ 2 chữ cuối), mã NV, PG / Topzone / TGDĐ / "tôi" — "nhân viên", "quản lý"… không bị hiểu là tên người
//  • CHỦ ĐỀ: lịch ca · bận / OFF · công việc (hạng mục + trạng thái: chưa nộp / đã nộp / trễ / bỏ lỡ / báo cáo sai) · ai làm tốt / hay trễ ·
//    roadshow · tờ rơi · vệ sinh · TikTok · báo cáo ngày · doanh thu (BI) · cam kết · đề xuất / thưởng sao · thông báo · việc lặp lại ·
//    biên bản · quỹ · link / file QL · thi đua
//  • Chữ còn lại sau khi bỏ ngày / người / chủ đề → tìm không dấu trên mọi bảng (search_all), gom theo nguồn, bấm mở đúng trang
//  • Việc NGÀY TỚI chưa tạo → hiện việc lặp lại sẽ tự giao hôm đó
import { matchTools, recent, line, runTool } from "./tools.js";
import { $, esc, vnToday, addDays, weekStart, monthStart, dm, dow, dmy, shortName } from "./ui.js";
import { S, rpc, setting, errMsg, isManager } from "./store.js";
import { slotText } from "./lib-shift.js";

export const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9/:\- ]+/g, " ").replace(/\s+/g, " ").trim();
const has = (q, re) => re.test(" " + q + " ");
const monthEnd = (d) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).toISOString().slice(0, 10);
const pad = (n) => String(n).padStart(2, "0");
let STAFF = null, CONTEST = null, FEATS = null, getPages = () => [], goFn = () => {}, seq = 0;

// Cụm từ thường gặp — bỏ trước khi dò tên người (để "nhân viên" không thành NV "… Nhân")
const PHRASES = ["nhan vien", "quan ly", "chu quan", "giao viec", "cong viec", "bao cao", "hang hoa", "hinh anh", "truyen thong", "giao hang", "sieu thi", "thi dua",
  "lich ca", "ca lam", "lich lam", "ho tro", "thuong nong", "de xuat", "cam ket", "to roi", "ve sinh", "doanh thu", "lap lai", "chu chay", "thong bao", "bien ban", "vi pham", "xep hang"];
const NAMESTOP = new Set(("ca lich ban off tre tot viec nay tuan thang ngay hom ai nao la cua toi minh lam nghi sai top thi dua mon pg nhat giao cho cac nhung voi va o tai " +
  "trong ngoai cua nhan vien quan ly hang hoa anh hinh truyen thong sieu bao cao da chua dang co khong duoc xong nop qua han bo lo muon nhieu it hay " +
  "tim xem kiem tra danh sach gi may bao nhieu tu den toi sau truoc mai mot kia nam lan thu chu tz tgdd tgd topzone aar em anh chi ban").split(" "));

// Từ hư (bỏ khi lấy chữ để tìm trên mọi bảng) — KHÔNG gồm từ có nghĩa như "giao", "hàng", "xuất"
const FUNC = new Set("khong bi thi ma nhe voi ai nao la cua toi minh cho cac nhung voi va o tai trong ngoai gi may tu den sau truoc co khong duoc dang da chua roi nhe a oi xem tim kiem danh sach hay nhieu it ngay hom nay qua mai mot kia tuan thang nam lan thu chu nhat em anh chi ban ve cua".split(" "));
// Cụm từ của từng chủ đề — bỏ khỏi chữ tìm kiếm khi đã nhận ra chủ đề
const KW = { viol: ["bien ban", "vi pham"], fund: ["thu chi", "tien quy", "chi quy", "quy"], revenue: ["doanh thu", "doanh so", "dtqd", "dt qd", "chi tieu thang", "anh bi", "so bi", "the bi"],
  rs: ["roadshow", "road show", "chay rs", "rs"], flyer: ["phat to roi", "to roi", "flyer", "tuyen"], clean: ["ve sinh", "don dep"], tiktok: ["tiktok", "tik tok"], commit: ["cam ket"],
  star: ["de xuat sao", "thuong nong", "cong sao", "tru sao", "dieu chinh sao", "bao nhieu sao", "sao thuong", "thuong sao", "sao"], ticker: ["thong bao", "chu chay"], tpl: ["viec lap lai", "lap lai", "mau viec"],
  qlwork: ["link", "tai lieu", "file", "duong dan"], daily: ["bao cao ngay", "ve so", "bao cao chi tieu"],
  perf: ["bao cao sai", "bc sai", "bi tu choi", "sai", "tre", "muon", "bo lo", "khong nop", "qua han", "kem", "yeu", "lam tot", "tot", "gioi", "cham chi", "xuat sac", "hieu qua", "diem cao", "diem", "xep hang", "top", "lam viec"],
  jobs: ["viec giao", "giao viec", "cong viec", "nhiem vu", "viec", "chua nop", "chua lam", "chua xong", "con lai", "can lam", "da nop", "da lam", "da xong", "hoan thanh", "bao cao sai", "bi tu choi", "tre", "muon", "bo lo", "qua han", "sai"],
  busy: ["lich ban", "ai ban", "ban viec", "ban ca", "dang ky ban", "xin nghi", "nghi", "vang", "off", "ban"], shift: ["lich lam", "ca lam", "lam ca", "ai lam", "di lam", "truc", "lich", "ca"],
  contest: ["thi dua", "mon"], person: [] };
const GEN = ["tai sao", "ca doi", "tat ca", "nhu the nao", "the nao", "bao nhieu", "o dau", "khi nao", "co khong", "duoc khong", "nhan vien", "quan ly", "chu quan", "sieu thi", "cho toi", "giup toi", "tim kiem", "danh sach"];

// ---------- NGÀY ----------
const WD = [[/\b(chu nhat|cn)\b/, 0], [/\b(thu 2|thu hai|t2)\b/, 1], [/\b(thu 3|thu ba|t3)\b/, 2], [/\b(thu 4|thu tu|t4)\b/, 3], [/\b(thu 5|thu nam|t5)\b/, 4], [/\b(thu 6|thu sau|t6)\b/, 5], [/\b(thu 7|thu bay|t7)\b/, 6]];
export function parseDate(q) {
  const t = vnToday(), wk = weekStart(t), y0 = t.slice(0, 4), m0 = +t.slice(5, 7);
  const ymd = (d, mo, y) => `${y || (mo < m0 - 6 ? +y0 + 1 : y0)}-${pad(mo)}-${pad(d)}`;
  const ok = (s) => !isNaN(Date.parse(s + "T00:00:00Z")) && new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s;
  const R = (from, to, label, hit) => (ok(from) && ok(to) ? { from: from <= to ? from : to, to: from <= to ? to : from, label, hit } : null);
  let m;
  // từ ngày 1 đến ngày 5 (tháng 12) · từ 1/12 đến 5/12 · 1/12 - 5/12
  m = q.match(/\b(?:tu\s+)?(?:ngay\s+)?(\d{1,2})(?:\/(\d{1,2}))?(?:\/(\d{4}))?\s*(?:-|den|toi)\s*(?:ngay\s+)?(\d{1,2})(?:\/(\d{1,2}))?(?:\/(\d{4}))?(?:\s+thang\s+(\d{1,2}))?\b/);
  if (m && (m[2] || m[5] || m[7] || /\btu\b/.test(m[0]))) { const mo1 = +(m[2] || m[7] || m[5] || m0), mo2 = +(m[5] || m[7] || m[2] || m0); const r = R(ymd(+m[1], mo1, m[3]), ymd(+m[4], mo2, m[6]), `${m[1]}/${mo1} – ${m[4]}/${mo2}`, m[0]); if (r) return r; }
  // ngày 8 tháng 12 (năm 2026) · 8 tháng 12
  m = q.match(/\b(?:ngay\s+)?(\d{1,2})\s+thang\s+(\d{1,2})(?:\s+(?:nam\s+)?(\d{4}))?\b/);
  if (m) { const d = ymd(+m[1], +m[2], m[3]); const r = R(d, d, `${dow(d)} ${dm(d)}`, m[0]); if (r) return r; }
  // 8/12 · 8/12/2026
  m = q.match(/\b(?:ngay\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/);
  if (m) { const d = ymd(+m[1], +m[2], m[3]); const r = R(d, d, `${dow(d)} ${dm(d)}`, m[0]); if (r) return r; }
  // tháng 12 (/2026)
  m = q.match(/\bthang\s+(\d{1,2})(?:\s*\/\s*|\s+nam\s+|\s+)?(\d{4})?\b/);
  const dayOnly = q.match(/\bngay\s+(\d{1,2})\b/);
  if (m && !dayOnly) { const s = ymd(1, +m[1], m[2]); const r = R(s, monthEnd(s), `tháng ${m[1]}`, m[0]); if (r) return r; }
  // ngày 8 (tháng này)
  if (dayOnly) { const d = `${y0}-${pad(m0)}-${pad(+dayOnly[1])}`; const r = R(d, d, `${dow(d)} ${dm(d)}`, dayOnly[0]); if (r) return r; }
  const next = has(q, /\b(tuan sau|tuan toi)\b/), prev = has(q, /\btuan truoc\b/);
  for (const [re, n] of WD) { const mm = q.match(re); if (mm) {
    const base = next ? addDays(wk, 7) : prev ? addDays(wk, -7) : wk;
    let d = addDays(base, (n + 6) % 7);
    if (!next && !prev && !has(q, /\btuan nay\b/) && d < t) d = addDays(d, 7);   // "thứ 7" đã qua → thứ 7 tới
    return { from: d, to: d, label: `${dow(d)} ${dm(d)}`, hit: mm[0] };
  } }
  const simple = [[/\bhom nay\b/, t, t, "hôm nay"], [/\bhom qua\b/, addDays(t, -1), addDays(t, -1), "hôm qua"], [/\bngay mai\b/, addDays(t, 1), addDays(t, 1), "ngày mai"],
    [/\b(ngay mot|ngay kia)\b/, addDays(t, 2), addDays(t, 2), "ngày kia"], [/\b(tuan sau|tuan toi)\b/, addDays(wk, 7), addDays(wk, 13), "tuần sau"], [/\btuan truoc\b/, addDays(wk, -7), addDays(wk, -1), "tuần trước"],
    [/\btuan nay\b/, wk, addDays(wk, 6), "tuần này"], [/\bthang truoc\b/, monthStart(addDays(monthStart(t), -1)), addDays(monthStart(t), -1), "tháng trước"],
    [/\bthang nay\b/, monthStart(t), monthEnd(t), "tháng này"], [/\b(7 ngay qua|1 tuan qua)\b/, addDays(t, -6), t, "7 ngày qua"], [/\b30 ngay qua\b/, addDays(t, -29), t, "30 ngày qua"]];
  for (const [re, a, b, l] of simple) { const mm = (" " + q + " ").match(re); if (mm) return { from: a, to: b, label: l, hit: mm[0].trim() }; }
  return null;
}

// ---------- NGƯỜI / BỘ PHẬN ----------
function parseWho(q, raw) {
  const out = new Set(); let dept = null, me = false; const hits = [];
  if (has(q, /\b(toi|cua toi|minh|cua minh)\b/) && S.me?.staff_id) { out.add(S.me.staff_id); me = true; }
  if (has(q, /\bpg\b/)) { dept = "PG"; hits.push("pg"); }
  else if (has(q, /\b(topzone|aar|tz)\b/)) { dept = "Topzone"; hits.push("topzone", "aar", "tz"); }
  else if (has(q, /\b(tgdd|tgd|the gioi di dong)\b/)) { dept = "TGDĐ"; hits.push("tgdd", "tgd", "the gioi di dong"); }
  let qq = " " + q + " "; for (const ph of PHRASES) qq = qq.split(" " + ph + " ").join("  ");
  const caps = new Set((String(raw).match(/[A-ZÀ-ỸĐ][\p{L}]*/gu) || []).map((w) => norm(w)));   // chữ viết hoa trong câu gõ
  const mai = has(q, /\bngay mai\b/);
  for (const s of STAFF || []) {
    const n = norm(s.name), parts = n.split(" "), last = parts[parts.length - 1], two = parts.slice(-2).join(" ");
    const idHit = String(s.id).length >= 3 && /\d/.test(s.id) && new RegExp(`(^|[^\\d/])${s.id}($|[^\\d/])`).test(raw);   // mã NV ngắn (vd 1, 12) dễ trùng ngày → bỏ
    if (qq.includes(" " + n + " ") || (parts.length > 1 && qq.includes(" " + two + " ")) || idHit) { out.add(s.id); hits.push(...parts, String(s.id)); continue; }
    if (last.length < 2 || (last === "mai" && mai)) continue;
    const word = new RegExp(`\\s${last}\\s`).test(qq);
    if (word && (caps.has(last) || !NAMESTOP.has(last))) { out.add(s.id); hits.push(last); }
  }
  return { ids: [...out], dept, me, hits };
}

// ---------- CHỦ ĐỀ ----------
export function parse(raw) {
  const q = norm(raw), date = parseDate(q), who = parseWho(q, raw);
  const mgr = isManager();
  const hasJob = has(q, /\b(viec|cong viec|nhiem vu|viec giao|giao viec)\b/), whoQ = has(q, /\b(ai|nhan vien nao|ban nao|nguoi nao|top|xep hang|hay|nhieu nhat|it nhat)\b/);
  const st = has(q, /\b(bao cao sai|bc sai|bi tu choi)\b/) || (has(q, /\bsai\b/) && !hasJob) ? "wrong" : has(q, /\b(tre|muon)\b/) ? "late" : has(q, /\b(bo lo|khong nop|qua han)\b/) ? "miss"
    : has(q, /\b(chua nop|chua lam|chua xong|con lai|can lam)\b/) ? "open" : has(q, /\b(da nop|da lam|da xong|hoan thanh)\b/) ? "done"
    : has(q, /\b(tot|gioi|cham chi|xuat sac|hieu qua|diem cao)\b/) ? "good" : has(q, /\b(kem|yeu)\b/) ? "bad" : null;
  const types = (S.jobTypes || []).filter((t) => norm(t.name).length >= 3 && has(q, new RegExp(`\\b${norm(t.name)}\\b`))).map((t) => t.id);
  let kind = null, sort = null;
  if (has(q, /\b(bien ban|vi pham)\b/)) kind = "viol";
  else if (has(q, /\b(quy|thu chi|tien quy|chi quy)\b/) && !has(q, /\bquy (dinh|trinh|cach)\b/)) kind = "fund";
  else if (has(q, /\b(doanh thu|doanh so|dtqd|dt qd|chi tieu thang|anh bi|so bi|the bi)\b/)) kind = "revenue";   // không dùng "bi" trơn: "bị" bỏ dấu cũng là "bi"
  else if (has(q, /\b(roadshow|road show|chay rs|rs)\b/)) kind = "rs";
  else if (has(q, /\b(to roi|phat to roi|flyer|tuyen)\b/)) kind = "flyer";
  else if (has(q, /\b(ve sinh|don dep)\b/)) kind = "clean";
  else if (has(q, /\b(tiktok|tik tok)\b/)) kind = "tiktok";
  else if (has(q, /\bcam ket\b/)) kind = "commit";
  else if (has(q, /\b(de xuat sao|thuong nong|cong sao|tru sao|dieu chinh sao|bao nhieu sao|sao thuong|thuong sao)\b/)) kind = "star";   // không dùng "sao" trơn ("tại sao")
  else if (has(q, /\b(thong bao|chu chay)\b/)) kind = "ticker";
  else if (has(q, /\b(viec lap lai|lap lai|mau viec)\b/)) kind = "tpl";
  else if (mgr && has(q, /\b(link|tai lieu|file|duong dan)\b/)) kind = "qlwork";
  else if (has(q, /\b(bao cao ngay|ve so|bao cao chi tieu)\b/)) kind = "daily";
  else if ((["wrong", "late", "miss", "good", "bad"].includes(st) || has(q, /\b(diem|xep hang|top)\b/)) && (whoQ || !hasJob)) { kind = "perf"; sort = ["wrong", "late", "miss", "bad"].includes(st) ? st : "good"; }
  else if (hasJob || types.length || st === "open" || st === "done" || ((st === "late" || st === "miss" || st === "wrong") && hasJob)) kind = "jobs";
  else if (has(q, /\b(off|nghi|xin nghi|vang|lich ban|ai ban|ban viec|ban ca|dang ky ban)\b/) || (has(q, /\bban\b/) && !has(q, /\b(ban nao|cac ban|ban oi)\b/))) kind = "busy";
  else if (has(q, /\b(lich|ca lam|lam ca|ai lam|truc|di lam)\b/) || (has(q, /\bca\b/) && !has(q, /\b(tat ca|ca doi|ca nhom|ca ngay|ca thang|ca tuan|ca hai)\b/))) kind = "shift";   // "cả đội" bỏ dấu cũng là "ca"
  else if (has(q, /\b(thi dua|mon)\b/)) kind = "contest";
  if (!kind && who.ids.length) kind = "person";
  const t = vnToday(), wk = weekStart(t);
  const def = { shift: [wk, addDays(wk, 6), "tuần này"], busy: [t, addDays(t, 13), "14 ngày tới"], perf: [addDays(t, -29), t, "30 ngày qua"],
    jobs: ["late", "miss", "wrong", "done"].includes(st) ? [addDays(t, -6), t, "7 ngày qua"] : [t, t, "hôm nay"], viol: [addDays(t, -29), t, "30 ngày qua"], fund: [monthStart(t), t, "tháng này"],
    rs: [wk, addDays(wk, 6), "tuần này"], flyer: [addDays(t, -7), addDays(t, 14), "gần đây"], clean: [wk, addDays(wk, 6), "tuần này"], tiktok: [addDays(t, -29), addDays(t, 7), "30 ngày qua"],
    commit: [addDays(t, -29), t, "30 ngày qua"], star: [addDays(t, -29), t, "30 ngày qua"], daily: [t, t, "hôm nay"], person: [wk, addDays(wk, 6), "tuần này"] }[kind];
  const from = date?.from || def?.[0] || null, to0 = date?.to || def?.[1] || null;
  // chữ còn lại để tìm trên mọi bảng
  let rest = " " + q + " ";
  if (date?.hit) rest = rest.replace(date.hit, " ");
  const strip = (ph) => { rest = rest.split(" " + ph + " ").join("  "); };
  for (const h of who.hits) rest = rest.replace(new RegExp(`\\s${h}\\s`, "g"), "  ");
  (S.jobTypes || []).filter((t) => types.includes(t.id)).map((t) => norm(t.name)).forEach(strip);   // tên hạng mục bỏ trước ("giao hàng" không thành "việc giao" + "hàng")
  [...GEN, ...(KW[kind] || []), ...(kind === "jobs" || kind === "perf" ? [...KW.jobs, ...KW.perf] : [])].sort((a, b) => b.length - a.length).forEach(strip);
  const words = rest.split(" ").filter((w) => w.length >= 2 && !FUNC.has(w) && !/^\d{1,4}$/.test(w) && !["pg", "tgdd", "tgd", "topzone", "aar", "tz"].includes(w));
  return { raw, q, kind, sort, st, types, from, to: kind === "perf" && to0 > t && !date ? t : to0, label: date?.label || def?.[2] || "", ids: who.ids, dept: who.dept, me: who.me, words, date: !!date };
}

// ---------- Giao diện ----------
const nameOf = (id) => (STAFF || []).find((s) => s.id === id)?.name || id;
const staffBy = (p) => (STAFF || []).filter((s) => (!p.ids.length || p.ids.includes(s.id)) && (!p.dept || s.dept === p.dept)).map((s) => s.id);
const days = (a, b) => { const l = []; for (let d = a; d && d <= b && l.length < 31; d = addDays(d, 1)) l.push(d); return l; };
const card = (title, body, foot = "") => `<div class="card sr-card"><div class="card-h"><h3>${title}</h3></div>${body}${foot ? `<p class="tiny muted" style="margin:8px 0 0">${foot}</p>` : ""}</div>`;
const empty = (t) => `<p class="small muted">${t}</p>`;
const scopeTxt = (p) => [p.ids.length ? p.ids.map((id) => shortName(nameOf(id))).join(", ") : p.dept || "cả đội", p.label || (p.from ? `${dm(p.from)}–${dm(p.to)}` : "")].filter(Boolean).join(" · ");
const sn = (id) => esc(shortName(nameOf(id)));
const dd = (d) => (d ? `${dow(String(d).slice(0, 10))} ${dm(String(d).slice(0, 10))}${String(d).length > 10 ? " " + String(d).slice(11, 16) : ""}` : "");
const money = (x) => (x === null || x === undefined || x === "" ? "—" : Number(x).toLocaleString("vi-VN", { maximumFractionDigits: 1 }));

async function sq(kind, p, staff) { return rpc("search_q", { p_kind: kind, p_from: p.from, p_to: p.to, p_staff: staff && staff.length ? staff : null }); }
async function sa(p, src, opt = {}) {
  const staff = opt.staff !== undefined ? opt.staff : (p.ids.length ? p.ids : p.dept ? staffBy(p) : null);
  return (await rpc("search_all", { p_words: opt.words !== undefined ? opt.words : p.words, p_from: opt.nodate ? null : p.from, p_to: opt.nodate ? null : p.to, p_staff: staff && staff.length ? staff : null, p_src: src })) || [];
}

function shiftGrid(p, sh, busy, pg = []) {
  const ds = days(p.from, p.to), slots = setting("SHIFT_SLOTS", []);
  let ids = staffBy(p); const seen = new Set([...sh.map((r) => r.staff_id), ...busy.map((r) => r.staff_id), ...pg.map((r) => r.staff)]);
  if (!p.ids.length && !p.dept) ids = ids.filter((id) => seen.has(id));
  if (!ids.length) return empty("Không có lịch ca trong khoảng này.");
  const rng = (r) => (r.off ? "OFF" : Array.isArray(r.ranges) ? r.ranges.map((x) => (Array.isArray(x) ? x.join("–") : typeof x === "object" ? `${x.from || x.start || ""}–${x.to || x.end || ""}` : x)).join(", ") : "");
  const cell = (id, d) => { const r = sh.find((x) => x.staff_id === id && x.d === d), b = busy.find((x) => x.staff_id === id && x.d === d), g = pg.find((x) => x.staff === id && x.d === d);
    // D51b: PG có giờ đăng ký → hiện đúng giờ đó (không quy ra ca All In One)
    const txt = g ? (g.off ? "OFF" : esc(rng(g)) || "·") : r ? (r.slots?.length ? esc(slotText(r.slots, slots)) : "OFF") : "·";
    return `<td class="num ${(r && !r.slots?.length) || g?.off ? "muted" : ""}" style="white-space:nowrap">${txt}${g ? `<div class="tiny muted">giờ PG đăng ký</div>` : ""}${b ? `<div class="tiny" style="color:var(--warn)">${b.type === "OFF" ? "🛌 xin OFF" : "⏳ bận"}</div>` : ""}</td>`; };
  return `<div class="tbl-wrap"><table class="nosort"><thead><tr><th>NV</th>${ds.map((d) => `<th class="num">${dow(d)}<br>${dm(d)}</th>`).join("")}</tr></thead><tbody>
    ${ids.map((id) => `<tr><td style="white-space:nowrap"><b>${sn(id)}</b></td>${ds.map((d) => cell(id, d)).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function busyList(p, busy) {
  const ids = new Set(staffBy(p)), l = busy.filter((b) => ids.has(b.staff_id)), slots = setting("SHIFT_SLOTS", []);
  if (!l.length) return empty("Không ai đăng ký bận / OFF trong khoảng này.");
  const byD = new Map(); for (const b of l) byD.set(b.d, [...(byD.get(b.d) || []), b]);
  return [...byD.entries()].map(([d, xs]) => `<div class="sr-day"><b>${dow(d)} ${dm(d)}</b> <span class="tiny muted">${xs.length} người</span><div class="chips" style="margin-top:4px">
    ${xs.map((b) => `<span class="pill ${b.type === "OFF" ? (b.off_ok === false ? "bad" : b.off_ok ? "ok" : "warn") : "info"}">${sn(b.staff_id)} · ${b.type === "OFF" ? `OFF${b.off_ok ? " ✅" : b.off_ok === false ? " ⛔" : " ⏳"}` : `bận ${b.shifts?.length ? esc(slotText(b.shifts, slots)) : "cả ngày"}`}</span>`).join("")}</div></div>`).join("");
}
async function perfTable(p, rows, res) {
  const { agg, scoreCfg } = await import("./jobs-track.js");
  const C = scoreCfg(), ids = staffBy(p);
  let per = ids.map((id) => ({ id, a: agg(rows.filter((j) => j.staff_id === id), C) })).filter((x) => x.a.n);
  const key = { good: (x) => -((x.a.score ?? -999) * 1000 + (x.a.pct ?? 0)), late: (x) => -x.a.late, miss: (x) => -x.a.miss, wrong: (x) => -x.a.wrong, bad: (x) => (x.a.score ?? 999) }[p.sort || "good"];
  per.sort((a, b) => key(a) - key(b));
  if (p.sort && !["good", "bad"].includes(p.sort)) per = per.filter((x) => x.a[p.sort] > 0);   // trễ / bỏ lỡ / sai: chỉ người có ghi nhận
  const note = !res.mgr && !res.lb ? "Bạn chỉ xem được số của chính mình (chủ quản chưa mở cho NV xem xếp hạng cả đội)." : "";
  if (!per.length) return empty(p.sort && !["good", "bad"].includes(p.sort) ? "Không ai bị ghi nhận trong khoảng này 👍" : "Chưa có việc tới hạn trong khoảng này.") + (note ? `<p class="tiny muted">${note}</p>` : "");
  const pc = (v) => (v === null ? "—" : v + "%");
  return `<div class="tbl-wrap"><table class="nosort"><thead><tr><th>#</th><th>NV</th><th class="num">% hoàn thành</th><th class="num">Điểm việc</th><th class="num">Trễ</th><th class="num">Bỏ lỡ</th><th class="num">🚫 Sai</th><th class="num">↔ Dời</th></tr></thead><tbody>
    ${per.map((x, i) => `<tr><td class="muted">${i + 1}</td><td><b>${sn(x.id)}</b></td><td class="num">${pc(x.a.pct)} <span class="tiny muted">${x.a.done}/${x.a.due}</span></td><td class="num"><b>${pc(x.a.score)}</b></td>
      <td class="num ${x.a.late ? "c-warn" : ""}">${x.a.late || ""}</td><td class="num" style="${x.a.miss ? "color:var(--bad)" : ""}">${x.a.miss || ""}</td><td class="num" style="${x.a.wrong ? "color:var(--bad)" : ""}">${x.a.wrong || ""}</td><td class="num" style="color:var(--info)">${x.a.moved || ""}</td></tr>`).join("")}
    </tbody></table></div>${note ? `<p class="tiny muted">${note}</p>` : ""}`;
}
const toJob = (h) => ({ id: h.id, title: h.t, staff_id: h.staff, type_id: h.type, due_at: new Date(String(h.d).replace(" ", "T") + ":00+07:00").toISOString(), status: h.st, late_min: h.late, excused: h.exc, note: h.note, rejects: h.rej, info: h.info, nph: h.nph });
async function jobsBlock(p, hits, mgr) {
  const { xState, STATE, typeOf } = await import("./jobs-common.js");
  let l = hits.filter((h) => h.src === "jobs").map(toJob).filter((j) => !j.info && (!p.types.length || p.types.includes(j.type_id)));
  if (p.dept && !p.ids.length) { const ids = new Set(staffBy(p)); l = l.filter((j) => ids.has(j.staff_id)); }
  const stOk = { open: (x) => ["todo", "soon", "over"].includes(x), done: (x) => x === "done" || x === "late", late: (x) => x === "late", miss: (x) => x === "missed" || x === "over", wrong: () => true }[p.st];
  if (stOk) l = l.filter((j) => (p.st === "wrong" ? Number(j.rejects) > 0 : stOk(xState(j))));
  l.sort((a, b) => a.due_at.localeCompare(b.due_at) || String(a.staff_id).localeCompare(String(b.staff_id)));
  if (!l.length) return { n: 0, html: empty(mgr ? "Không có việc nào khớp trong khoảng này." : "Không có việc nào của bạn khớp trong khoảng này.") };
  // gom theo NV khi nhiều người
  const by = new Map(); for (const j of l) by.set(j.staff_id, [...(by.get(j.staff_id) || []), j]);
  const cnt = (xs, f) => xs.filter(f).length;
  const head = `<p class="small" style="margin:0 0 6px">${l.length} việc · ✅ ${cnt(l, (j) => ["done", "late"].includes(xState(j)))} đã nộp · ⏳ ${cnt(l, (j) => ["todo", "soon"].includes(xState(j)))} chưa tới hạn · ⚠️ ${cnt(l, (j) => ["over", "missed"].includes(xState(j)))} quá hạn / bỏ lỡ${cnt(l, (j) => Number(j.rejects) > 0) ? ` · 🚫 ${cnt(l, (j) => Number(j.rejects) > 0)} báo cáo sai` : ""}</p>`;
  const row = (j) => { const x = xState(j), ty = typeOf(j.type_id); return `<div class="sr-job"><div class="row" style="gap:6px;flex-wrap:wrap"><span class="pill ${STATE[x][2]}">${STATE[x][0]} ${STATE[x][1]}</span><span class="tiny muted">${esc(ty?.icon || "📌")} ${esc(ty?.name || "Việc khác")}</span></div>
    <b>${esc(j.title || "")}</b><span class="tiny muted">${by.size > 1 ? "" : sn(j.staff_id) + " · "}hạn ${dd(new Date(Date.parse(j.due_at) + 7 * 36e5).toISOString().slice(0, 16).replace("T", " "))}${j.nph ? ` · ${j.nph}📷` : ""}${Number(j.rejects) ? " · 🚫 báo cáo sai" : ""}</span>${j.note && mgr ? `<span class="tiny">📝 ${esc(String(j.note).slice(0, 140))}</span>` : ""}</div>`; };
  const html = by.size > 1
    ? [...by.entries()].map(([sid, xs]) => `<details class="sr-grp" ${by.size <= 3 ? "open" : ""}><summary><b>${sn(sid)}</b> <span class="tiny muted">${xs.length} việc · ✅ ${cnt(xs, (j) => ["done", "late"].includes(xState(j)))} · ⚠️ ${cnt(xs, (j) => ["over", "missed"].includes(xState(j)))}</span></summary><div class="sr-jobs">${xs.slice(0, 40).map(row).join("")}</div></details>`).join("")
    : `<div class="sr-jobs">${l.slice(0, 60).map(row).join("")}</div>`;
  return { n: l.length, html: head + html };
}
// Việc lặp lại sẽ tự giao vào 1 ngày (dùng cho ngày tới chưa tạo việc)
function tplFor(p, tpl, existing) {
  if (!p.from || p.from !== p.to) return "";
  // mẫu việc lặp lại lưu siêu thị dạng "TGDD" / "TOPZONE" / "PG"
  const dnum = new Date(p.from + "T00:00:00Z").getUTCDay(), want = p.dept === "TGDĐ" ? "TGDD" : p.dept === "Topzone" ? "TOPZONE" : p.dept === "PG" ? "PG" : null;
  const titles = new Set(existing.map((j) => norm(j.title).replace(/^(↔ |nop bu )/, "")));
  const l = tpl.filter((t) => t.active !== false && (t.days === "daily" || (Array.isArray(t.days) && t.days.includes(dnum))))
    .filter((t) => !want || !Array.isArray(t.stores) || !t.stores.length || t.stores.some((c) => norm(c).replace(/\s/g, "") === want.toLowerCase()))
    .filter((t) => !titles.has(norm(t.t)));
  if (!l.length) return "";
  const who = { slots: "NV trong ca", at: "NV có ca lúc đó", all: "mọi NV", cleaning: "NV trực vệ sinh" };
  return card(`🔁 Việc lặp lại sẽ tự giao ${dow(p.from)} ${dm(p.from)}${want ? " · " + esc(p.dept) : ""}`, `<div class="sr-jobs">${l.map((t) => `<div class="sr-job"><b>${esc(t.t)}</b><span class="tiny muted">${(t.times || []).map((x) => x.hm).filter(Boolean).join(", ") || "trong ngày"} · ${esc(who[t.who] || "theo lịch ca")}</span></div>`).join("")}</div>`,
    "Tool tự tạo việc lặp lại trước tối đa 7 ngày, theo lịch ca của ngày đó — người nhận chính xác có khi lịch ca được lưu.");
}

// ---------- Kết quả chữ trên mọi bảng ----------
const SRC = { jobs: ["📋", "Công việc", (m) => (m ? "jobs" : "today")], tpl: ["🔁", "Việc lặp lại", () => "jobs"], tasks: ["📌", "Việc QL giao / triển khai", () => "cv"], ticker: ["📢", "Thông báo chữ chạy", () => "today"],
  item: ["🎯", "Môn thi đua của tool", () => "rules"], contest: ["🏁", "Thi đua siêu thị", () => "store"], flyer: ["📄", "Tờ rơi", () => "cv"], route: ["🗺️", "Tuyến tờ rơi", () => "cv"],
  zone: ["🧹", "Khu vệ sinh", () => "cv"], clean: ["🧹", "Đăng ký vệ sinh", () => "cv"], rs: ["🏃", "Roadshow", () => "cv"], pg: ["🗓️", "Lịch PG", () => "cv"], tiktok: ["🎬", "TikTok", () => "cv"],
  daily: ["📝", "Báo cáo ngày", (m) => (m ? "history" : "report")], extra: ["⭐", "Đề xuất sao", (m) => (m ? "duyet" : "report")], hot: ["🔥", "Thưởng nóng", (m) => (m ? "duyet" : "report")], stadj: ["⭐", "Điều chỉnh sao", () => "ranking"],
  commit: ["🎯", "Cam kết", () => "commit"], top1: ["🏆", "Trợ lý top 1", () => "top1"], bi: ["💰", "Doanh thu NV (BI)", () => "store"], bistore: ["💰", "Doanh thu siêu thị", () => "store"],
  viol: ["📄", "Biên bản", () => "cv"], fund: ["💵", "Quỹ", () => "cv"], link: ["🔗", "Link QL", () => "qlwork"], file: ["📎", "File QL", () => "qlwork"], advisor: ["🧠", "Cố vấn", () => "advisor"], agent: ["📥", "Chờ duyệt / Trợ lý vận hành", () => "duyet"] };
function hitLine(h) {
  const mgr = isManager(), who = h.staff ? (Array.isArray(h.staff) ? h.staff.map(sn).join(", ") : sn(h.staff)) : "";
  const meta = [who, h.d ? dd(h.d) : "", h.hm || ""].filter(Boolean).join(" · ");
  const ext = {
    tpl: () => `${h.days === "daily" ? "Mỗi ngày" : Array.isArray(h.days) ? h.days.map((x) => ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][x]).join(", ") : ""} ${(h.times || []).map((x) => x.hm).filter(Boolean).join(", ")}${h.active === false ? " · đã tắt" : ""}`,
    tasks: () => `${h.kind || ""}${h.st ? " · " + h.st : ""}`, ticker: () => (h.to ? `tới ${dm(h.to)}` : ""), item: () => `target ${money(h.target)}${h.store ? " · " + h.store : ""}${h.active === false ? " · tắt" : ""}`,
    contest: () => `${h.branch} · ${money(h.actual)} / ${money(h.target)} · tháng ${money(h.rate)}% · dự báo ${money(h.fc)}%`, flyer: () => `${h.camp ? h.camp + " · " : ""}${h.qty || 0} tờ · xong ${h.done || 0}`,
    route: () => `${h.qty || 0} tờ · ${h.people || 1} người${h.note ? " · " + h.note : ""}`, zone: () => `${h.dept || ""}${h.who ? " · " + h.who : ""}`, clean: () => (h.rep ? `✅ báo cáo ${h.rep}` : h.reg ? `đăng ký ${h.reg}` : ""),
    rs: () => `${h.km ? h.km + " km · " : ""}${h.rep ? "✅ đã báo cáo" : "chưa báo cáo"}${h.nph ? ` · ${h.nph}📷` : ""}`, tiktok: () => `${h.st || ""}${h.sub ? " · nộp " + dm(h.sub) : ""}${h.reward ? ` · ${h.reward}⭐` : ""}`,
    daily: () => `${money(h.actual)}${h.rate !== null && h.rate !== undefined ? ` · ${money(h.rate)}%` : ""}${h.star ? ` · ${h.star > 0 ? "+" : ""}${h.star}⭐` : ""}${h.st ? " · " + h.st : ""}`,
    extra: () => `${h.stars || 0}⭐ · ${h.st || ""}`, hot: () => `${h.stars || 0}⭐ · ${h.st || ""}${h.reason ? " · " + h.reason : ""}`, stadj: () => `${h.stars > 0 ? "+" : ""}${h.stars}⭐ · ${h.kind || ""}`,
    commit: () => `${h.st || ""}${h.now !== null && h.now !== undefined ? ` · ${money(h.now)}% → cam kết ${money(h.target)}%` : ""}${h.verdict ? " · " + h.verdict : ""}`,
    viol: () => `${h.points ? "−" + h.points : ""}${h.note ? " · " + h.note : ""}`, fund: () => `${h.kind === "chi" ? "−" : "+"}${money(h.amount)}đ${h.cat ? " · " + h.cat : ""}${h.person ? " · " + h.person : ""}`,
    link: () => `${h.grp ? h.grp + " · " : ""}${String(h.url || "").replace(/^https?:\/\//, "").slice(0, 50)}`, file: () => h.mime || "", agent: () => `${h.kind || ""} · ${h.st || ""}`,
    bi: () => `DT QĐ ${money(h.rev)} / ${money(h.target)} tr · ${money(h.pct)}%${h.rank ? ` · hạng ${h.rank}/${h.size || "?"}` : ""}${h.total ? ` · thi đua ${h.passed || 0}/${h.total}` : ""}`,
    bistore: () => `${h.ch === "AAR" ? "Topzone" : "TGDĐ"} · ${money(h.rev)} / ${money(h.target)} tr · ${money(h.pct)}% · dự kiến ${money(h.fc)} tr`,
  }[h.src];
  const title = h.t || (h.src === "bistore" ? "Doanh thu siêu thị" : h.src === "bi" ? `Thẻ BI · ${who}` : h.src === "advisor" ? `Báo cáo Cố vấn ${h.kind || ""}` : h.src === "top1" ? `Trợ lý top 1 · ${who}` : h.src === "clean" || h.src === "rs" || h.src === "tiktok" ? who : "");
  const url = h.url || h.map || h.link;
  return `<div class="sr-job" data-go="${esc(SRC[h.src]?.[2](mgr) || "")}"><b>${esc(String(title).slice(0, 160))}</b><span class="tiny muted">${esc(meta)}${ext ? (meta ? " · " : "") + esc(ext()) : ""}</span>${h.snip ? `<span class="tiny">${esc(h.snip)}</span>` : ""}${url ? `<a class="tiny" href="${esc(url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">🔗 mở</a>` : ""}</div>`;
}
function hitsHtml(hits, skip = []) {
  const by = new Map(); for (const h of hits) if (!skip.includes(h.src)) by.set(h.src, [...(by.get(h.src) || []), h]);
  if (!by.size) return "";
  return [...by.entries()].map(([src, l]) => card(`${SRC[src]?.[0] || "•"} ${SRC[src]?.[1] || src} <span class="tiny muted">· ${l.length}</span>`, `<div class="sr-jobs">${l.slice(0, 25).map(hitLine).join("")}</div>${l.length > 25 ? `<p class="tiny muted">Hiện 25 / ${l.length} — thêm chữ hoặc ngày để thu hẹp.</p>` : ""}`)).join("");
}
function quick(raw) {   // NV · chức năng khớp chữ gõ
  const q = norm(raw); if (q.length < 2) return "";
  const st = (STAFF || []).filter((s) => norm(s.name).includes(q) || s.id.includes(q) || norm(s.dept).includes(q)).slice(0, 12);
  const pages = getPages().filter((p) => norm(p.label).includes(q) || norm(p.id).includes(q));
  const feats = isManager() ? (FEATS || []).filter((f) => norm(f.t + " " + f.k + " " + f.w).includes(q)).slice(0, 6) : [];
  const parts = [];
  if (st.length) parts.push(card("👤 Nhân viên", `<div class="chips">${st.map((s) => `<button type="button" class="chip" data-sq="${esc(s.name)} tuần này">${esc(s.name)} <span class="tiny muted">${esc(s.dept)}</span></button>`).join("")}</div>`, "Bấm tên để xem lịch ca, lịch bận, việc tuần này"));
  if (pages.length || feats.length) parts.push(card("⚡ Chức năng", `<div class="chips">${pages.map((p) => `<button type="button" class="chip" data-go="${p.id}">${p.icon} ${esc(p.label)}</button>`).join("")}${feats.map((f) => `<button type="button" class="chip" data-go="${esc(f.go?.page || "")}" title="${esc(f.w)}">${esc(f.t.slice(0, 60))}</button>`).join("")}</div>`));
  return parts.join("");
}
function featCard(raw, p) {   // câu trùng tên chức năng (vd "xếp ca") → nút mở chức năng
  const nq = norm(raw);
  const fx = [...getPages().filter((pg) => norm(pg.label).length >= 3 && (nq === norm(pg.label) || nq.includes(norm(pg.label)))).map((pg) => ({ go: pg.id, l: `${pg.icon} ${pg.label}` })),
    ...(isManager() && nq.length >= 4 ? (FEATS || []).filter((f) => norm(f.t).startsWith(nq) || norm(f.w).includes(nq)).slice(0, 3).map((f) => ({ go: f.go?.page || "", l: f.t.slice(0, 50), w: f.w })) : [])].filter((x) => x.go);
  return fx.length && p.kind ? card("⚡ Mở chức năng", `<div class="chips">${fx.map((x) => `<button type="button" class="chip" data-go="${esc(x.go)}"${x.w ? ` title="${esc(x.w)}"` : ""}>${esc(x.l)}</button>`).join("")}</div>`) : "";
}
function understood(p) {   // dòng "tool hiểu là…" để người dùng biết vì sao ra kết quả này
  const K = { shift: "🗓️ lịch ca", busy: "🛌 lịch bận / OFF", perf: "⭐ đánh giá công việc", jobs: "📋 công việc", viol: "📄 biên bản", fund: "💵 quỹ", revenue: "💰 doanh thu", rs: "🏃 roadshow", flyer: "📄 tờ rơi",
    clean: "🧹 vệ sinh", tiktok: "🎬 TikTok", commit: "🎯 cam kết", star: "⭐ sao", ticker: "📢 thông báo", tpl: "🔁 việc lặp lại", qlwork: "🔗 link / file QL", daily: "📝 báo cáo ngày", contest: "🏁 thi đua", person: "👤 nhân viên" };
  const st = { open: "chưa nộp", done: "đã nộp", late: "nộp trễ", miss: "bỏ lỡ / quá hạn", wrong: "báo cáo sai" }[p.st];
  const ty = (S.jobTypes || []).filter((t) => p.types.includes(t.id)).map((t) => t.name).join(", ");
  const bits = [K[p.kind] || "🔎 tìm chữ", p.kind ? scopeTxt(p) : "", p.kind === "jobs" && ty ? "hạng mục " + ty : "", p.kind === "jobs" && st ? st : "", p.words.length ? `chữ “${p.words.join(" ")}”` : ""].filter(Boolean);
  return `<p class="tiny muted sr-und">Tool hiểu: ${esc(bits.join(" · "))}</p>`;
}

async function run(raw, box) {
  const my = ++seq;
  if (!norm(raw)) { box.innerHTML = hints(); return; }
  try {
    if (!STAFF) STAFF = (await rpc("search_q", { p_kind: "staff" })).rows || [];
    if (!S.jobTypes) { const { loadTypes } = await import("./jobs-common.js"); await loadTypes().catch(() => {}); }
    if (isManager() && !FEATS) FEATS = await import("./pages/admin-home.js").then((m) => m.FEATURES || []).catch(() => []);
  } catch (e) { box.innerHTML = `<div class="banner bad"><div>${esc(errMsg(e))}</div></div>`; return; }
  const p = parse(raw), mgr = isManager();
  box.innerHTML = `${understood(p)}<div class="empty"><div class="spinner" style="margin:0 auto 8px"></div>Đang tìm…</div>`;
  try {
    let html = "", skip = [];
    if (p.kind === "shift") { const [a, b, g] = await Promise.all([sq("shift", p), sq("busy", p), sa(p, ["pg"], { words: [], staff: null })]); html = card(`🗓️ Lịch ca · ${esc(scopeTxt(p))}`, shiftGrid(p, a.rows, b.rows, g), "Ca theo lịch ca đã lưu · PG: giờ làm theo lịch PG · ⏳ bận / 🛌 xin OFF theo Lịch bận"); }
    else if (p.kind === "busy") { const b = await sq("busy", p); html = card(`🛌 Lịch bận / OFF · ${esc(scopeTxt(p))}`, busyList(p, b.rows), "OFF ✅ đã duyệt · ⏳ chờ duyệt · ⛔ không duyệt"); }
    else if (p.kind === "perf") { const r = await sq("perf", p, p.ids); const t = { good: "⭐ Làm tốt nhất", late: "⏰ Hay nộp trễ", miss: "❌ Hay bỏ lỡ", wrong: "🚫 Báo cáo sai", bad: "📉 Cần cố gắng" }[p.sort || "good"]; html = card(`${t} · ${esc(scopeTxt(p))}`, await perfTable(p, r.rows, r), "Điểm việc: hàng ngày 1 · tuần 3 · tháng 5 · phát sinh 2 · trễ ×0.5 · bỏ lỡ 0 · báo cáo sai −50%"); }
    else if (p.kind === "jobs") {
      const [hits, tpl] = await Promise.all([sa(p, ["jobs"]), p.from && p.from === p.to && p.from > vnToday() ? sa(p, ["tpl"], { words: [], nodate: true, staff: null }) : []]);
      const jb = await jobsBlock(p, hits, mgr), jobsAll = hits.filter((h) => h.src === "jobs").map(toJob);
      html = card(`📋 Công việc · ${esc(scopeTxt(p))}`, jb.html) + tplFor(p, tpl, jobsAll); skip = ["jobs"];
    }
    else if (p.kind === "viol") { if (!mgr) html = card("📄 Biên bản", empty("Biên bản chỉ quản lý tìm được.")); else { const h = await sa(p, ["viol"]); html = hitsHtml(h) || card(`📄 Biên bản · ${esc(scopeTxt(p))}`, empty("Không có biên bản trong khoảng này.")); skip = ["viol"]; } }
    else if (p.kind === "fund") { if (!mgr) html = card("💵 Quỹ", empty("Quỹ chỉ quản lý tìm được.")); else { const h = await sa(p, ["fund"], { staff: null }); const tot = h.reduce((s, x) => s + (x.kind === "chi" ? -1 : 1) * Number(x.amount || 0), 0); html = card(`💵 Quỹ · ${esc(scopeTxt(p))}`, h.length ? `<p class="small">${h.length} khoản · chênh lệch thu − chi: <b>${money(tot)}đ</b></p><div class="sr-jobs">${h.slice(0, 40).map(hitLine).join("")}</div>` : empty("Không có khoản quỹ nào khớp.")); skip = ["fund"]; } }
    else if (p.kind === "revenue") { const h = await sa({ ...p, from: null, to: p.date ? p.to : null }, ["bi"], { words: [] }); const st = h.filter((x) => x.src === "bistore"), nv = h.filter((x) => x.src === "bi").sort((a, b) => Number(b.pct || 0) - Number(a.pct || 0));
      html = card("💰 Doanh thu siêu thị (ảnh BI mới nhất)", st.length ? `<div class="sr-jobs">${st.map(hitLine).join("")}</div>` : empty("Chưa có ảnh BI doanh thu siêu thị.")) + card(`💰 Doanh thu NV (thẻ BI) · ${esc(scopeTxt({ ...p, label: "mới nhất" }))}`, nv.length ? `<div class="sr-jobs">${nv.map(hitLine).join("")}</div>` : empty(mgr ? "Chưa có thẻ BI NV." : "Chưa có thẻ BI của bạn.")); skip = ["bi", "bistore"]; }
    else if (["rs", "clean", "tiktok", "flyer", "commit", "star", "ticker", "tpl", "qlwork", "daily"].includes(p.kind)) {
      const src = { rs: ["rs"], clean: ["clean", "zone"], tiktok: ["tiktok"], flyer: ["flyer"], commit: ["commit"], star: ["star"], ticker: ["ticker"], tpl: ["tpl"], qlwork: ["qlwork"], daily: ["daily"] }[p.kind];
      const nodate = ["ticker", "tpl", "qlwork"].includes(p.kind) && !p.date;
      const h = await sa(p, src, { nodate });
      html = hitsHtml(h) || card(esc(understood(p).replace(/<[^>]+>/g, "").replace("Tool hiểu: ", "")), empty("Không có dữ liệu khớp trong khoảng này."));
      skip = [...new Set(h.map((x) => x.src))];
    }
    else if (p.kind === "contest") { if (!CONTEST) CONTEST = (await sq("contest", p)).rows || []; const ws = p.words; let l = CONTEST.filter((r) => r.branch === "TỔNG"); if (ws.length) { const f = CONTEST.filter((r) => ws.every((w) => norm(r.name).includes(w))); if (f.length) l = f; }
      html = card("🏁 Thi đua siêu thị", l.length ? `<div class="sr-jobs">${l.slice(0, 40).map((r) => hitLine({ src: "contest", t: r.name, branch: r.branch, actual: r.actual, target: r.target, rate: r.rate, fc: r.forecast })).join("")}</div>` : empty("Chưa có số thi đua.")); skip = ["contest", "item"]; }
    else if (p.kind === "person") {
      const [a, b, r, g] = await Promise.all([sq("shift", p, p.ids), sq("busy", p, p.ids), sq("perf", { ...p, from: addDays(vnToday(), -29), to: vnToday() }, p.ids), sa(p, ["pg"], { words: [] })]);
      html = card(`🗓️ Lịch ca · ${esc(scopeTxt(p))}`, shiftGrid(p, a.rows, b.rows, g)) + card(`🛌 Lịch bận / OFF · ${esc(scopeTxt(p))}`, busyList(p, b.rows))
        + card(`⭐ Công việc · ${esc(p.ids.map((id) => shortName(nameOf(id))).join(", "))} · 30 ngày qua`, await perfTable({ ...p, sort: "good" }, r.rows, r));
    }
    // chữ còn lại → tìm trên mọi bảng (nguồn chưa hiện ở trên)
    if (p.words.length) {
      const all = await sa({ ...p, from: p.date ? p.from : null, to: p.date ? p.to : null }, null);
      const more = hitsHtml(all, skip);
      if (more) html += `<h4 class="sr-sec">🔎 Kết quả khác khớp “${esc(p.words.join(" "))}”</h4>` + more;
    }
    if (!p.kind) html = quick(raw) + html;
    if (!html) html = card("🔎 Chưa tìm thấy", empty("Không có dữ liệu khớp. Thử: “lịch PG tuần này”, “việc giao TGDĐ ngày 8 tháng 12”, “ai bận thứ 7”, “ai hay trễ”, “roadshow tuần sau”, “doanh thu”, “tờ rơi Hòa Khánh”."));
    html = understood(p) + featCard(raw, p) + html;
    if (my === seq) box.innerHTML = html;
  } catch (e) { if (my === seq) box.innerHTML = `${understood(p)}<div class="banner bad"><div>${esc(errMsg(e))}</div></div>`; }
}
function hints() {
  const H = ["lịch PG tuần này", "việc giao TGDĐ ngày 8 tháng 12", "ai bận thứ 7", "ai làm tốt tháng này", "ai hay trễ", "lịch của tôi tuần sau", "roadshow tuần sau", "doanh thu", "thông báo", "việc lặp lại vệ sinh"];
  if (isManager()) H.push("việc chưa nộp hôm nay", "việc hình ảnh trễ tuần này", "báo cáo sai tháng này", "biên bản tháng này", "quỹ tháng này", "link HRM");
  return `<p class="small muted" style="margin:4px 2px 8px">Gõ như nói chuyện — tool tự hiểu ngày, người, chủ đề và tìm chữ trên toàn bộ dữ liệu. Ví dụ:</p><div class="chips">${H.map((h) => `<button type="button" class="chip" data-sq="${esc(h)}">${esc(h)}</button>`).join("")}</div>
    <p class="tiny muted" style="margin-top:12px">${isManager() ? "Quản lý / chủ sở hữu tìm được tất cả." : "Bạn tìm được: lịch ca, lịch bận, roadshow, vệ sinh của mọi người · việc, báo cáo, sao, cam kết, TikTok của bạn · thông báo · môn thi đua · chức năng."}</p>`;
}

// D74: quản lý gõ tên là mở thẳng công cụ (hiện ngay, không chờ tìm dữ liệu)
function showTools(q) {
  const el = $("#srTools"); if (!el) return;
  const l = !isManager() ? [] : q.trim() ? matchTools(q).slice(0, 5) : recent().slice(0, 5);
  el.innerHTML = l.length ? `<h4>${q.trim() ? "🧰 Công cụ" : "🕘 Công cụ dùng gần đây"}</h4>${l.map(line).join("")}` : "";
}
export function openSearch(text = "") {
  let ov = $("#srOv");
  if (!ov) {
    ov = document.createElement("div"); ov.id = "srOv"; ov.className = "sr-ov";
    ov.innerHTML = `<div class="sr-box"><div class="sr-bar"><span>🔎</span><input id="srIn" type="search" enterkeyhint="search" autocomplete="off" placeholder="Tìm: việc TGDĐ ngày 8/12, lịch PG tuần này, ai hay trễ…"><button type="button" class="btn small ghost" id="srX" aria-label="Đóng">✕</button></div><div id="srTools" class="sr-tools"></div><div id="srRes" class="sr-res"></div></div>`;
    document.body.appendChild(ov);
    const inp = $("#srIn"), res = $("#srRes"); let tm = null;
    inp.addEventListener("input", () => { showTools(inp.value); clearTimeout(tm); tm = setTimeout(() => run(inp.value, res), 400); });
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { clearTimeout(tm); run(inp.value, res); } if (e.key === "Escape") close(); });
    const close = () => { ov.hidden = true; document.body.classList.remove("sr-lock"); };
    $("#srX").onclick = close;
    ov.addEventListener("click", (e) => {
      if (e.target === ov) return close();
      const tl = e.target.closest("[data-tool]"); if (tl) { close(); runTool(tl.dataset.tool, goFn); return; }
      const s = e.target.closest("[data-sq]"); if (s) { inp.value = s.dataset.sq; run(inp.value, res); return; }
      if (e.target.closest("a[href]")) return;
      const g = e.target.closest("[data-go]"); if (g && g.dataset.go) { close(); goFn(g.dataset.go); }
    });
  }
  ov.hidden = false; document.body.classList.add("sr-lock");
  const inp = $("#srIn"); inp.value = text || inp.value; inp.focus(); inp.select();
  showTools(inp.value);
  run(inp.value, $("#srRes"));
}
// pages: () => danh sách trang người dùng đang được mở · go: mở trang
export function initSearch(pages, go) {
  getPages = pages; goFn = go;
  const btn = $("#btnSearch"); if (btn && !btn.dataset.bound) { btn.dataset.bound = "1"; btn.onclick = () => openSearch(); }
  if (!document.body.dataset.srKey) {
    document.body.dataset.srKey = "1";
    document.addEventListener("keydown", (e) => { if ((e.key === "/" && !/input|textarea|select/i.test(document.activeElement?.tagName || "")) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) { e.preventDefault(); openSearch(); } });
  }
}
export const _resetSearchCache = () => { STAFF = null; CONTEST = null; };
export const _setStaffForTest = (l) => { STAFF = l; };
