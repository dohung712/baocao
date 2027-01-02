// D44c 📌 Việc quan trọng của QL (01/12/2026, chủ quản: "có deadline gì cho QL → copy paste vào Tele, thêm #quantrong → đưa vào trang
// Công việc và nhắc hằng ngày tới khi báo cáo xong").
//  • qlAddFromText: tin nhắn Telegram có #quantrong → 1 bài ql_posts (🔴 Gấp, remind = true, hạn đọc từ chữ: "hạn 5/12", "trước 17h ngày 8/12", "ngày 8 tháng 12"…)
//  • qlRemindTick (cron advisor 10 phút / lần): QL_REMIND_TIMES (mặc định 08:00, 15:00) gửi Telegram cho chủ quản (mỗi việc 1 nút ✅ Đã xong)
//    + thông báo đẩy cho QL; lượt 15:00 chỉ nhắc việc hạn hôm nay / quá hạn / ngày mai. Nhắc tới khi bấm ✅ (Telegram) hoặc ✅ ở trang 🗂️ Công việc.
//  • qlPostsSync: ghi "Triển khai công việc.html" vào thư mục Drive "Tool Báo Cáo / Công việc" (dùng chung cho trang Công việc + bot)
import { rest, vnParts, addDays } from "./common.ts";
import { drive } from "./drive.ts";
import { pushMany } from "./webpush.ts";
import { tgOn } from "./tg-on.ts";   // D175

