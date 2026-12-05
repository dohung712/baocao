// D82 📥 Nhập việc từ nội dung dán / file: chuẩn hoá kết quả AI, bộ đọc dự phòng theo ngày giờ, link Google Calendar. Không đụng DOM (test bằng node).
import { GROUPS, STORES, repeatText } from "./lib-plan.js";

const pad = (n) => String(n).padStart(2, "0");
const addDays = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export function isDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ""))) return false;
  const x = new Date(s + "T00:00:00Z"); return !isNaN(x) && x.toISOString().slice(0, 10) === s;
}
const isHm = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s || ""));
const norm = (s) => String(s || "").toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const str = (v, n) => String(v ?? "").trim().slice(0, n);

// Kết quả đọc (AI hoặc dự phòng) → bản nháp an toàn để QL xem trước
export function cleanItems(raw, today, existing = []) {
  const seen = new Set(existing.map((x) => `${norm(x.title)}|${x.repeat === "once" ? x.due_date || "" : x.repeat}`));
  const out = [];
  for (const r of Array.isArray(raw) ? raw.slice(0, 80) : []) {
    const title = str(r?.title, 200); if (!title) continue;
    const info = r.kind === "info";
    let repeat = !info && ["daily", "weekly"].includes(r.repeat) ? r.repeat : "once";
    const dows = repeat === "weekly" ? [...new Set((Array.isArray(r.dows) ? r.dows : []).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort() : [];
    if (repeat === "weekly" && !dows.length) repeat = "once";
    const due = !info && isDate(r.due_date) ? r.due_date : null;
    const start = !info && repeat !== "once" ? (isDate(r.start_date) && r.start_date > today ? r.start_date : today) : null;
    const link = str(r.link, 500), prio = [1, 2, 3].includes(Number(r.prio)) ? Number(r.prio) : 2;
    const it = { kind: info ? "info" : "task", grp: GROUPS.some((g) => g[0] === r.grp) ? r.grp : "vh", title, detail: str(r.detail, 4000), pic: str(r.pic, 80), store: STORES.includes(String(r.store)) ? String(r.store) : "",
      repeat, dows, start_date: start, due_date: due, due_hm: isHm(r.due_hm) ? r.due_hm : "17:00", prio, remind: !info, link: /^https?:\/\/\S+$/i.test(link) ? link : "" };
    const key = `${norm(title)}|${repeat === "once" ? due || "" : repeat}`;
    const dup = seen.has(key); seen.add(key);
    const note = dup ? "Trùng việc đã có" : !info && repeat === "once" && !due ? "Chưa có ngày hạn" : !info && due && due < today ? "Hạn đã qua" : "";
    out.push({ ...it, note, pick: !note });
  }
  return out;
}

// ---------- bộ đọc dự phòng (khi AI hết lượt): mỗi dòng có ngày hoặc chu kỳ → 1 việc ----------
const DAY = { "2": 1, "3": 2, "4": 3, "5": 4, "6": 5, "7": 6 };
function fullDate(d, m, y, today) {
  let year = y ? Number(y.length === 2 ? "20" + y : y) : Number(today.slice(0, 4));
  if (!y && Number(today.slice(5, 7)) - Number(m) > 6) year++;
  const s = `${year}-${pad(m)}-${pad(d)}`; return isDate(s) ? s : null;
}
export function parseText(text, today) {
  const out = [];
  for (const line of String(text || "").split(/\r?\n/)) {
    let s = line.replace(/^[\s\-–•*+>·]+|^\s*\d{1,2}[.)]\s+/g, "").trim();
    if (s.length < 8) continue;
    const low = s.toLowerCase().normalize("NFC");
    const range = low.match(/(?<![\d/])(\d{1,2})(?:\/(\d{1,2}))?\s*(?:-|–|đến)\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?!\d)/);
    const one = low.match(/(?<![\d/,.])(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\d/])/);
    const time = low.match(/(?<![\d/,.])([01]?\d|2[0-3])\s*(?:h|giờ|:(?=\d{2}))\s*([0-5]\d)?(?![\p{L}\d])/u);
    const daily = /hằng ngày|hàng ngày|mỗi ngày/.test(low);
    const weekly = /hằng tuần|hàng tuần|mỗi tuần/.test(low);
    const dows = weekly ? [...new Set([...low.matchAll(/(?:thứ\s*|(?<![\p{L}])t)([2-7])(?!\d)/gu)].map((m) => DAY[m[1]]).concat(/chủ nhật|(?<![\p{L}])cn(?![\p{L}])/u.test(low) ? [0] : []))] : [];
    let from = null, due = null;
    if (range) { due = fullDate(range[3], range[4], range[5], today); from = fullDate(range[1], range[2] || range[4], range[5], today); }
    else if (one) due = fullDate(one[1], one[2], one[3], today);
    const repeat = daily || (range && from && due && from < due) ? "daily" : dows.length ? "weekly" : "once";
    if (repeat === "once" && !due) continue;
    out.push({ kind: "task", grp: /tuyển/.test(low) ? "td" : /báo cáo|bcnb|cập nhật/.test(low) ? "bc" : /khuyến mãi|ctkm|sự kiện|12\/12|noel|tết|lương/.test(low) ? "ch" : /trưng bày|bãi xe|phướn|bảng giá/.test(low) ? "cung" : "vh",
      title: s.slice(0, 200), detail: "", store: /10341/.test(s) && !/933/.test(s) ? "10341" : /933/.test(s) && !/10341/.test(s) ? "933" : "",
      repeat, dows, start_date: from, due_date: due, due_hm: time ? `${pad(time[1])}:${time[2] || "00"}` : "17:00", prio: /gấp|deadline|dealine|hạn chót|bắt buộc/.test(low) ? 1 : 2 });
  }
  return out;
}

