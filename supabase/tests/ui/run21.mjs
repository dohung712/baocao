// Kiểm thử D134 nút "Tải 5 ảnh" đầu trang Sức khỏe (chủ quản):
//  • máy tính: 1 lần bấm → 5 file PNG, tên bắt đầu bằng ngày, đúng cỡ 1800 px · nút khoá lúc chạy rồi trở lại như cũ · thiếu số thì báo tên phần thiếu
//  • iPhone: mở bảng chia sẻ với 5 ảnh; lượt bấm hết hạn thì hiện hộp "Lưu 5 ảnh" · máy chủ báo lỗi thì hiện lý do · NV không thấy nút
//  REAL=<file .anh.json> để vẽ bằng bộ số thật
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { conImg, revImg, staffImg, weekImg } from "../../functions/_shared/export-svg.ts";
const psql = (sql) => execFileSync("psql", ["-h", "/tmp", "-p", "5433", "-U", "postgres", "-d", process.env.TEST_DB || "t1", "-Atc", sql]).toString().trim();
const fake = readFileSync(new URL("./fake-supabase.js", import.meta.url), "utf8"), OUT = process.env.OUT || "/tmp", errors = [];
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());

const mon = (name, fc) => ({ name, fc, actual: fc / 2, target: 60, sl: false, day: "2 tr", hint: "cần mỗi ngày" });
const store = (name) => ({ name, rev: { a: 1800, t: 3000, to: 3450, gap: 1650, need: 183, pace: 82, fc: 84, goal: 115, old: false }, con: { total: 3, now: 1, want: 3, through: today, all: [mon("Phụ kiện", 130), mon("Laptop", 80), mon("Tai nghe", 20)] }, wr: null, wc: null });
const D = { date: today, dow: "T4", through: today, revThrough: today, missing: [], oldCards: [], stores: [store("TGDĐ"), store("Topzone")], end: null, people: [{ name: "Văn An", dept: "TGDĐ", fc: 120, min: 115, need: 0, ok: 2, total: 3, avg: 80 }, { name: "Thị Bình", dept: "Topzone", fc: 90, min: 115, need: 12, ok: 1, total: 3, avg: 60 }] };
const files = process.env.REAL ? JSON.parse(readFileSync(process.env.REAL, "utf8")).files
  : [["1 Doanh thu", revImg(D)], ["2 Thi đua TGDĐ", conImg(D, D.stores[0])], ["3 Thi đua Topzone", conImg(D, D.stores[1])], ["4 Nhân viên và xếp hạng", staffImg(D)], ["5 MỤC TIÊU", weekImg(D)]].map(([n, i]) => ({ name: `${today} ${n}`, ...i }));
const names = files.map((f) => f.name + ".png"), size = (b) => [b.readUInt32BE(16), b.readUInt32BE(20)];
let reply = { status: "success", files, missing: ["Doanh thu Topzone"] }, asked = [];

