// D167: tab Truyền thông trên điện thoại (NV) và quản lý. Dữ liệu giả, tự dọn
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const psql = (sql) => execFileSync("psql", ["-h", "/tmp", "-p", "5433", "-U", "postgres", "-d", process.env.TEST_DB || "t1", "-Atc", sql]).toString().trim();
const SVG = "data:image/svg+xml;base64," + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 80"><rect width="60" height="80" fill="#5f8fc4"/><text x="30" y="43" font-size="9" fill="#fff" text-anchor="middle" font-family="sans-serif">Ảnh mẫu</text></svg>`).toString("base64");
const fake = readFileSync(new URL("./fake-supabase.js", import.meta.url), "utf8").replace(/data:image\/gif;base64,[^"]+/, SVG), OUT = process.env.OUT || "/tmp", errors = [], calls = [];
const CLEAN = "delete from public.roadshow where staff_id like 'r29%'; delete from public.media_days; delete from public.media_region; delete from public.memberships where email like 'r29%'; delete from public.staff where id like 'r29%'";
psql(CLEAN);
psql(`insert into public.staff(id, name, dept) values ('r29a', 'Nguyễn Thị Mẫu An', 'Topzone'), ('r29b', 'Lê Văn Mẫu Bình', 'TGDĐ'), ('r29c', 'Trần Mẫu Chi', 'TGDĐ'), ('r29d', 'Phạm Mẫu Dung', 'TGDĐ'); insert into public.memberships(email, role, staff_id, stores) values ('r29a@x.vn', 'employee', 'r29a', '{Topzone}'), ('r29b@x.vn', 'employee', 'r29b', '{TGDĐ}'), ('r29c@x.vn', 'employee', 'r29c', '{TGDĐ}'), ('r29d@x.vn', 'employee', 'r29d', '{TGDĐ}');
  update public.media_cfg set cfg = cfg || '{"mxh_hm":"23:59","live_hm":"23:59","rs_run_hm":"23:58","rs_hm":"23:59","who":{"mxh":{"tz":"r29a","tgdd":"r29b"},"live":{"tz":"r29a","tgdd":"r29b"}},"region":{"on":true,"sheet":"${"x".repeat(30)}","tab":"Mẫu","store":"999","from":"","to":"","folders":{"rs":"${"y".repeat(30)}","mxh":"${"y".repeat(30)}","live":"${"y".repeat(30)}"}}}'`);
const TD = psql("select public.vn_today()");
let b;
async function open(email, w, geo = true, page = "media", wait = "#md .md-c") {
  const ctx = await b.newContext({ viewport: { width: w, height: 844 }, deviceScaleFactor: 1.5, serviceWorkers: "block", timezoneId: "Asia/Ho_Chi_Minh", ...(geo ? { geolocation: { latitude: 16.0301, longitude: 108.2102, accuracy: 14 }, permissions: ["geolocation"] } : {}) }), p = await ctx.newPage(); await p.addInitScript((d) => { globalThis.TD = d; }, TD);
  p.on("pageerror", (e) => { if (!/\.is is not a function/.test(e.message)) errors.push(e.message); });
  await p.route(/fonts\.(googleapis|gstatic)|tesseract/, (r) => r.abort()); await p.route(/cdn\.jsdelivr\.net\/npm\/@supabase/, (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await p.route(/functions\/v1\//, (r) => { calls.push(r.request().url().split("/").pop() + ":" + (r.request().postData() || "")); return r.fulfill({ contentType: "application/json", body: '{"status":"success","items":[],"message":"Đã ghi bảng Vùng (thử)"}' }); });
  await p.goto("http://localhost:8790/v2/#" + page); await p.fill("#lEmail", email); await p.fill("#lPass", "x"); await p.click("#fPass button[type=submit]"); await p.waitForSelector(wait, { timeout: 20000 }); return p;
}
// ảnh mẫu khác nhau, vẽ bằng trình duyệt
const imgs = async (p, n, label) => Promise.all(Array.from({ length: n }, async (_, i) => ({ name: `${label}${i}.png`, mimeType: "image/png", buffer: Buffer.from(await p.evaluate(([i, l]) => { const c = document.createElement("canvas"); c.width = 600; c.height = 800; const x = c.getContext("2d"); x.fillStyle = ["#2a6fb0", "#3a8f5c", "#b0602a", "#7a4fb0"][i % 4]; x.fillRect(0, 0, 600, 800); x.fillStyle = "#fff"; x.font = "600 54px sans-serif"; x.fillText("ẢNH MẪU", 150, 380); x.fillText(l + " " + (i + 1), 150, 460); return c.toDataURL("image/png").split(",")[1]; }, [i, label]), "base64") })));
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const shot = async (p, n) => { const st = await p.addStyleTag({ content: n === "nv-dau" || n === "nv-khoa" ? "#x{}" : ".tabbar,.toast,#snapBtn{display:none!important}.top{position:static!important}" }); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200); await p.screenshot({ path: `${OUT}/r29-${n}.jpg`, fullPage: !["nv-dau", "nv-khoa", "ql-caidat"].includes(n), type: "jpeg", quality: 66 }); await st.evaluate((e) => e.remove()); };
try {
  b = await chromium.launch(); let p = await open("r29a@x.vn", 390);
  assert.equal(await p.locator("#tabbar [data-page=media].on").count(), 1, "tab riêng ở thanh dưới"); assert.ok(await wide(p));
  assert.equal(await p.locator("[data-add]").count(), 2, "chỉ mục mình phụ trách"); assert.equal(await p.locator("[data-open],[data-cfg],[data-sync]").count(), 0);
  await shot(p, "nv-dau");
  const M = await imgs(p, 3, "Bài"); await p.setInputFiles(`[data-add="mxh|tz|${TD}\"]`, M.slice(0, 2)); await p.waitForFunction(() => /2\/3/.test(document.querySelector(`[data-k="mxh|tz|${TD}\"]`).textContent));
  await p.waitForSelector(`[data-add="mxh|tz|${TD}\"]:not([disabled])`, { state: "attached" }); await p.setInputFiles(`[data-add="mxh|tz|${TD}\"]`, M[1]); await p.waitForFunction(() => /đã nộp ngày/.test(document.querySelector("#toast").textContent));   // trùng ảnh
  await p.waitForSelector(`[data-add="mxh|tz|${TD}\"]:not([disabled])`, { state: "attached" }); await p.setInputFiles(`[data-add="mxh|tz|${TD}\"]`, M[2]); await p.waitForFunction(() => /Đã đủ/.test(document.querySelector(`[data-k="mxh|tz|${TD}\"]`).textContent));
  // roadshow
  const R = await imgs(p, 2, "Roadshow"); await p.setInputFiles('[data-pic="before"]', R[0]); await p.waitForSelector("[data-start]"); assert.match(await p.textContent(".md-prev"), /Đã lấy vị trí/); await shot(p, "nv-chup");
  await p.click("[data-start]"); await p.waitForSelector("#mdKm"); assert.equal(psql("select count(*) from public.roadshow where staff_id = 'r29a' and (shots -> 0 ->> 'lat')::numeric = 16.0301"), "1");
  await p.setInputFiles('[data-pic="route"]', R[1]); await p.waitForSelector(".md-prev"); await p.fill("#mdKm", "7,2"); await p.fill("#mdMin", "36"); assert.match(await p.textContent("#mdHint"), /Mới bắt đầu 0 phút/);
  await p.click("[data-done]"); await p.waitForFunction(() => /chưa thể chạy đủ/.test(document.querySelector("#toast").textContent));   // máy chủ chặn khai khống
  psql("update public.roadshow set start_at = now() - interval '41 minutes' where staff_id = 'r29a'"); await p.reload(); await p.waitForSelector("#mdKm"); await p.setInputFiles('[data-pic="route"]', R[1]); await p.waitForSelector(".md-prev"); await p.fill("#mdKm", "7,2"); await p.fill("#mdMin", "36"); assert.match(await p.textContent("#mdHint"), /12 km\/h, đạt/); await shot(p, "nv-chay");
  await p.click("[data-done]"); await p.waitForFunction(() => /Đã báo cáo/.test(document.querySelector("#mdRun")?.textContent || "")); assert.equal(psql("select km || '|' || minutes || '|' || cardinality(photos) from public.roadshow where staff_id = 'r29a'"), "7.2|36|2"); assert.ok(await wide(p)); await shot(p, "nv-xong");
  // D168: 5 tab nhỏ
  const tab = async (q, k) => { await q.click(`#mdTabs [data-sub="${k}"]`); await q.waitForSelector(`#mdTabs [data-sub="${k}"].on`); await q.waitForTimeout(500); assert.ok(await wide(q), "tab " + k + " vừa màn hình"); };
  assert.equal(await p.locator("#mdTabs button").count(), 5); await tab(p, "mxh"); assert.equal(await p.locator("[data-add]").count(), 1); assert.match(await p.textContent(".md-wk"), /3\/3 ✓/); await shot(p, "nv-mxh"); await tab(p, "rs"); assert.match(await p.textContent(".md-wk"), /Mẫu An/); assert.ok(await p.isVisible("#mdRun"));
  await tab(p, "live"); await tab(p, "fl"); await p.waitForFunction(() => (document.querySelector("#mdFl")?.textContent || "").trim().length > 20); assert.ok(!(await p.isVisible("#md"))); await tab(p, "all");
  await p.evaluate(() => { localStorage.setItem("thidua-v2-cv", "rs"); location.hash = "cv"; }); await p.waitForSelector('#mdTabs [data-sub="rs"].on'); await tab(p, "all");
  // quá hạn: còn nợ thì chỉ mở được tab Truyền thông, nộp đủ (cả ngày cũ) thì mở lại; người không phụ trách dùng bình thường
  psql(`update public.media_cfg set cfg = cfg || jsonb_build_object('mxh_hm', '00:00', 'from', public.vn_today()); insert into public.media_days(d, kind, channel, staff_id) values (public.vn_today() - 1, 'live', 'tgdd', 'r29b')`); await p.context().close();
  p = await open("r29c@x.vn", 390, false, "health", "#tabbar button.on"); await p.waitForTimeout(1500); assert.ok(!(await p.evaluate(() => document.documentElement.classList.contains("mdg"))), "không chặn nhầm người"); assert.ok(await p.isVisible("#tabbar")); assert.ok(!/#media/.test(p.url())); await p.context().close();
  psql("update public.media_cfg set cfg = cfg || jsonb_build_object('from', public.vn_today() - 1); insert into public.media_days(d, kind, channel, staff_id, shots, done_at) values (public.vn_today() - 1, 'mxh', 'tgdd', 'r29b', '[]', now())");
  p = await open("r29b@x.vn", 360, false, "today", "#md .md-lock"); assert.match(await p.textContent(".md-lock"), /còn thiếu báo cáo.*ngày \d/s); assert.ok(await wide(p)); assert.ok(!(await p.isVisible("#tabbar")));
  assert.ok(!(await p.isVisible("#mdTabs")), "còn nợ thì chưa mở tab khác"); await shot(p, "nv-khoa"); await p.evaluate(() => { location.hash = "today"; }); await p.waitForTimeout(800); assert.ok(await p.isVisible("#md .md-lock"), "không đi đường khác được"); assert.equal(await p.locator("text=Bỏ qua").count(), 0);
  const B = await imgs(p, 3, "BaiB"), L = await imgs(p, 2, "LiveB"), YD = psql("select public.vn_today() - 1");
  await p.setInputFiles(`[data-add="live|tgdd|${YD}"]`, L); await p.waitForFunction((d) => !document.querySelector(`[data-k="live|tgdd|${d}"]`), YD); assert.ok(await p.isVisible(".md-lock"), "mới trả 1 phần");
  await p.setInputFiles(`[data-add="mxh|tgdd|${TD}"]`, B); await p.waitForFunction(() => !document.querySelector(".md-lock") && !document.documentElement.classList.contains("mdg")); assert.ok(await p.isVisible("#tabbar"));
  assert.ok(await p.evaluate(() => [...document.querySelectorAll("#tabbar button")].every((b) => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && b.scrollWidth <= b.clientWidth + 1; })), "thanh dưới vừa màn 360");
  await p.click("#tabbar [data-page=today]"); await p.waitForFunction(() => !document.querySelector("#md")); await p.click("#tabbar [data-page=media]"); await p.waitForSelector("#md .md-c");
  await p.setInputFiles('[data-pic="before"]', (await imgs(p, 3, "KhongGPS"))[2]); await p.waitForSelector("[data-geo]"); await p.click("[data-start]"); await p.waitForFunction(() => /vị trí|GPS/i.test(document.querySelector("#toast").textContent)); assert.equal(psql("select count(*) from public.roadshow where staff_id = 'r29b'"), "0"); await p.context().close();
  // roadshow: đi ca hôm qua mà chưa chạy → phải chọn lịch chạy bù, giờ theo số tiếng làm hôm đó
  psql("insert into public.shifts(staff_id, d, slots, hours) select 'r29d', public.vn_today() + g, s, h from (values (-1, '{1,2,3}'::int[], 7.5), (1, '{1,2,3}'::int[], 7.5), (2, '{2,3,4}'::int[], 9), (3, '{}'::int[], 0)) v(g, s, h)");
  const D1 = psql("select public.vn_today() + 1"), D2 = psql("select public.vn_today() + 2"); p = await open("r29d@x.vn", 390, false, "today", "#md [data-mv]"); assert.ok(await wide(p)); assert.ok(!(await p.isVisible("#tabbar"))); assert.match(await p.textContent(".md-lock"), /cần chọn lịch chạy bù/);
  assert.equal(await p.locator("[data-md]").count(), 3, "chỉ ngày có lịch ca"); assert.ok(await p.isDisabled("[data-mgo]"));
  await p.click(`[data-md$="|${D2}"]`); assert.equal(await p.locator("[data-mt]").count(), 17, "trên 7,6 tiếng: cả trong ca"); assert.match(await p.textContent("[data-mv]"), /cả trong ca và ngoài ca/);
  await p.click(`[data-md$="|${D1}"]`); assert.equal(await p.locator("[data-mt]").count(), 9, "dưới 7,6 tiếng: ngoài ca"); assert.match(await p.textContent("[data-mv]"), /Làm dưới 7,6 tiếng/); await p.click('[data-mt$="|15:30"]'); await shot(p, "nv-doi-lich");
  await p.click("[data-mgo]"); await p.waitForFunction(() => /Đã hẹn chạy bù 15:30/.test(document.querySelector("#mdRun")?.textContent || "") && !document.documentElement.classList.contains("mdg")); assert.ok(await p.isVisible("#tabbar")); assert.equal(psql("select rs_time || moved_n || (line_at is null) from public.roadshow where staff_id = 'r29d'"), "15:301true"); await shot(p, "nv-da-hen"); await p.context().close();
  // quản lý
  psql(`insert into public.media_region(d, sent, state, msg, at) values (public.vn_today(), '{}', 'part', E'⚠️ Đã báo cáo bảng Vùng 999 · 30/12\\nRoadshow 3 · Livestream 2\\nẢnh đã chép: 8/8\\nChưa có số: MXH. Ô đang để trống.', now())`);
  psql("delete from public.media_days where kind = 'mxh' and channel = 'tgdd' and d = public.vn_today()");
  p = await open("dohung712@gmail.com", 390); assert.ok(await wide(p)); assert.match(await p.textContent(".md-all"), /Còn \d mục chưa đủ/); await shot(p, "ql"); await p.click('.md-all [data-sub="rs"]'); await p.waitForSelector('#mdTabs [data-sub="rs"].on'); assert.match(await p.textContent("#md"), /Mẫu Dung: 15:30/); assert.ok(await wide(p)); await shot(p, "ql-rs"); await tab(p, "fl"); await p.waitForFunction(() => (document.querySelector("#mdFl")?.textContent || "").trim().length > 20); await shot(p, "ql-fl"); await tab(p, "mxh"); await shot(p, "ql-mxh"); await tab(p, "live"); await shot(p, "ql-live");
  await p.click(`[data-swap="live|tgdd|${TD}"]`); await p.selectOption("#modal [name=s]", "r29a"); await p.click("#modal [data-v=submit]"); await p.waitForFunction(() => /Mẫu An/.test(document.querySelector(`[data-k="live|tgdd|${TD}"]`).textContent));
  await tab(p, "all"); await p.click("[data-sync]"); await p.waitForFunction(() => /thử/.test(document.querySelector("#toast").textContent)); assert.ok(calls.some((c) => c.startsWith("media:") && c.includes('"sync"')));
  await p.click("[data-cfg]"); await p.waitForSelector("#modal [name=mxh_hm]"); await shot(p, "ql-caidat"); await p.fill("#modal [name=mxh_hm]", "16:00"); await p.click("#modal [data-v=submit]"); await p.waitForFunction(() => /Đã lưu/.test(document.querySelector("#toast").textContent)); assert.equal(psql("select cfg ->> 'mxh_hm' || (cfg #>> '{region,store}') from public.media_cfg"), "16:00999");
  await tab(p, "rs"); await p.click('[data-day="-1"]'); await p.waitForFunction(() => /Chưa ai chạy/.test(document.querySelector("#md").textContent)); await p.context().close();
  p = await open("dohung712@gmail.com", 1280); assert.ok(await wide(p)); await shot(p, "ql-may-tinh"); await p.context().close();
  assert.deepEqual(errors, []); console.log("run29: đạt");
} finally { await b?.close(); psql(CLEAN); }