// ---------- Google Calendar: link thêm 1 việc (không cần cài đặt) ----------
export function gcalUrl(it, today, emails = []) {
  const first = () => { if (it.repeat === "once") return it.due_date; let d = it.start_date && it.start_date > today ? it.start_date : today;
    for (let i = 0; i < 8; i++, d = addDays(d, 1)) if (it.repeat === "daily" || (it.dows || []).includes(new Date(d + "T00:00:00Z").getUTCDay())) return d; return d; };
  const d = first(); if (!d) return "";
  const end = Date.parse(`${d}T${it.due_hm || "17:00"}:00Z`), f = (t) => new Date(t).toISOString().replace(/[-:]/g, "").slice(0, 15);
  const q = new URLSearchParams({ action: "TEMPLATE", text: `${it.prio === 1 ? "🔴 " : "⏰ "}${it.title}${it.store ? ` [${it.store}]` : ""}`, dates: `${f(end - 30 * 60000)}/${f(end)}`, ctz: "Asia/Ho_Chi_Minh",
    details: [`Hạn: ${repeatText(it)}`, it.detail, it.link].filter(Boolean).join("\n").slice(0, 900) });
  if (it.repeat !== "once") {
    const by = it.repeat === "weekly" ? `;BYDAY=${(it.dows || []).map((n) => ["SU", "MO", "TU", "WE", "TH", "FR", "SA"][n]).join(",")}` : "";
    q.set("recur", `RRULE:FREQ=${it.repeat === "daily" ? "DAILY" : "WEEKLY"}${by}${it.due_date ? `;UNTIL=${it.due_date.replace(/-/g, "")}T165959Z` : ""}`);
  }
  if (emails.length) q.set("add", emails.join(","));
  return "https://calendar.google.com/calendar/render?" + q.toString();
}
export const parseEmails = (s) => [...new Set(String(s || "").toLowerCase().split(/[\s,;]+/).filter((e) => /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(e)))].slice(0, 20);

