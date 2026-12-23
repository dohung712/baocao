// Kiểm thử D136:
//  • NV: việc hôm nay nằm ngay đầu trang, không phải bấm mở; việc trễ hôm qua ở trên cùng; thẻ chưa tới giờ ghi giờ mở; mở trang là đã xem
//  • ➕ Nộp ảnh công việc: việc chưa tới giờ mở thì báo giờ mở, không báo "không có việc"
//  • QL: Hôm nay có dòng việc đang trễ → tab Việc trễ (đang trễ / đã bỏ lỡ / nộp trễ), bấm Nhắc gửi đúng người; bảng gửi LINE có dòng việc chưa nộp từ hôm trước
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const PORT = process.env.PORT || 8790, OUT = process.env.OUT || "/tmp", errors = [], pushed = [];
const psql = (sql) => execFileSync("psql", ["-h", "/tmp", "-p", "5433", "-U", "postgres", "-d", process.env.TEST_DB || "t1", "-Atc", sql]).toString().trim();
const fake = readFileSync(new URL("./fake-supabase.js", import.meta.url), "utf8");
const IDS = "('lt1','lt2','lt3')", CLEAN = `delete from public.jobs where staff_id in ${IDS}; delete from public.memberships where email in ('lt1@x.vn','lt3@x.vn'); delete from public.staff where id in ${IDS}`;
psql(CLEAN);
psql(`insert into public.staff(id, name, dept) values ('lt1', 'Nguyễn Thị Lan', 'Topzone'), ('lt2', 'Trần Văn Minh', 'Topzone'), ('lt3', 'Lê Quỳnh Anh', 'TGDĐ');
  insert into public.memberships(email, role, staff_id, stores) values ('lt1@x.vn', 'employee', 'lt1', '{Topzone}'), ('lt3@x.vn', 'employee', 'lt3', '{TGDĐ}')`);
// hạn tính theo giờ hiện tại, riêng việc "hôm nay" ghim 23:58 để chạy giờ nào cũng đúng
const END = "public._vn_ts(public.vn_today(), '23:58')", ago = (h) => `public._vn_ts(public.vn_today(), '00:00') - interval '${h} hours'`;
const add = (s, t, due, o = {}) => psql(`insert into public.jobs(title, detail, staff_id, due_at, start_at, proof, photo_min, photo_max, links_min, created_by, combo, status, late_min, note, excused)
  values ('${t}', 'x', '${s}', ${due}, ${o.start || "null"}, 'photo', 1, 6, 0, 'x', ${o.k ? `'{"k":"${o.k}","m":"photo"}'` : "null"}, '${o.st || "todo"}', ${o.late || 0}, '${o.note || ""}', ${!!o.exc})`);