const CLEAN = "delete from public.memberships where email = 'nv1001@x.vn'; delete from public.staff where id = '1001'";
psql(CLEAN); psql(`insert into public.staff(id, name, dept) values ('1001', 'Nguyễn Thị Lan', 'Topzone'); insert into public.memberships(email, role, staff_id, stores) values ('nv1001@x.vn', 'employee', '1001', '{Topzone}')`);
let b;
async function open(email, opt, init) {
  const ctx = await b.newContext(opt), p = await ctx.newPage(); if (init) await p.addInitScript(init);
  p.on("pageerror", (e) => { if (!/\.is is not a function/.test(e.message)) errors.push("pageerror: " + e.message); });
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push("console: " + m.text()); });
  await p.route(/fonts\.(googleapis|gstatic)|tesseract/, (r) => r.abort());
  await p.route(/cdn\.jsdelivr\.net\/npm\/@supabase/, (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await p.route(/functions\/v1\//, async (r) => {
    const m = JSON.parse(r.request().postData() || "{}").mode; if (m !== "export_files") return r.fulfill({ contentType: "application/json", body: '{"status":"success","items":[]}' });
    asked.push(m); await new Promise((ok) => setTimeout(ok, 500)); return r.fulfill({ contentType: "application/json", body: JSON.stringify(reply) });
  });
  await p.goto("http://localhost:8790/v2/"); await p.fill("#lEmail", email); await p.fill("#lPass", "x"); await p.click("#fPass button[type=submit]");
  await p.waitForSelector("#app:not([hidden])", { timeout: 15000 }); await p.waitForTimeout(700); await p.evaluate(() => { location.hash = "#health"; });   // chờ trang đầu mở xong rồi mới chuyển
  await p.waitForSelector(".hl-nav", { timeout: 10000 }).catch(async (e) => { await p.screenshot({ path: OUT + "/pics-loi.png" }); throw e; }); await p.waitForTimeout(300); return p;
}
const btn = ".hn-top [data-pics]", busy = (p) => p.waitForFunction((s) => document.querySelector(s)?.disabled, btn, { timeout: 5000 }), idle = (p) => p.waitForFunction((s) => { const x = document.querySelector(s); return x && !x.disabled && x.textContent === "Tải tất cả ảnh"; }, btn, { timeout: 30000 });
try {
  b = await chromium.launch({ env: { ...process.env, LC_ALL: "C.UTF-8" } });   // máy thử không đặt ngôn ngữ thì Chrome đổi tên file có dấu thành "download"
  // ---- máy tính
  let p = await open("dohung712@gmail.com", { viewport: { width: 1360, height: 900 } }); const got = []; p.on("download", (d) => got.push(d));
  assert.equal(await p.textContent(btn), "Tải 5 ảnh"); await p.screenshot({ path: OUT + "/pics-pc.png" });
  await p.click(btn); await busy(p);   // nút khoá trong lúc chạy
  await idle(p); await p.waitForTimeout(400);
  assert.deepEqual(got.map((d) => d.suggestedFilename()), names, "1 lần bấm → đủ 5 file, đúng tên"); assert.equal(asked.length, 1, "hỏi máy chủ 1 lần");
  mkdirSync(OUT + "/pics", { recursive: true });
  for (const [i, d] of got.entries()) { const f = `${OUT}/pics/${d.suggestedFilename()}`; await d.saveAs(f); const x = readFileSync(f); assert.equal(x.toString("latin1", 1, 4), "PNG"); assert.deepEqual(size(x), [files[i].w * 1.5, files[i].h * 1.5], "cỡ ảnh " + files[i].name); assert.ok(x.length > 15000, "ảnh có hình"); }
  assert.match(await p.textContent("#toast"), /Đã tải 5 ảnh.*Cho phép.*Chưa có số hôm qua: Doanh thu Topzone/);
  reply = { ...reply, missing: [] }; await p.click(btn); await busy(p); await idle(p); await p.waitForTimeout(300);
  assert.equal(got.length, 10); assert.equal((await p.textContent("#toast")).trim(), "Đã tải 5 ảnh vào thư mục Tải xuống.", "lần sau không nhắc Cho phép nữa");
  reply = { status: "error", message: "Chưa có ảnh BI nào gần đây nên chưa xuất được." }; await p.click(btn); await busy(p); await idle(p);
  assert.match(await p.textContent("#toast"), /Chưa tải được ảnh: Chưa có ảnh BI nào/); assert.equal(got.length, 10); await p.context().close();
  // ---- iPhone: lượt bấm đầu bị từ chối (chờ lâu) → hộp "Lưu 5 ảnh" → bảng chia sẻ
  reply = { status: "success", files, missing: [] };
  p = await open("dohung712@gmail.com", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1" }, () => {
    window.__share = []; navigator.canShare = () => true; navigator.share = async (d) => { window.__share.push(d.files.map((f) => f.name + "|" + f.type)); if (window.__share.length === 1) throw new DOMException("x", "NotAllowedError"); };
  });
  let dl = 0; p.on("download", () => dl++); await p.screenshot({ path: OUT + "/pics-iphone.png" });
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "không tràn ngang");
  await p.tap(btn); await p.waitForSelector("[data-pshare]", { timeout: 20000 }); await p.screenshot({ path: OUT + "/pics-iphone-hop.png" });
  await p.tap("[data-pshare]"); await p.waitForSelector("[data-pshare]", { state: "detached" }); await idle(p);
  assert.deepEqual(await p.evaluate(() => window.__share), [0, 1].map(() => names.map((n) => n + "|image/png")), "chia sẻ đủ 5 ảnh"); assert.equal(dl, 0);
  assert.match(await p.textContent("#toast"), /Xong 5 ảnh/); await p.tap(btn); await busy(p); await idle(p); assert.equal(await p.evaluate(() => window.__share.length), 3, "bấm kịp thì mở thẳng"); await p.context().close();
  // ---- NV
  p = await open("nv1001@x.vn", { viewport: { width: 412, height: 915 } }); assert.equal(await p.locator(btn).count(), 0, "NV không thấy nút");
  if (errors.length) { console.log(errors.join("\n")); throw new Error("lỗi trang"); }
  console.log("run21 OK");
} finally { await b?.close(); psql(CLEAN); }