// ---------- Google Apps Script: chạy trong tài khoản Google của quản lý, kéo kế hoạch về Google Calendar + gửi Gmail ----------
export function gasScript(fnUrl, token) {
  return `// Kế hoạch quản lý → Google Calendar + Gmail. Chạy 1 lần hàm caiDat.
// KHÔNG chia sẻ đoạn mã này: bên trong có mã riêng để đọc kế hoạch.
const URL_ = ${JSON.stringify(fnUrl)};
const TOKEN = ${JSON.stringify(token)};
const TEN_LICH = 'Kế hoạch quản lý';
const TZ = 'Asia/Ho_Chi_Minh';

function caiDat() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dongBo').timeBased().everyMinutes(15).create();
  dongBo();
}

function goCaiDat() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
}

function dongBo() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const r = UrlFetchApp.fetch(URL_, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ mode: 'plan_feed', token: TOKEN }) });
    const data = JSON.parse(r.getContentText());
    if (data.status !== 'success') throw new Error(data.message);
    const cal = lich();
    dongBoLich(cal, data);
    guiThu(data);
  } finally { lock.releaseLock(); }
}

function lich() {
  const co = CalendarApp.getOwnedCalendarsByName(TEN_LICH);
  return co.length ? co[0] : CalendarApp.createCalendar(TEN_LICH, { timeZone: TZ });
}

function dongBoLich(cal, data) {
  const now = new Date();
  const cu = {};
  cal.getEvents(new Date(now.getTime() - 3 * 864e5), new Date(now.getTime() + 23 * 864e5)).forEach(function (e) {
    const k = e.getTag('kh');
    if (k) cu[k] = e;
  });
  const batDau = Date.now();
  data.events.forEach(function (x) {
    const e = cu[x.key];
    delete cu[x.key];
    if (Date.now() - batDau > 280000) return;   // còn lại làm ở lượt sau
    const khach = x.once ? data.emails.join(',') : '';
    const dau = JSON.stringify([x.title, x.start, x.end, x.detail, x.done, x.prio, khach]);
    if (e && e.getTag('dau') === dau) return;
    if (e) e.deleteEvent();
    const moi = x.once && x.prio === 1 && !x.done;
    const ev = cal.createEvent(x.title, new Date(x.start), new Date(x.end), { description: x.detail, guests: khach, sendInvites: moi && !!khach && !e });
    ev.setTag('kh', x.key);
    ev.setTag('dau', dau);
    ev.removeAllReminders();
    if (!x.done) {
      ev.addPopupReminder(30);
      ev.addPopupReminder(120);
      if (x.once) ev.addPopupReminder(1440);
      if (x.prio === 1) ev.addEmailReminder(120);
    }
    Utilities.sleep(150);
  });
  Object.keys(cu).forEach(function (k) {
    if (cu[k].getStartTime() > new Date(now.getTime() - 864e5)) cu[k].deleteEvent();
  });
}

// Gmail nhắc thêm: bản tin mỗi sáng + báo ngay khi có việc mới
function guiThu(data) {
  if (!data.emails.length) return;
  const nho = PropertiesService.getScriptProperties();
  const to = data.emails.join(',');
  const gio = Number(Utilities.formatDate(new Date(), TZ, 'H'));
  if (gio >= 7 && gio < 12 && nho.getProperty('sang') !== data.today && data.digest) {
    MailApp.sendEmail(to, '🎯 Kế hoạch quản lý ' + data.today, data.digest);
    nho.setProperty('sang', data.today);
  }
  const daBiet = nho.getProperty('moiNhat');
  const moiNhat = data.news.reduce(function (a, x) { return Math.max(a, x.id); }, Number(daBiet || 0));
  if (daBiet !== null) {
    const moi = data.news.filter(function (x) { return x.id > Number(daBiet); });
    if (moi.length) MailApp.sendEmail(to, '🆕 Có ' + moi.length + ' việc mới trong kế hoạch', moi.map(function (x) { return '• ' + x.line; }).join('\\n') + '\\n\\n' + data.app);
  }
  nho.setProperty('moiNhat', String(moiNhat));
}
`;
}