add("lt1", "Báo cáo tiktok", ago(1)); add("lt1", "Báo Cáo truyền thông", END, { k: "tt" }); add("lt1", "Chấm hình Ảnh", END, { k: "cuoi", start: "public._vn_ts(public.vn_today(), '23:57')" });
add("lt2", "CV Cuối Ca", ago(2), { k: "cuoi" }); add("lt2", "Tủ phone", ago(50), { st: "missed" }); add("lt2", "Việc đã báo lại", ago(50), { st: "missed", note: "Quá hạn lần 1 — đã báo lần 2, hạn 21:00" }); add("lt2", "Việc được miễn", ago(3), { exc: true });
add("lt2", "Nộp chậm", ago(4), { st: "done", late: 75 }); add("lt3", "Chỉ có việc cuối ca", END, { k: "cuoi", start: "public._vn_ts(public.vn_today(), '23:57')" });
let b;
async function open(email, vp) {
  const p = await (await b.newContext({ viewport: vp })).newPage();
  p.on("pageerror", (e) => { if (!/\.is is not a function/.test(e.message)) errors.push(e.message); });
  await p.route(/fonts\.(googleapis|gstatic)|tesseract/, (r) => r.abort());
  await p.route(/cdn\.jsdelivr\.net\/npm\/@supabase/, (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await p.route(/functions\/v1\//, (r) => { const d = JSON.parse(r.request().postData() || "{}"); if (d.mode === "send") pushed.push(d); return r.fulfill({ contentType: "application/json", body: '{"status":"success","message":"Đã gửi","items":[]}' }); });
  await p.goto(`http://localhost:${PORT}/v2/`); await p.fill("#lEmail", email); await p.fill("#lPass", "x"); await p.click("#fPass button[type=submit]");
  await p.waitForSelector("#app:not([hidden])", { timeout: 15000 }); return p;
}
const phone = { width: 390, height: 844 };
async function nv() {
  const p = await open("lt1@x.vn", phone); await p.waitForSelector(".ev .jb-card", { state: "visible", timeout: 10000 });
  assert.equal(await p.locator(".hn > section").first().getAttribute("data-k"), "viec", "việc nằm trên cùng");
  assert.match(await p.textContent(".ev"), /Đang trễ 1 việc, làm ngay/);
  assert.match(await p.locator(".ev .jb-card").first().textContent(), /Báo cáo tiktok.*Quá hạn/s);
  assert.ok((await p.locator(".ev .jb-card").first().boundingBox()).y < 400, "thấy ngay không cần cuộn");
  assert.match(await p.locator(".ev .jb-card", { hasText: "Cuối ca" }).first().textContent(), /mở 23:57/);
  await p.waitForTimeout(500); assert.equal(psql("select count(*) from public.jobs where staff_id = 'lt1' and seen_at is null"), "0", "mở trang là đã xem");
  await p.screenshot({ path: OUT + "/d136-nv.png" }); await p.context().close();
}
async function plus() {
  const p = await open("lt3@x.vn", phone); await p.waitForSelector(".ev .jb-card", { state: "visible", timeout: 10000 });
  const m = await import("node:timers/promises"); await m.setTimeout(300);
  await p.locator("#tabbar button", { hasText: "+" }).or(p.locator("[data-quick]")).or(p.locator("#btnQuick")).first().click(); await p.click(".e-quick [data-v=job]");
  await p.waitForFunction(() => /Chưa tới giờ nộp/.test(document.querySelector("#toast")?.textContent || ""), null, { timeout: 6000 });
  assert.match(await p.textContent("#toast"), /Cuối ca, mở lúc 23:57/); await p.context().close();
}
async function ql() {
  const p = await open("dohung712@gmail.com", phone); await p.waitForSelector(".hn-late:not([hidden])", { timeout: 10000 });
  assert.match(await p.textContent(".hn-late"), /việc nhân viên đang trễ.*Thị Lan 1/s); await p.screenshot({ path: OUT + "/d136-ql.png" });
  await p.waitForSelector("[data-board]"); await p.waitForTimeout(500); await p.click("[data-board]"); await p.waitForSelector("#jbTbl"); const tb = await p.textContent("#jbTbl");
  assert.match(tb, /Chưa nộp từ hôm trước: \d+ việc/); assert.match(tb, /Văn Minh: Cuối ca: CV Cuối Ca/); assert.doesNotMatch(tb, /được miễn/);
  await p.click(".modal [data-v=cancel]"); await p.waitForTimeout(400); await p.click(".hn-late");
  await p.waitForSelector(".lt-j", { timeout: 10000 }); assert.equal(await p.textContent("#jTabs .on"), "Việc trễ");
  const box = await p.locator(".lt > .hn-card").first().textContent(); assert.match(box, /Báo cáo tiktok/); assert.match(box, /còn nộp được tới/); assert.doesNotMatch(box, /Tủ phone|miễn|Truyền thông/);
  const miss = await p.locator('.lt [data-k="missed"]').textContent(); assert.match(miss, /Tủ phone.*đã khoá/s); assert.doesNotMatch(miss, /Việc đã báo lại/, "đã báo lần 2 thì không đếm 2 lần");
  assert.match(await p.locator('.lt [data-k="late"]').textContent(), /Nộp chậm.*nộp trễ 1 giờ 15 phút/s);
  await p.click('[data-nudge="lt1"]'); await p.waitForFunction(() => document.querySelector('[data-nudge="lt1"]')?.textContent === "Đã nhắc");
  assert.deepEqual(pushed.at(-1).ids, ["lt1"]); assert.equal(pushed.at(-1).jobs.length, 1); assert.match(pushed.at(-1).body, /Báo cáo tiktok/);
  await p.screenshot({ path: OUT + "/d136-tre.png" });
  await p.click("#jTabs [data-t=overview]"); await p.click("[data-golate]"); await p.waitForSelector(".lt-j"); await p.context().close();
}
try {
  b = await chromium.launch(); await Promise.all([nv(), plus(), ql()]);
  assert.deepEqual(errors, []); console.log("run22 OK");
} finally { await b?.close(); psql(CLEAN); }
