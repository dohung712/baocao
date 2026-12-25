// Kiểm thử D137 (Đánh giá Google), chạy cả trang thật với máy chủ giả trong bộ nhớ: không cần Postgres, không gọi mạng.
//   node supabase/tests/ui/run23.mjs     (CHANNEL=msedge khi máy chưa cài Chromium của Playwright, PW=<đường dẫn thư viện playwright>)
//  • Khách mở mã: ghi đúng mã + kênh rồi sang Google, máy chủ hỏng vẫn sang
//  • NV Topzone: mã QR riêng, ghi khách vừa đăng → chờ duyệt, xóa được; khách cũ mở đúng Zalo, chép đúng tin, bấm Đã nhắn thì hết khỏi danh sách. NV TGDĐ không thấy thẻ
//  • QL: duyệt đánh giá, thấy số lệch với map, in thẻ mã riêng, nhập số trên map, thấy cần bao nhiêu / ngày, dán khách cũ từ Excel, sửa cài đặt
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)(process.env.PW || "playwright");
const ROOT = fileURLToPath(new URL("../../../", import.meta.url)), OUT = process.env.OUT || "/tmp", errors = [], calls = [];
const TY = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".webmanifest": "application/json", ".png": "image/png" };
const srv = http.createServer((q, r) => { let f = join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (q.url.split("?")[0].endsWith("/")) f = join(f, "index.html"); if (!existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": TY[extname(f)] || "application/octet-stream" }); r.end(readFileSync(f)); });
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok)); const URL0 = `http://localhost:${srv.address().port}/v2/`;

const fake = (email) => `
const T = { memberships: [{ email: "${email}", role: "${email[0] === "q" ? "owner" : "employee"}", staff_id: "${email[0] === "q" ? "q1" : email.slice(0, 2)}", stores: [], active: true }],
  staff_stars: [{ id: "n1", name: "Nguyễn Minh Hiếu", dept: "Topzone" }, { id: "n2", name: "Lê Quỳnh Anh", dept: "TGDĐ" }, { id: "q1", name: "Quản Lý", dept: "Quản Lý" }],
  settings: [{ key: "GREVIEW", value: { on: true } }] };
class Q { constructor(t) { this.d = T[t] || []; return new Proxy(this, { get: (o, k, p) => k === "then" ? (ok) => Promise.resolve({ data: o.one ? o.d[0] ?? null : o.d, count: o.d.length, error: null }).then(ok) : (k === "maybeSingle" || k === "single") ? () => { o.one = true; return p; } : () => p }); } }
const ses = { access_token: "x", user: { email: "${email}" } };
export const createClient = () => ({ from: (t) => new Q(t), rpc: async (fn, a = {}) => { const r = await window.__rpc(fn, a); return r && r.__err ? { data: null, error: { message: r.__err } } : { data: r, error: null }; },
  auth: { getSession: async () => ({ data: { session: ses } }), getUser: async () => ({ data: { user: ses.user } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}) },
  storage: { from: () => ({ createSignedUrl: async () => ({ data: null }) }) }, channel: () => { const c = { on: () => c, subscribe: () => c }; return c; }, removeChannel() {} });`;

const stat = (total, today) => ({ goal: 1000, to: "2027-03-23", left: 91, total, rating: 4.3, low: today ? 2 : 0, at: today ? "2026-12-24" : "2026-12-23", today, gain: today ? total - 52 : null, prev: today ? "2026-12-23" : null, pace: today ? total - 52 : null, need: Math.round((1000 - total) / 9.1) / 10, fc: today ? total + (total - 52) * 91 : null });
const iso = (m) => new Date(Date.now() - m * 60000).toISOString();
const db = { hits: 3, ok: 4, old: 0, mine: [], cl: [{ id: 21, name: "Phạm <Hoa>", at: iso(30), st: "new", staff: "Nguyễn Minh Hiếu", hit: iso(40), dup: null }, { id: 22, name: "Đỗ Nam", at: iso(20), st: "new", staff: "Võ Thị Lan", hit: null, dup: "Nguyễn Minh Hiếu" }], st: stat(52, false), cfg: { on: true, goal: 1000, to: "2027-03-23", old: 8, place: "ChIJ58g7K_4ZQjERQXt-VF4cNzI" }, pool: { all: 0, left: 0, sent: 0, stop: 0 },
  custs: [{ id: 7, name: "Trần <Bình>", phone: "0901234567", item: "iPhone 17", bought: "2026-12-10" }, { id: 8, name: "", phone: "0912345678", item: "", bought: null }] };
const rpc = (fn, a) => {
  calls.push([fn, a]); const cnt = () => ({ code: "a7f2c", hits: db.hits, ok: db.ok, old: db.old, claims: db.mine });
  if (fn === "greview_mine") return db.tgdd ? { on: false } : { on: true, place: db.cfg.place, stat: db.st, custs: db.custs, ...cnt() };
  if (fn === "greview_claim") { if (/trùng/.test(a.p_name)) return { __err: "Bạn đã ghi khách trùng rồi." }; if (/lỗi/.test(a.p_name)) return { __err: "Mất mạng." }; db.mine = [{ id: 31 + db.mine.length, name: a.p_name, at: iso(0), st: "new" }, ...db.mine]; return cnt(); }
  if (fn === "my_lock") return null;   // không bị khoá
  if (fn === "report_form") return { items: [{ name: "Bảo hiểm", target: 1, bonus: 10, penalty: 5, streak: 0, noPen: false }], existing: [], total_star: 100, locked: false, after_cutoff: false, proposal: null };
  if (fn === "submit_daily_report" || fn === "preview_daily_report" || fn === "preview_report") return { status: "success", rows: [{ itemName: "Bảo hiểm", actual: 1, target: 1, rate: 100, starChange: 10, status: "Về số", compensation: "DUNG_SAO", streak: 1, needed: 5 }], day_change: 10, total_before: 100, old_day_change: 0, total_star: 110 };
  if (fn === "greview_claim_del") { db.mine = db.mine.filter((c) => c.id !== a.p_id); return cnt(); }
  if (fn === "greview_check") { db.cl.find((c) => c.id === a.p_id).st = a.p_st; return { status: "success" }; }
  if (fn === "greview_contact_save") { db.cfg = { ...db.cfg, who: a.p_name, tel: a.p_phone.replace(/\D/g, "") }; return db.cfg; }
  if (fn === "greview_old") { db.custs = db.custs.filter((c) => c.id !== a.p_id); if (a.p_st === "sent") db.old++; return { status: "success" }; }
  if (fn === "greview_board") { const l = [{ id: "n1", name: "Nguyễn Minh Hiếu", hits: 7, opened: 2, old: 8, ok: 2, wait: 1, no: 0, fast: 0 }, { id: "n3", name: "Võ Thị Lan", hits: 9, opened: 0, old: 0, ok: 0, wait: 1, no: 1, fast: 5 }, { id: "n4", name: "Hồ Ba", hits: 0, opened: 0, old: 0, ok: 0, wait: 0, no: 0, fast: 0, off: true }]; return { cfg: db.cfg, claims: db.cl, codes: [{ id: "n1", name: "Nguyễn Minh Hiếu", code: "a7f2c" }, { id: "n3", name: "Võ Thị Lan", code: "b1111" }], desk: 2, rec: { from: "2026-12-23", at: "2026-12-24", grew: db.st.total - 52, ok: db.cl.filter((c) => c.st === "ok").length, wait: 0 }, stat: db.st, today: l, yest: l, week: l, pool: db.pool, days: [] }; }
  if (fn === "greview_day_save") { db.st = stat(a.p_total, true); return db.st; }
  if (fn === "greview_import") { db.pool = { all: a.p_rows.length, left: a.p_rows.length, sent: 0, stop: 0 }; return { added: a.p_rows.length, dup: 0, bad: 0 }; }
  if (fn === "greview_cfg_save") { db.cfg = { ...db.cfg, old: a.p_old, to: a.p_to, goal: a.p_goal }; return db.cfg; }
  return [];
};
const b = await chromium.launch({ channel: process.env.CHANNEL || undefined });
async function open(email, w = 390) {
  const ctx = await b.newContext({ viewport: { width: w, height: 844 }, serviceWorkers: "block", permissions: ["clipboard-read", "clipboard-write"] }), p = await ctx.newPage();
  p.on("pageerror", (e) => { if (/greview|gr-|empGreview/i.test(e.stack || "")) errors.push(e.message); }); p.on("console", (m) => { if (/Đánh giá Google/.test(m.text())) errors.push(m.text()); });
  await ctx.exposeFunction("__rpc", rpc);
  await ctx.route((u) => u.hostname !== "localhost", (r) => /npm\/@supabase/.test(r.request().url()) ? r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: fake(email) }) : /functions\/v1/.test(r.request().url()) ? r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: '{"status":"success","items":[]}' }) : /zalo\.me/.test(r.request().url()) ? r.fulfill({ contentType: "text/html", body: "zalo" }) : r.abort());
  await p.goto(URL0 + "?full=1"); await p.waitForSelector("#app:not([hidden])", { timeout: 15000 }); return p;
}
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const shut = (p) => p.evaluate(() => { const m = document.querySelector("#modal"); if (m && !m.hidden) m.click(); });   // cửa sổ hướng dẫn tự hiện
try {
  let p = await open("n1@x.vn"); await p.waitForSelector("#empGreview:not([hidden]) .gr-tap", { timeout: 15000 }); await p.waitForTimeout(1800); await shut(p);
  const card = p.locator("#empGreview"); assert.match(await card.textContent(), /4 đánh giá đã duyệt/); assert.match(await card.textContent(), /Hôm nay 3 khách/); assert.doesNotMatch(await card.innerHTML(), /<bình>/i);
  await p.click('[data-gr="qr"]'); await p.waitForSelector(".gr-qr svg"); assert.match(await p.locator(".gr-qr").textContent(), /Cảm ơn anh\/chị đã ghé TopZone/, "có lời cảm ơn khách"); await p.waitForTimeout(400); await p.screenshot({ path: OUT + "/d137-qr.png" });
  db.hits = 5; await p.click('.gr-qr [data-v="cancel"]'); await p.waitForFunction(() => /Hôm nay 5 khách/.test(document.querySelector("#empGreview").textContent));
  await p.click('[data-gr="claim"]'); await p.waitForTimeout(150); await p.fill('#modalBody [name="name"]', "Tạ <Lý>"); await p.click('#modalBody [data-v="submit"]'); await p.waitForFunction(() => /Tạ <Lý>.*Chờ quản lý xem/.test(document.querySelector("#empGreview").textContent));
  await p.click('[data-gr="claim"]'); await p.waitForTimeout(150); await p.fill('#modalBody [name="name"]', "trùng"); await p.click('#modalBody [data-v="submit"]'); await p.waitForFunction(() => /đã ghi khách/.test(document.querySelector("#toast").textContent));
  await p.click(".gr-old summary"); const [z] = await Promise.all([p.waitForEvent("popup"), p.click('[data-id="7"] [data-old="open"]')]); await z.waitForURL(/zalo\.me\/0901234567/); await z.close();
  await p.waitForSelector('[data-id="7"] [data-old="sent"]'); await p.bringToFront(); const clip = await p.evaluate(() => navigator.clipboard.readText()); assert.match(clip, /anh\/chị Trần <Bình>, em Hiếu ở siêu thị TopZone và Thế Giới Di Động 351/); assert.match(clip, /\/g\/\?a7f2c-o/);
  await card.scrollIntoViewIfNeeded(); await p.screenshot({ path: OUT + "/d137-nv.png" }); assert.ok((await wide(p)) <= 0, "không tràn ngang");
  await p.click('[data-id="7"] [data-old="sent"]'); await p.waitForFunction(() => !document.querySelector('[data-id="7"]')); assert.deepEqual(calls.filter((c) => c[0] === "greview_old").at(-1)[1], { p_id: 7, p_st: "sent" }); assert.ok(await p.locator(".gr-old").evaluate((d) => d.open), "danh sách vẫn mở");
  await p.click('[data-gr="del"]'); await p.waitForFunction(() => !/Tạ/.test(document.querySelector("#empGreview").textContent)); await p.context().close();
  for (const dead of [false, true]) {   // trang khách mở từ mã QR
    const c = await b.newContext({ viewport: { width: 390, height: 700 } }), g = await c.newPage(), sent = []; await c.route((u) => u.hostname !== "localhost", (r) => { const u = r.request().url(); if (/functions\/v1\/greview/.test(u)) { sent.push(r.request().postData()); return dead ? r.abort() : r.fulfill({ status: 204 }); } return r.fulfill({ contentType: "text/html", body: "google" }); });
    const G0 = URL0.replace("/v2/", "/g/"); await g.goto(G0 + "?a7f2c-s&zarsrc=1").catch(() => {}); await g.waitForURL(/google\.com\/local\/writereview\?placeid=ChIJ58g7K_4ZQjERQXt-VF4cNzI/); await g.goto(G0 + "?quay-b").catch(() => {}); await g.waitForURL(/google\.com/); await g.waitForTimeout(200);
    const [x, y] = sent.map((s) => JSON.parse(s)); assert.deepEqual([x.c, x.h, y.c, y.h], ["a7f2c", "s", "quay", "b"]); assert.match(x.v, /^[a-z0-9]{20}$/); assert.equal(x.v, y.v, "cùng máy thì cùng mã máy");
    sent.length = 0; await g.goto(G0).catch(() => {}); await g.waitForURL(/google\.com/); assert.equal(sent.length, 0, "không có mã thì không ghi"); await c.close();
  }

  // D155: ghi tên khách trong báo cáo cuối ngày, gửi cùng báo cáo; tên trùng bỏ qua, tên lỗi giữ lại trong ô và không chặn báo cáo
  db.mine = []; p = await open("n1@x.vn"); await p.waitForTimeout(1500); await shut(p); await p.evaluate(() => { location.hash = "#report"; }); await p.waitForSelector("#grRep .gr-rep textarea", { timeout: 15000 });
  await p.fill("#grRep textarea", "1. Lê  <Mai>\n\nlê <mai>\n- Võ Tâm\ntrùng khách\nlỗi mạng"); await p.fill("#xRev", "5"); await p.locator("#grRep").scrollIntoViewIfNeeded(); await p.waitForTimeout(300); await p.screenshot({ path: OUT + "/d155-bc.png" }); assert.ok((await wide(p)) <= 0, "báo cáo không tràn ngang");
  const b4 = calls.length; if (await p.$("[data-ld=n]")) await p.fill("[data-ld=n]", "0"); await p.click("#btnSend"); await p.waitForFunction(() => /Đã gửi báo cáo/.test(document.querySelector("#modalBody")?.textContent || ""), null, { timeout: 15000 });
  const sentC = calls.slice(b4); assert.deepEqual(sentC.filter((c) => c[0] === "greview_claim").map((c) => c[1].p_name), ["Lê <Mai>", "Võ Tâm", "trùng khách", "lỗi mạng"]); assert.equal(sentC.filter((c) => c[0] === "submit_daily_report").length, 1, "tên lỗi không chặn báo cáo");
  assert.match(await p.locator("#modalBody pre").textContent(), /Khách đánh giá Google: 2/); assert.ok(sentC.findIndex((c) => c[0] === "greview_claim") < sentC.findIndex((c) => c[0] === "submit_daily_report"));
  db.keep = await p.evaluate(() => document.querySelector("#grRep textarea")?.value); await p.click('#modalBody [data-v="ok"]'); await p.waitForTimeout(800); assert.match(await p.locator("#grRep").textContent(), /đã ghi 2 khách/); assert.doesNotMatch(await p.innerHTML("#grRep"), /<mai>/i); assert.equal(await p.inputValue("#grRep textarea"), "lỗi mạng", "giữ tên lỗi sau khi gửi");
  await p.locator("#grRep").scrollIntoViewIfNeeded(); await p.waitForTimeout(300); await p.screenshot({ path: OUT + "/d155-xong.png" }); await p.click("[data-grd]"); await p.waitForFunction(() => /đã ghi 1 khách/.test(document.querySelector("#grRep").textContent)); await p.context().close(); db.mine = [];

  const before = calls.length; db.tgdd = true; p = await open("n2@x.vn"); await p.waitForSelector("#empGreview", { state: "attached", timeout: 15000 }); await p.waitForTimeout(500); assert.ok(calls.slice(before).some((c) => c[0] === "greview_mine")); assert.ok(await p.locator("#empGreview").isHidden(), "TGDĐ không thấy thẻ"); await p.context().close();

  p = await open("q1@x.vn"); await p.waitForSelector('[data-k="greview"]:not([hidden]) .gr-day', { timeout: 15000 }); await p.waitForTimeout(1800); await shut(p); const m = p.locator('[data-k="greview"]');
  assert.match(await m.textContent(), /Cần 10,4 đánh giá mỗi ngày/); await p.fill('.gr-day [name="total"]', "abc"); await p.click('[data-grm="save"]'); await p.waitForFunction(() => /Nhập tổng số/.test(document.querySelector("#toast").textContent)); assert.ok(!calls.some((c) => c[0] === "greview_day_save"));
  await p.fill('.gr-day [name="total"]', "64"); await p.fill('.gr-day [name="rating"]', "4,4"); await p.fill('.gr-day [name="low"]', "2"); await p.click('[data-grm="save"]'); await p.waitForFunction(() => !document.querySelector(".gr-day") && /64/.test(document.querySelector(".gr-top").textContent));
  assert.deepEqual(calls.filter((c) => c[0] === "greview_day_save").at(-1)[1], { p_total: 64, p_rating: 4.4, p_low: 2 }); assert.match(await m.textContent(), /2 đánh giá 1–3 sao mới/); assert.match(await m.textContent(), /7 khách mở mã, báo nhắn 8 khách cũ, 2 khách mở link/); assert.match(await m.textContent(), /5 lượt mở dồn dập/); assert.match(await m.textContent(), /Hồ Banghỉ/);
  assert.match(await m.textContent(), /2 đánh giá chờ duyệt/); assert.match(await m.textContent(), /không có khách nào mở mã/); assert.match(await m.textContent(), /Nguyễn Minh Hiếu|Minh Hiếu/); assert.doesNotMatch(await m.innerHTML(), /<hoa>/i);
  await m.screenshot({ path: OUT + "/d138-duyet.png" }); await p.click('[data-grm="ok"][data-id="21"]'); await p.waitForFunction(() => /1 đánh giá chờ duyệt/.test(document.querySelector('[data-k="greview"]').textContent)); assert.match(await m.textContent(), /map tăng 12. Đã duyệt 1 của nhân viên. Còn 11 chưa rõ/);
  await p.click('[data-grm="no"][data-id="22"]'); await p.waitForFunction(() => /Không có đánh giá nào chờ duyệt/.test(document.querySelector('[data-k="greview"]').textContent)); await p.click(".gr-did summary"); await p.click('[data-grm="new"][data-id="22"]'); await p.waitForFunction(() => /1 đánh giá chờ duyệt/.test(document.querySelector('[data-k="greview"]').textContent));
  await p.click('[data-grm="print"]'); await p.waitForTimeout(150); await p.fill('#modalBody [name="who2"]', "An"); await p.fill('#modalBody [name="tel"]', "0901 234 567"); const [w] = await Promise.all([p.waitForEvent("popup"), p.click('#modalBody [data-v="submit"]')]);
  await w.waitForSelector(".w9 .v"); assert.equal(await w.locator(".v").count(), 2); assert.match(await w.textContent("body"), /0901 234 567/); assert.match(await w.textContent("body"), /Mã của/); assert.equal(await w.locator(".v .t svg").count(), 4); await w.close(); await p.bringToFront();
  await p.click('[data-grm="import"]'); await p.fill("#modalBody textarea", "Nguyễn A\t901234567\tiPhone 17\t1/12/2026\nTrần B\t0912345678\nsai\t12"); assert.match(await p.textContent("#grPrev"), /2 khách đọc được, bỏ qua 1 dòng/);
  await p.click('#modalBody [data-v="submit"]'); assert.ok(!calls.some((c) => c[0] === "greview_import"), "chưa tick đồng ý thì không nạp"); await p.screenshot({ path: OUT + "/d137-nap.png" });
  await p.check('#modalBody [name="agree"]'); await p.click('#modalBody [data-v="submit"]'); await p.waitForFunction(() => /còn 2\/2 chưa nhắn/.test(document.querySelector('[data-k="greview"]').textContent));
  await p.click('[data-grm="cfg"]'); await p.waitForTimeout(150); await p.fill('#modalBody [name="old"]', "5"); await p.click('#modalBody [data-v="submit"]'); await p.waitForTimeout(300); assert.deepEqual(calls.filter((c) => c[0] === "greview_cfg_save").at(-1)[1], { p_old: 5, p_to: "2027-03-23", p_goal: 1000 });
  await m.evaluate((e) => e.scrollIntoView({ block: "center" })); await p.waitForTimeout(300); await m.screenshot({ path: OUT + "/d137-ql.png" }); assert.ok((await wide(p)) <= 0); await p.context().close();
  assert.deepEqual(errors, []); console.log("run23 OK");
} finally { await b.close(); srv.close(); }