const APP = "https://dohung712.github.io/baocao/v2/";
const priv = async (k: string) => (await rest("private_settings?select=value&key=eq." + k))[0]?.value as string | undefined;
const setting = async (k: string) => (await rest("settings?select=value&key=eq." + k))[0]?.value;
const saveSet = (key: string, value: unknown, by: string) => rest("settings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ key, value, updated_by: by, updated_at: new Date().toISOString() }) });
const escH = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const nv = (s: string) => String(s || "").replace(/Đ/g, "D").replace(/đ/g, "d").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const pad = (n: number) => String(n).padStart(2, "0");
export const QL_TAG = /#\s*quan[\s_-]*tr[oọ]ng\b/i;
export const PRIO_TXT: Record<number, string> = { 1: "🔴 Gấp", 2: "🟡 Quan trọng", 3: "⚪ Thường" };

// ---------- đọc hạn từ chữ ----------
// Ưu tiên ngày đứng gần chữ "hạn / deadline / trước / chậm nhất / hoàn thành"; giờ gần ngày đó (mặc định 17:00). Trả ISO (giờ VN) hoặc null.
export function parseDeadline(text: string, today = vnParts().date): string | null {
  const t = nv(text).replace(/\s+/g, " ");
  const y0 = Number(today.slice(0, 4)), m0 = Number(today.slice(5, 7));
  const cands: { i: number; d: string }[] = [];
  const mk = (d: number, m: number, y?: number) => { const yy = y ? (y < 100 ? 2000 + y : y) : (m < m0 - 6 ? y0 + 1 : y0); const s = `${yy}-${pad(m)}-${pad(d)}`; return d >= 1 && d <= 31 && m >= 1 && m <= 12 ? s : null; };
  for (const m of t.matchAll(/\b(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?\b/g)) { const d = mk(+m[1], +m[2], m[3] ? +m[3] : undefined); if (d) cands.push({ i: m.index!, d }); }
  for (const m of t.matchAll(/\bngay (\d{1,2}) thang (\d{1,2})(?: nam (\d{4}))?/g)) { const d = mk(+m[1], +m[2], m[3] ? +m[3] : undefined); if (d) cands.push({ i: m.index!, d }); }
  const rel: [RegExp, number][] = [[/\bhom nay\b/, 0], [/\b(ngay|sang|trua|chieu|toi|truoc) mai\b/, 1], [/\b(ngay mot|ngay kia)\b/, 2]];
  for (const [re, n] of rel) { const m = t.match(re); if (m) cands.push({ i: m.index!, d: addDays(today, n) }); }
  const wd: [RegExp, number][] = [[/\b(chu nhat|cn)\b/, 0], [/\b(thu 2|thu hai|t2)\b/, 1], [/\b(thu 3|thu ba|t3)\b/, 2], [/\b(thu 4|thu tu|t4)\b/, 3], [/\b(thu 5|thu nam|t5)\b/, 4], [/\b(thu 6|thu sau|t6)\b/, 5], [/\b(thu 7|thu bay|t7)\b/, 6]];
  const dow = new Date(today + "T00:00:00Z").getUTCDay();
  for (const [re, n] of wd) { const m = t.match(re); if (m) cands.push({ i: m.index!, d: addDays(today, ((n - dow + 7) % 7) || 7) }); }
  if (!cands.length) return null;
  const kw = [...t.matchAll(/\b(han|deadline|truoc|cham nhat|hoan thanh|nop|bao cao)\b/g)].map((m) => m.index!);
  const pick = kw.length ? cands.reduce((a, b) => (Math.min(...kw.map((k) => Math.abs(k - b.i))) < Math.min(...kw.map((k) => Math.abs(k - a.i))) ? b : a)) : cands[0];
  // giờ trong khoảng ±25 ký tự quanh ngày đã chọn
  const win = t.slice(Math.max(0, pick.i - 25), pick.i + 30);
  const hm = win.match(/\b(\d{1,2})\s*(?:h|g|gio|:)\s*(\d{2})?\b/);
  let h = 17, mi = 0;
  if (hm && +hm[1] < 24 && !(/[\/.-]/.test(win[hm.index! + hm[0].length] || ""))) { h = +hm[1]; mi = hm[2] ? +hm[2] : 0; if (/\bchieu|toi\b/.test(win) && h < 12) h += 12; }
  return new Date(`${pick.d}T${pad(h)}:${pad(mi)}:00+07:00`).toISOString();
}
const firstLine = (s: string) => String(s || "").split(/\n/).map((x) => x.trim()).find(Boolean) || "";
export const dlTxt = (iso: string | null) => { if (!iso) return ""; const v = vnParts(new Date(iso)); return `${v.hm} ${v.date.slice(8, 10)}/${v.date.slice(5, 7)}`; };
export function leftTxt(iso: string | null) {
  if (!iso) return "chưa có hạn";
  const d = vnParts(new Date(iso)).date, t = vnParts().date, n = Math.round((Date.parse(d) - Date.parse(t)) / 864e5);
  return Date.parse(iso) < Date.now() ? `⛔ QUÁ HẠN ${n < 0 ? -n + " ngày" : ""}`.trim() : n === 0 ? "🔥 hạn HÔM NAY" : n === 1 ? "⏰ hạn NGÀY MAI" : `còn ${n} ngày`;
}

// ---------- thêm từ Telegram ----------
export async function qlAddFromText(text: string, by: string) {
  const body = String(text || "").replace(QL_TAG, "").replace(/[ \t]+\n/g, "\n").trim();
  if (!body) throw new Error("Tin nhắn chỉ có #quantrong, chưa có nội dung việc.");
  const title = firstLine(body).replace(/^[^\p{L}\p{N}]+/u, "").slice(0, 90) || "Việc quan trọng";
  const deadline = parseDeadline(body);
  const minSort = (await rest("ql_posts?select=sort&done=eq.false&prio=eq.1&order=sort&limit=1"))[0]?.sort ?? 0;
  const row = (await rest("ql_posts", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({
    title, body, prio: 1, sort: Math.min(0, Number(minSort)) - 1, deadline, remind: true, src: "tg", created_by: by, updated_by: by }) }))[0];
  qlPostsSync(by).catch(() => {});
  return row;
}
export async function qlDone(id: number, by: string, done = true) {
  const r = await rest(`ql_posts?id=eq.${id}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ done, done_at: done ? new Date().toISOString() : null, done_by: done ? by : null, sort: 0, updated_by: by, updated_at: new Date().toISOString() }) });
  qlPostsSync(by).catch(() => {});
  return r[0];
}

// ---------- nhắc hằng ngày ----------
export async function tgSend(text: string, kb?: unknown) {
  const token = await priv("TELEGRAM_BOT_TOKEN");
  let ids: string[] = []; try { ids = (JSON.parse((await priv("TGBOT_ADMINS")) || "[]") as unknown[]).map(String); } catch { /* bỏ qua */ }
  if (!token || !ids.length) return 0;
  let n = 0;
  for (const chat of ids) {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: text.slice(0, 4000), disable_web_page_preview: true, ...(kb ? { reply_markup: kb } : {}) }) }).catch(() => null);
    if (r?.ok) n++;
  }
  return n;
}
export const doneKb = (posts: { id: number; title: string }[]) => ({ inline_keyboard: [...posts.slice(0, 8).map((p) => [{ text: `✅ Xong: ${String(p.title).slice(0, 40)}`, callback_data: `qd:${p.id}` }]), [{ text: "🗂️ Mở trang Công việc", url: APP + "#qlwork" }]] });
export async function qlRemindTick(cfg: Record<string, any>, force = false) {
  const vn = vnParts(), times: string[] = (Array.isArray(cfg.QL_REMIND_TIMES) && cfg.QL_REMIND_TIMES.length ? cfg.QL_REMIND_TIMES : ["08:00", "15:00"]).map(String).sort();
  const sent = (cfg.QL_REMIND_SENT && cfg.QL_REMIND_SENT.d === vn.date ? cfg.QL_REMIND_SENT.t : []) as string[];
  const due = force ? times[0] : times.filter((x) => x <= vn.hm && !sent.includes(x)).pop();
  if (!due) return null;
  if (!force) await saveSet("QL_REMIND_SENT", { d: vn.date, t: [...new Set([...sent, ...times.filter((x) => x <= vn.hm)])] }, "tu-dong");
  let posts: any[] = await rest("ql_posts?select=id,title,body,deadline,prio&remind=eq.true&done=eq.false&order=deadline.asc.nullslast,prio,sort&limit=30");
  const first = due === times[0];
  if (!first && !force) posts = posts.filter((p) => p.deadline && vnParts(new Date(p.deadline)).date <= addDays(vn.date, 1));   // lượt sau: chỉ việc gấp hạn
  if (!posts.length) return { due, n: 0 };
  const text = `📌 VIỆC QUAN TRỌNG CỦA QL — ${posts.length} việc chưa xong (${vn.hm} ${vn.date.slice(8, 10)}/${vn.date.slice(5, 7)})\n\n`
    + posts.map((p, i) => `${i + 1}. ${p.title}\n   ${p.deadline ? `Hạn ${dlTxt(p.deadline)} · ${leftTxt(p.deadline)}` : "Chưa có hạn"}`).join("\n")
    + `\n\nXong việc nào bấm ✅ việc đó (hoặc ✅ ở trang 🗂️ Công việc) — tool nhắc mỗi ngày tới khi báo xong.`;
  const tg = tgOn(cfg, "qlpost") ? await tgSend(text, doneKb(posts)) : 0;
  const mgr: any[] = await rest("memberships?select=staff_id&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null").catch(() => []);
  const over = posts.filter((p) => p.deadline && Date.parse(p.deadline) < Date.now()).length;
  const push = mgr.length ? await pushMany([...new Set(mgr.map((m) => m.staff_id))].map((sid) => ({ staff_id: sid, data: { title: `📌 ${posts.length} việc quan trọng chưa xong${over ? ` · ${over} quá hạn` : ""}`,
    body: posts.slice(0, 4).map((p) => `• ${p.title}${p.deadline ? ` (${leftTxt(p.deadline)})` : ""}`).join("\n"), url: APP + "#qlwork", tag: "ql-important", kind: "manual" } }))).catch(() => 0) : 0;
  return { due, n: posts.length, tg, push };
}

// ---------- Drive ----------
const qlPath = async () => { const p = await setting("QL_WORK_PATH"); return Array.isArray(p) && p.length ? p.map(String) : ["Tool Báo Cáo", "Công việc"]; };
export async function qlPostsSync(by: string) {
  const posts: any[] = await rest("ql_posts?select=title,body,images,prio,done,deadline,remind,updated_at&order=done,prio,sort,id");
  const vn = vnParts();
  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Triển khai công việc</title>
<style>body{font-family:system-ui,Arial,sans-serif;max-width:820px;margin:24px auto;padding:0 16px;color:#1f2937}h1{font-size:22px}.p{border:1px solid #e5e7eb;border-radius:12px;padding:12px 14px;margin:12px 0}.p.done{opacity:.55}.t{font-weight:700;font-size:16px}.b{white-space:pre-wrap;margin:8px 0;line-height:1.5}small{color:#6b7280}.dl{color:#b42318;font-weight:600}img{max-width:180px;max-height:180px;border-radius:8px;margin:4px 6px 0 0;border:1px solid #e5e7eb}</style></head><body>
<h1>📌 Triển khai công việc</h1><small>Cập nhật ${vn.hm} ${vn.date.split("-").reverse().join("/")} từ tool Thi đua (trang 🗂️ Công việc) · ${posts.length} bài · xếp theo ưu tiên</small>
${posts.map((x, i) => `<div class="p${x.done ? " done" : ""}"><div class="t">${i + 1}. ${escH(PRIO_TXT[x.prio] || "")} ${escH(x.title || "(không tiêu đề)")}${x.done ? " ✅" : ""}</div>${x.deadline ? `<div class="dl">⏰ Hạn ${escH(dlTxt(x.deadline))}${x.remind && !x.done ? " · 🔔 nhắc hằng ngày" : ""}</div>` : ""}<div class="b">${escH(x.body)}</div>${(x.images || []).map((f: any) => `<a href="${escH(f.url)}" target="_blank" rel="noopener"><img src="https://drive.google.com/thumbnail?id=${encodeURIComponent(f.file_id)}&sz=w400" alt="${escH(f.name)}"></a>`).join("")}</div>`).join("")}
</body></html>`;
  const data = btoa(Array.from(new TextEncoder().encode(html), (b) => String.fromCharCode(b)).join(""));
  const f = await drive({ action: "upload", path: await qlPath(), name: "Triển khai công việc.html", mime: "text/html", data });
  const old = await setting("QL_POSTS_FILE");
  if (old?.id && old.id !== f.id) await drive({ action: "delete", ids: [String(old.id)] }).catch(() => {});
  await saveSet("QL_POSTS_FILE", { id: f.id, url: f.url, at: new Date().toISOString(), n: posts.length }, by);
  return { id: f.id, url: f.url, n: posts.length };
}
