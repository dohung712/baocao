// Kiểm thử D166 tờ rơi theo khu: kế hoạch từ bảng dán → giao việc theo khu → NV ghi khách, NV khác không thấy → kết quả, mã khu. Dữ liệu giả.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const psql = (sql) => execFileSync("psql", ["-h", "/tmp", "-p", "5433", "-U", "postgres", "-d", process.env.TEST_DB || "t1", "-Atc", sql]).toString().trim();
const fake = readFileSync(new URL("./fake-supabase.js", import.meta.url), "utf8"), OUT = process.env.OUT || "/tmp", errors = [];
const CLEAN = "delete from public.flyer_custs; delete from public.flyer_plan; delete from public.flyer_campaigns; delete from public.memberships where email like 'r28%'; delete from public.staff where id like 'r28%'";
psql(CLEAN); psql(`insert into public.staff(id, name, dept) values ('r28a', 'Lê Thử An', 'TGDĐ'), ('r28b', 'Trần Thử Bình', 'Topzone'); insert into public.memberships(email, role, staff_id, stores, active) values ('r28a@x.vn', 'employee', 'r28a', '{TGDĐ}', true), ('r28b@x.vn', 'employee', 'r28b', '{Topzone}', true)`);
const today = psql("select public.vn_today()"), D = (n) => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10), dm = (d) => `${+d.slice(8)}/${+d.slice(5, 7)}`;
let b;
async function open(email, w) {
  const p = await (await b.newContext({ viewport: { width: w, height: 860 }, serviceWorkers: "block" })).newPage(); p.on("pageerror", (e) => { if (!/\.is is not a function/.test(e.message)) errors.push(e.message); });
  await p.route(/fonts\.(googleapis|gstatic)|tesseract|unpkg|openstreetmap/, (r) => r.abort()); await p.route(/cdn\.jsdelivr\.net\/npm\/@supabase/, (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await p.route(/functions\/v1\//, (r) => r.fulfill({ contentType: "application/json", body: '{"status":"success","items":[]}' }));
  await p.goto("http://localhost:8790/v2/"); await p.evaluate(() => localStorage.setItem("thidua-v2-cv", "flyer")); await p.fill("#lEmail", email); await p.fill("#lPass", "x"); await p.click("#fPass button[type=submit]"); await p.waitForSelector("#app:not([hidden])", { timeout: 20000 }); await p.waitForTimeout(700);
  await p.evaluate(() => { const g = document.querySelector("#cleanGate"); g?.remove(); (document.querySelector('.td-app[data-go="cv:flyer"]') || document.querySelector('[data-page="cv"]'))?.click(); }); return p;
}
const wide = async (p, what) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "tràn ngang: " + what);
try {
  b = await chromium.launch(); let p = await open("dohung712@gmail.com", 390); await p.waitForSelector("#flTabs", { timeout: 15000 });
  // kế hoạch: chọn đúng tháng của ngày mai rồi dán
  await p.click('#flTabs [data-k="plan"]'); const m1 = D(1).slice(0, 7), lab = `Tháng ${+m1.slice(5)}/${m1.slice(0, 4)}`;
  for (let i = 0; i < 3 && (await p.textContent("#flBody .cal-nav h3")) !== lab; i++) await p.click(`#flBody [data-m="${m1 > today.slice(0, 7) ? 1 : -1}"]`);
  const line = [1, 2, 3, 4].map((n) => D(n)).filter((d) => d.startsWith(m1)), txt = line.map((d, i) => `${dm(d)}\tTUẦN LƯƠNG\t${["1. Phát 300 tờ rơi: Tiểu La - Duy Tân, đối diện siêu thị", "1. Tờ rơi chợ Nguyễn Tri Phương", "Roadshow", "Tổng kết"][i]}`);
  if (line.length >= 3) {
    await p.evaluate(() => document.querySelectorAll("#flBody details").forEach((d) => { d.open = true; })); await p.fill("#flTx", txt.join("\n")); await p.click("#flPaste"); await p.waitForSelector("[data-go]");
    assert.match(await p.textContent("#flBody"), /300 tờ/); await wide(p, "kế hoạch"); await p.screenshot({ path: OUT + "/r28-kehoach.png", fullPage: true });
    await p.click('[data-go="0"]'); await p.waitForSelector("#flMake[open] .fl-row.on"); assert.equal(psql("select count(*) from flyer_plan"), "1");
  } else { await p.click('#flTabs [data-k="jobs"]'); await p.fill("#flGen [name=qty]", "300"); await p.locator('#flGen [data-on^="a:"]').first().check(); }
  // chỉ 2 người thử tham gia
  await p.evaluate(() => { document.querySelectorAll("#flGen [name=fl_st]").forEach((x) => { x.checked = x.value.startsWith("r28"); }); document.querySelector("#flGen [name=fl_st]").dispatchEvent(new Event("change", { bubbles: true })); }); await wide(p, "giao việc"); await p.screenshot({ path: OUT + "/r28-giao.png", fullPage: true });
  assert.equal(await p.locator("#flGen .fl-err").count(), 0, await p.textContent("#flGen .fl-sum")); await p.click("#flGen [type=submit]"); await p.waitForSelector("#modalBody [data-v=go]"); assert.equal(psql("select count(*) from flyer_campaigns"), "0", "xem trước không ghi"); await p.click("#modalBody [data-v=go]"); await p.waitForFunction(() => /Đã tạo đợt/.test(document.querySelector("#toast").textContent));
  assert.equal(psql("select string_agg(q::text, ',') from (select sum(a.qty) q from flyer_assign a group by staff_id) x"), "150,150"); if (line.length >= 3) assert.match(psql("select rows::text from flyer_plan"), /"camp": \d+/);
  psql("update flyer_campaigns set start_date = public.vn_today()");   // cho NV ghi khách ngay
  await p.context().close();
  // NV A ghi khách
  p = await open("r28a@x.vn", 360); await p.waitForSelector("[data-cust]", { timeout: 15000 }); await wide(p, "NV việc của tôi"); assert.equal(await p.locator("#flGen").count(), 0); await p.locator("[data-cust]").first().click(); await p.waitForSelector("#flCust");
  assert.equal(await p.inputValue("#flCust [name=via]"), "street"); assert.notEqual(await p.inputValue("#flCust [name=place]"), ""); await p.click('[data-pick=is_new] [data-k="1"]'); await p.click("[data-pick=stage] [data-k=appt]"); await p.click('[data-g="iPhone"]'); await p.fill("#flCust [name=name]", "Khách Thử"); await p.fill("#flCust [name=phone]", "0905 000 111");
  await p.click('[data-save="1"]'); assert.match(await p.textContent("#toast"), /đồng ý/, "chưa tick đồng ý thì không lưu"); await p.check("#flCust [name=phone_ok]"); await p.fill("#flCust [name=back_on]", today); await wide(p, "form khách"); await p.screenshot({ path: OUT + "/r28-form.png" }); await p.click('[data-save="1"]'); await p.waitForFunction(() => document.querySelector("#modal").hidden);
  assert.equal(psql("select staff_id || phone || stage from flyer_custs"), "r28a0905000111appt"); await p.waitForFunction(() => /gọi lại khách/i.test(document.querySelector("#remind")?.textContent || "")); assert.ok(!/Khách Thử/.test(await p.textContent("#remind")));
  await p.click('#flTabs [data-k="cust"]'); await p.waitForSelector("[data-c]"); await wide(p, "danh sách khách"); await p.screenshot({ path: OUT + "/r28-khach.png", fullPage: true }); await p.context().close();
  // NV B không thấy khách của A, nhập trùng số thì báo
  p = await open("r28b@x.vn", 360); await p.waitForSelector("#flTabs"); await p.click('#flTabs [data-k="cust"]'); await p.waitForSelector("[data-new]"); assert.equal(await p.locator("[data-c]").count(), 0); await p.click("[data-new]"); await p.click("[data-pick=via] [data-k=flyer]"); await p.click('[data-pick=is_new] [data-k="1"]'); await p.click("[data-pick=stage] [data-k=bought]"); await p.fill("[name=amount]", "5990000"); assert.equal(await p.inputValue("[name=amount]"), "5.990.000");
  await p.fill("[name=phone]", "0905000111"); await p.check("[name=phone_ok]"); await p.click('[data-save="1"]'); await p.waitForSelector('[data-save="force"]'); assert.ok(!/Khách Thử|Thử An/.test(await p.textContent("#flDup"))); await p.click('[data-save="force"]'); await p.waitForFunction(() => document.querySelector("#modal").hidden); assert.equal(psql("select count(*) from flyer_custs where dup_of is not null and amount = 5990000"), "1"); await p.context().close();
  // quản lý: kết quả + mã
  p = await open("dohung712@gmail.com", 390); await p.waitForSelector("#flTabs"); await p.click('#flTabs [data-k="result"]'); await p.waitForSelector(".fl-res"); assert.match(await p.textContent("#flBody"), /Chưa đủ số liệu/); assert.equal((await p.locator("#flBody .stat b").nth(1).textContent()), "1", "2 dòng trùng số = 1 khách"); await wide(p, "kết quả"); await p.screenshot({ path: OUT + "/r28-ketqua.png", fullPage: true });
  await p.click('#flTabs [data-k="code"]'); assert.ok(await p.locator(".fl-qr svg").count() >= 10); await wide(p, "mã khu"); await p.screenshot({ path: OUT + "/r28-ma.png" });
  assert.deepEqual(errors, []); console.log("run28: đạt");
} finally { await b?.close(); psql(CLEAN); }
