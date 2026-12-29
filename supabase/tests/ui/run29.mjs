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
psql(`insert into public.staff(id, name, dept) values ('r29a', 'Nguyễn Thị Mẫu An', 'Topzone'), ('r29b', 'Lê Văn Mẫu Bình', 'TGDĐ'); insert into public.memberships(email, role, staff_id, stores) values ('r29a@x.vn', 'employee', 'r29a', '{Topzone}'), ('r29b@x.vn', 'employee', 'r29b', '{TGDĐ}');
  update public.media_cfg set cfg = cfg || '{"mxh_hm":"23:59","live_hm":"23:59","rs_run_hm":"23:58","rs_hm":"23:59","who":{"mxh":{"tz":"r29a","tgdd":"r29b"},"live":{"tz":"r29a","tgdd":"r29b"}},"region":{"on":true,"sheet":"${"x".repeat(30)}","tab":"Mẫu","store":"999","from":"","to":"","folders":{"rs":"${"y".repeat(30)}","mxh":"${"y".repeat(30)}","live":"${"y".repeat(30)}"}}}'`);
let b;
async function open(email, w, geo = true) {
  const ctx = await b.newContext({ viewport: { width: w, height: 844 }, deviceScaleFactor: 1.5, serviceWorkers: "block", timezoneId: "Asia/Ho_Chi_Minh", ...(geo ? { geolocation: { latitude: 16.0301, longitude: 108.2102, accuracy: 14 }, permissions: ["geolocation"] } : {}) }), p = await ctx.newPage();
  p.on("pageerror", (e) => { if (!/\.is is not a function/.test(e.message)) errors.push(e.message); });
  await p.route(/fonts\.(googleapis|gstatic)|tesseract/, (r) => r.abort()); await p.route(/cdn\.jsdelivr\.net\/npm\/@supabase/, (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await p.route(/functions\/v1\//, (r) => { calls.push(r.request().url().split("/").pop() + ":" + (r.request().postData() || "")); return r.fulfill({ contentType: "application/json", body: '{"status":"success","items":[],"message":"Đã ghi bảng Vùng (thử)"}' }); });
  await p.goto("http://localhost:8790/v2/#media"); await p.fill("#lEmail", email); await p.fill("#lPass", "x"); await p.click("#fPass button[type=submit]"); await p.waitForSelector("#md .md-c", { timeout: 20000 }); return p;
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
  const M = await imgs(p, 3, "Bài"); await p.setInputFiles('[data-add="mxh|tz"]', M.slice(0, 2)); await p.waitForFunction(() => /2\/3/.test(document.querySelector('[data-k="mxh|tz"]').textContent));
  await p.waitForSelector('[data-add="mxh|tz"]:not([disabled])', { state: "attached" }); await p.setInputFiles('[data-add="mxh|tz"]', M[1]); await p.waitForFunction(() => /đã nộp ngày/.test(document.querySelector("#toast").textContent));   // trùng ảnh
  await p.waitForSelector('[data-add="mxh|tz"]:not([disabled])', { state: "attached" }); await p.setInputFiles('[data-add="mxh|tz"]', M[2]); await p.waitForFunction(() => /Đã đủ/.test(document.querySelector('[data-k="mxh|tz"]').textContent));
  // roadshow
  const R = await imgs(p, 2, "Roadshow"); await p.setInputFiles('[data-pic="before"]', R[0]); await p.waitForSelector("[data-start]"); assert.match(await p.textContent(".md-prev"), /Đã lấy vị trí/); await shot(p, "nv-chup");
  await p.click("[data-start]"); await p.waitForSelector("#mdKm"); assert.equal(psql("select count(*) from public.roadshow where staff_id = 'r29a' and (shots -> 0 ->> 'lat')::numeric = 16.0301"), "1");
  await p.setInputFiles('[data-pic="route"]', R[1]); await p.waitForSelector(".md-prev"); await p.fill("#mdKm", "7,2"); await p.fill("#mdMin", "36"); assert.match(await p.textContent("#mdHint"), /Mới bắt đầu 0 phút/);
  await p.click("[data-done]"); await p.waitForFunction(() => /chưa thể chạy đủ/.test(document.querySelector("#toast").textContent));   // máy chủ chặn khai khống
  psql("update public.roadshow set start_at = now() - interval '41 minutes' where staff_id = 'r29a'"); await p.reload(); await p.waitForSelector("#mdKm"); await p.setInputFiles('[data-pic="route"]', R[1]); await p.waitForSelector(".md-prev"); await p.fill("#mdKm", "7,2"); await p.fill("#mdMin", "36"); assert.match(await p.textContent("#mdHint"), /12 km\/h, đạt/); await shot(p, "nv-chay");
  await p.click("[data-done]"); await p.waitForFunction(() => /Đã báo cáo/.test(document.querySelector("#mdRun")?.textContent || "")); assert.equal(psql("select km || '|' || minutes || '|' || cardinality(photos) from public.roadshow where staff_id = 'r29a'"), "7.2|36|2"); assert.ok(await wide(p)); await shot(p, "nv-xong");
  // quá hạn: khoá
  psql("update public.media_cfg set cfg = cfg || '{\"mxh_hm\":\"00:00\"}'"); await p.context().close();
  p = await open("r29b@x.vn", 360, false); assert.match(await p.textContent('[data-k="mxh|tgdd"]'), /Đã khoá/); assert.equal(await p.locator('[data-add="mxh|tgdd"]').count(), 0); assert.ok(await wide(p)); assert.ok(await p.evaluate(() => [...document.querySelectorAll("#tabbar button")].every((b) => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && b.scrollWidth <= b.clientWidth + 1; })), "thanh dưới vừa màn 360"); await shot(p, "nv-khoa");
  await p.setInputFiles('[data-pic="before"]', (await imgs(p, 3, "KhongGPS"))[2]); await p.waitForSelector("[data-geo]"); await p.click("[data-start]"); await p.waitForFunction(() => /vị trí|GPS/i.test(document.querySelector("#toast").textContent)); assert.equal(psql("select count(*) from public.roadshow where staff_id = 'r29b'"), "0"); await p.context().close();
  // quản lý
  psql(`insert into public.media_region(d, sent, state, msg, at) values (public.vn_today(), '{}', 'part', E'⚠️ Đã báo cáo bảng Vùng 999 · 30/12\\nRoadshow 3 · Livestream 2\\nẢnh đã chép: 8/8\\nChưa có số: MXH. Ô đang để trống.', now())`);
  p = await open("dohung712@gmail.com", 390); assert.ok(await wide(p)); assert.match(await p.textContent(".md-all"), /Còn \d mục chưa đủ/); await shot(p, "ql");
  await p.click('[data-open="mxh|tgdd"]'); await p.fill('#modal [name=n]', "mất mạng"); await p.click("#modal [data-v=submit]"); await p.waitForFunction(() => /Lý do: mất mạng/.test(document.querySelector('[data-k="mxh|tgdd"]').textContent));
  await p.click('[data-swap="live|tgdd"]'); await p.selectOption("#modal [name=s]", "r29a"); await p.click("#modal [data-v=submit]"); await p.waitForFunction(() => /Mẫu An/.test(document.querySelector('[data-k="live|tgdd"]').textContent));
  await p.click("[data-sync]"); await p.waitForFunction(() => /thử/.test(document.querySelector("#toast").textContent)); assert.ok(calls.some((c) => c.startsWith("media:") && c.includes('"sync"')));
  await p.click("[data-cfg]"); await p.waitForSelector("#modal [name=mxh_hm]"); await shot(p, "ql-caidat"); await p.fill("#modal [name=mxh_hm]", "16:00"); await p.click("#modal [data-v=submit]"); await p.waitForFunction(() => /Đã lưu/.test(document.querySelector("#toast").textContent)); assert.equal(psql("select cfg ->> 'mxh_hm' || (cfg #>> '{region,store}') from public.media_cfg"), "16:00999");
  await p.click('[data-day="-1"]'); await p.waitForFunction(() => /Chưa ai chạy/.test(document.querySelector("#md").textContent)); await p.context().close();
  p = await open("dohung712@gmail.com", 1280); assert.ok(await wide(p)); await shot(p, "ql-may-tinh"); await p.context().close();
  assert.deepEqual(errors, []); console.log("run29: đạt");
} finally { await b?.close(); psql(CLEAN); }
