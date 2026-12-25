// Kiểm thử D151 Sức khỏe, phần 7 ngày: đổi tên MỤC TIÊU, bảng doanh thu, thi đua theo người / theo môn, nút Nhắc chỉ quản lý, NV xem cả siêu thị, máy chủ lỗi thì phần khác vẫn chạy
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const psql = (sql) => execFileSync("psql", ["-h", "/tmp", "-p", "5433", "-U", "postgres", "-d", process.env.TEST_DB || "t1", "-Atc", sql]).toString().trim();
const fake = readFileSync(new URL("./fake-supabase.js", import.meta.url), "utf8"), OUT = process.env.OUT || "/tmp", errors = [];
const CLEAN = "delete from public.bi_files where file_id like 'r26%'; delete from public.memberships where email like 'r26%'; delete from public.staff where id like 'r26%'";
const day = (n) => psql(`select public.vn_today() - ${n}`), card = (s, n, r, loa, tai) => `('r26${s}${n}','staff_card','x','r26${s}','${day(n).slice(0, 7)}','${day(n)}','ok','{"staff":{"revenue_qd":${r},"revenue_target":300,"contest_total":2},"programs":[{"name":"Zeta Loa","pct":${loa}},{"name":"Zeta Tai nghe","pct":${tai}}]}')`;
psql(CLEAN);
psql(`insert into public.staff(id, name, dept) values ('r26a', 'Nguyễn Văn Zét', 'TGDĐ'), ('r26b', 'Trần Thị Yến', 'Topzone'); insert into public.memberships(email, role, staff_id, stores) values ('r26a@x.vn', 'employee', 'r26a', '{TGDĐ}');
  delete from public.store_contest where name like 'Zeta%'; insert into public.store_contest(branch, name) values ('TGD', 'Zeta Loa'), ('AAR', 'Zeta Tai nghe');
  insert into public.bi_files(file_id, kind, channel, staff_id, month, data_through, status, data) values ${[5, 4, 3, 2, 1].map((n) => card("a", n, (6 - n) * 30, 7, (6 - n) * 6) + "," + card("b", n, 10, 7, 6)).join(",")}`);
let b, pushes = [], fail = false;
async function open(email, w) {
  const ctx = await b.newContext({ viewport: { width: w, height: 844 }, serviceWorkers: "block" }), p = await ctx.newPage();
  p.on("pageerror", (e) => { if (!/\.is is not a function/.test(e.message)) errors.push("pageerror: " + e.message); });
  await p.route(/fonts\.(googleapis|gstatic)|tesseract/, (r) => r.abort()); await p.route(/cdn\.jsdelivr\.net\/npm\/@supabase/, (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await p.route(/js\/streak\.js/, (r) => (fail ? r.abort() : r.continue()));
  await p.route(/functions\/v1\//, (r) => { const x = JSON.parse(r.request().postData() || "{}"); if (x.tag === "ql-remind") pushes.push(x); r.fulfill({ contentType: "application/json", body: '{"status":"success","message":"Đã nhắc 1 người","items":[]}' }); });
  await p.goto("http://localhost:8790/v2/#health"); await p.fill("#lEmail", email); await p.fill("#lPass", "x"); await p.click("#fPass button[type=submit]");
  await p.waitForSelector(".hl-nav", { timeout: 20000 }); if (!fail) await p.waitForSelector("#hl-d7 .sk-r", { timeout: 15000 }); await p.waitForTimeout(500); return p;
}
const row = (p, id) => p.locator(`#hl-d7 .sk-r[data-insight="${id}"]`), noOver = async (p) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#hl-d7 *")].every((e) => e.getBoundingClientRect().right <= innerWidth + 1)), "không tràn ngang");
try {
  b = await chromium.launch(); let p = await open("dohung712@gmail.com", 390);
  assert.deepEqual(await p.locator(".hl-nav button").allTextContents(), ["MỤC TIÊU", "Theo dõi", "Doanh thu", "Xếp hạng", "Thi đua"]); assert.ok(!(await p.textContent("#view")).includes("Mốc thứ 2"));
  assert.ok(await p.evaluate(() => [...document.querySelectorAll(".hl-nav button")].every((e) => e.scrollWidth <= e.clientWidth + 1 && e.offsetHeight < 60)), "5 nút vừa 1 hàng"); await noOver(p);
  if (Number(day(5).slice(8)) < Number(day(1).slice(8))) assert.match(await row(p, "r26a").locator(".sk-v").textContent(), /^4\/\d.*đạt liền [45]/s);   // 5 thẻ cùng tháng: mỗi ngày +30 tr
  assert.match(await row(p, "r26b").locator(".sk-v").textContent(), /hụt liền/);
  const a = p.locator('#hl-d7 details[data-k="sk-pr26a"]'); assert.match(await a.locator(".sk-ch").textContent(), /Zeta Loa/); assert.ok(!/Tai nghe/.test(await a.locator(".sk-ch").textContent()), "môn đang ra số không bị nhắc");
  await a.locator("summary").click(); assert.match(await a.locator(".sk-b").textContent(), /Trống \d+\+? ngày, lũy kế 7%.*chưa cam kết lần nào/s);
  await p.click('[data-skn="r26a"]'); await p.waitForFunction(() => document.querySelector('[data-skn="r26a"]')?.textContent === "Đã nhắc"); assert.ok(await a.evaluate((e) => e.open), "vẽ lại vẫn giữ mục đang mở");
  assert.equal(pushes.length, 1); assert.deepEqual(pushes[0].ids, ["r26a"]); assert.match(pushes[0].body, /Zeta Loa: \d+\+? ngày, chưa cam kết lần nào/); await p.screenshot({ path: OUT + "/r26-ql.png", fullPage: true });
  await p.click('[data-skf="Topzone"]'); assert.equal(await row(p, "r26a").count(), 0); assert.equal(await row(p, "r26b").count(), 1); await p.click('[data-skf=""]');
  await p.click('[data-skb="i"]'); const it = p.locator('#hl-d7 details[data-k="sk-izeta loa"]'); await it.locator("summary").click(); assert.match(await it.textContent(), /Văn Zét[\s\S]*Thị Yến|Thị Yến[\s\S]*Văn Zét/); await noOver(p);
  await p.click('.hl-nav [data-sec="d7"]'); await p.waitForTimeout(900); assert.ok(await p.evaluate(() => Math.abs(document.querySelector("#hl-d7").getBoundingClientRect().top) < 180), "bấm Theo dõi thì tới đúng phần"); await p.context().close();
  // nhân viên: thấy cả siêu thị, mình đứng đầu, không có nút Nhắc
  p = await open("r26a@x.vn", 360); assert.equal(await p.locator("#hl-d7 button.sk-r").first().getAttribute("data-insight"), "r26a"); assert.equal(await row(p, "r26b").count(), 1); assert.equal(await p.locator("[data-skn],[data-ska]").count(), 0); await noOver(p); await p.context().close();
  // tải phần 7 ngày lỗi: các phần khác vẫn hiện
  fail = true; p = await open("dohung712@gmail.com", 1280); await p.waitForTimeout(500); assert.match(await p.textContent("#hl-d7"), /Chưa mở được phần này/); assert.ok(await p.locator("#hl-rev .hs-two").count()); await p.context().close();
  assert.deepEqual(errors, []); console.log("run26: đạt");
} finally { await b?.close(); psql(CLEAN + "; delete from public.store_contest where name like 'Zeta%'"); }
