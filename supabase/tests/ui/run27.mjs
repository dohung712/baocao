// Kiểm thử D153: chưa đăng ký lịch vệ sinh thì khoá màn hình, chọn ngày là mở; quản lý không bị khoá; nộp ảnh ở Lịch vệ sinh đủ 4 ảnh có tên khu vực, chọn được ảnh có sẵn
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const psql = (sql) => execFileSync("psql", ["-h", "/tmp", "-p", "5433", "-U", "postgres", "-d", process.env.TEST_DB || "t1", "-Atc", sql]).toString().trim();
const fake = readFileSync(new URL("./fake-supabase.js", import.meta.url), "utf8"), OUT = process.env.OUT || "/tmp", errors = [];
const CLEAN = "delete from public.jobs where staff_id = 'r27a'; delete from public.cleaning where staff_id = 'r27a'; delete from public.memberships where email like 'r27%'; delete from public.staff where id like 'r27%'";
psql(CLEAN); psql(`delete from public.cleaning where clean_date >= public.vn_today()`);
psql(`insert into public.staff(id, name, dept) values ('r27a', 'Nguyễn Văn Zét', 'TGDĐ'); insert into public.memberships(email, role, staff_id, stores) values ('r27a@x.vn', 'employee', 'r27a', '{TGDĐ}');
  insert into public.jobs(title, staff_id, due_at, src, proof, created_by, combo) select '🧹 Đăng ký lịch vệ sinh', 'r27a', now() + interval '1 day', 'clreg:x' || g || ':r27a:' || (select coalesce(max(id), 0) from public.cleaning), 'none', 'x', '{"k":"nhac"}' from generate_series(1, 2) g`);
let b;
async function open(email, w, hash = "today") {
  const ctx = await b.newContext({ viewport: { width: w, height: 800 }, serviceWorkers: "block" }), p = await ctx.newPage();
  p.on("pageerror", (e) => { if (!/\.is is not a function/.test(e.message)) errors.push(e.message); });
  await p.route(/fonts\.(googleapis|gstatic)|tesseract/, (r) => r.abort()); await p.route(/cdn\.jsdelivr\.net\/npm\/@supabase/, (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await p.route(/functions\/v1\//, (r) => r.fulfill({ contentType: "application/json", body: '{"status":"success","items":[]}' }));
  await p.goto("http://localhost:8790/v2/#" + hash); await p.fill("#lEmail", email); await p.fill("#lPass", "x"); await p.click("#fPass button[type=submit]"); await p.waitForSelector("#app:not([hidden])", { timeout: 20000 }); return p;
}
try {
  b = await chromium.launch(); let p = await open("r27a@x.vn", 360);
  await p.waitForSelector("#cleanGate .cg-days button", { timeout: 15000 }); await p.waitForTimeout(2200);
  assert.match(await p.textContent("#cleanGate"), /chưa đăng ký lịch vệ sinh.*2 ngày/s); assert.equal(await p.locator("#cleanGate [data-d]").count(), 5);
  // che kín mọi nút khác
  assert.ok(await p.evaluate(() => [[20, 20], [180, 780], [340, 400], [340, 780], [180, 400]].every(([x, y]) => document.elementFromPoint(x, y)?.closest("#cleanGate"))), "khoá cả màn hình");
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.screenshot({ path: OUT + "/r27-khoa.png" });
  await p.locator("#cleanGate [data-d]").first().click(); await p.waitForFunction(() => /1 ngày/.test(document.querySelector("#cleanGate p")?.textContent || "")); assert.ok(await p.locator("#cleanGate [data-d]").first().isEnabled());
  await p.locator("#cleanGate [data-d]").first().click(); await p.waitForFunction(() => !document.querySelector("#cleanGate")); assert.equal(psql("select count(*) from public.cleaning where staff_id = 'r27a'"), "2");
  assert.equal(psql("select count(*) from public.jobs where staff_id = 'r27a' and status = 'todo'"), "0"); await p.context().close();
  // hôm nay trực: có nhắc, ô chọn 4 ảnh có tên, không ép mở máy ảnh
  psql("insert into public.cleaning(clean_date, staff_id, reg_time, created_by) values (public.vn_today(), 'r27a', '08:00', 'x')");
  p = await open("r27a@x.vn", 390); await p.waitForFunction(() => /chưa có ảnh/.test(document.querySelector("#remind")?.textContent || "")); assert.equal(await p.locator("#cleanGate").count(), 0);
  await p.click('#remind [data-ro="cv"]'); const d = psql("select public.vn_today()"); await p.click(`[data-day="${d}"]`); await p.waitForSelector("#modal .pick label");
  assert.deepEqual((await p.locator("#modal .pick label").allTextContents()).map((x) => x.trim()), ["WC", "Bàn ăn", "Phòng kho", "Gương WC"]); assert.equal(await p.locator("#modal .pick input[capture]").count(), 0); await p.screenshot({ path: OUT + "/r27-anh.png" }); await p.context().close();
  p = await open("dohung712@gmail.com", 1280); await p.waitForTimeout(1500); assert.equal(await p.locator("#cleanGate").count(), 0); await p.context().close();
  assert.deepEqual(errors, []); console.log("run27: đạt");
} finally { await b?.close(); psql(CLEAN); }
