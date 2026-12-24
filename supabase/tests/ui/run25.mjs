// Kiểm thử D149 "nhân viên không thấy việc, không thấy việc trễ". Chạy hết, hoặc 1 phần: node run25.mjs viec dem mang moi noi yeu ql
//  • viec: việc nợ 5 ngày vẫn hiện, việc bỏ lỡ và nộp trễ 7 ngày qua hiện ngay, nhắc quá hạn màu đỏ, việc bạn cùng ca làm ghi tên, 4 ô đếm, số trên tab; không trễ cũng ghi rõ; ngày nghỉ, chưa có lịch ca
//  • dem:  để tool mở qua đêm: sáng mở lại, hoặc đang mở lúc 0 giờ, đều ra việc ngày mới
//  • mang: hỏng 1 câu hỏi phụ, hỏng câu hỏi việc, câu hỏi bị treo → vẫn thấy việc, tự tải lại, số cũ không mất
//  • moi:  có bản mới → tự mở lại tool lúc máy để không hoặc lúc đổi trang; đang mở hộp thì không đụng tới
//  • noi:  realtime rớt rồi nối lại → lấy việc đã lỡ · yeu: mở tool lúc mất mạng → chờ mạng rồi tự vào, không đưa ra màn đăng nhập
//  • ql:   dòng việc trễ luôn hiện, có cả việc nợ 5 ngày; mở lại tool thì tự cập nhật
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const PORT = process.env.PORT || 8790, OUT = process.env.OUT || "/tmp", errors = [], URLT = `http://localhost:${PORT}/v2/`;
const psql = (sql) => execFileSync("psql", ["-h", "/tmp", "-p", "5433", "-U", "postgres", "-d", process.env.TEST_DB || "t1", "-Atc", sql]).toString().trim();
const fake = readFileSync(new URL("./fake-supabase.js", import.meta.url), "utf8"), index = readFileSync(new URL("../../../v2/index.html", import.meta.url), "utf8"), VER = Number(index.match(/app\.js\?v=(\d+)/)[1]);
const PEOPLE = { vv1: "Nguyễn Thị Lan", vv2: "Trần Văn Minh", vv3: "Lê Anh", vv4: "Phạm Thu Hà", vv5: "Đỗ Văn Khoa", vv6: "Bùi Ngọc Mai", vv7: "Hồ Gia Bảo", vv8: "Võ Kim Chi", vv9: "Đinh Hải Yến" }, IDS = `(${Object.keys(PEOPLE).map((x) => `'${x}'`).join(",")})`;
const CLEAN = `select set_config('app.claim_admin', '1', true); delete from public.jobs where staff_id in ${IDS}; delete from public.shift_overrides where staff_id in ${IDS}; delete from public.shifts where staff_id in ${IDS}; delete from public.memberships where staff_id in ${IDS}; delete from public.staff where id in ${IDS}`;
const VN = (hm, d = 0) => `public._vn_ts(public.vn_today() + ${d}, '${hm}')`, END = VN("23:58");
const add = (s, t, due, o = {}) => psql(`insert into public.jobs(title, detail, staff_id, due_at, start_at, proof, photo_min, photo_max, links_min, created_by, combo, status, late_min, note, excused, done_at, done_staff)
  values ('${t}', 'x', '${s}', ${due}, ${o.start || "null"}, '${o.k === "nhac" ? "none" : "photo"}', ${o.k === "nhac" ? 0 : 1}, 6, 0, 'x', ${o.k ? `'{"k":"${o.k}","m":"photo"}'` : "null"}, '${o.st || "todo"}', ${o.late || 0}, '${o.note || ""}', ${!!o.exc}, ${o.at || "null"}, ${o.by ? `'${o.by}'` : "null"})`);
const shift = (s, slots = "{1,2,3}") => psql(`insert into public.shifts(staff_id, d, slots, hours, source) values ('${s}', public.vn_today(), '${slots}', 6, 'test')`);
let b;
const HIDE = () => { let h = false; Object.defineProperty(document, "hidden", { get: () => h }); Object.defineProperty(document, "visibilityState", { get: () => (h ? "hidden" : "visible") }); window.__hide = (v) => { h = v; document.dispatchEvent(new Event("visibilitychange")); }; };
// clock: giờ giả · route: chặn câu hỏi CSDL · init: mã chạy trước tool · chặn sw.js để thư viện giả luôn được dùng
async function open(id, { clock, route, init, page, login = true } = {}) {
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" })).newPage(); p.setDefaultTimeout(12000);
  p.on("pageerror", (e) => { if (!/\.is is not a function/.test(e.message)) errors.push(`${id}: ${e.message}`); });
  await p.route(/fonts\.(googleapis|gstatic)|tesseract/, (r) => r.abort());
  await p.route(/cdn\.jsdelivr\.net\/npm\/@supabase/, (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await p.route(/functions\/v1\//, (r) => r.fulfill({ contentType: "application/json", body: '{"status":"success","message":"Đã gửi","items":[]}' }));
  if (route) await p.route(/__db/, route); if (page) await p.route((u) => u.pathname === "/v2/", page);
  if (clock) await p.clock.install({ time: clock }); await p.addInitScript(HIDE); if (init) await p.addInitScript(init);
  await p.goto(URLT); if (!login) return p;
  await p.fill("#lEmail", id.includes("@") ? id : id + "@x.vn"); await p.fill("#lPass", "x"); await p.click("#fPass button[type=submit]");
  await p.waitForSelector("#app:not([hidden])", { timeout: 15000 }); return p;
}
const ev = (p) => p.evaluate(() => document.querySelector(".ev")?.innerText.replace(/\s*\n\s*/g, " | ") || ""), until = (p, re, ms = 8000) => p.waitForFunction((s) => new RegExp(s, "s").test((document.querySelector(".ev")?.innerText || "").replace(/\s*\n\s*/g, " | ")), re.source, { timeout: ms }).catch(async () => assert.fail(`chờ ${re} mà thấy: ${await ev(p)}`));
const sql = (r) => decodeURIComponent(r.request().postData() || r.request().url());
const vnDay = (d = 0) => new Date(Date.now() + 7 * 36e5 + d * 864e5).toISOString().slice(0, 10);

const PARTS = {
  async viec() {
    shift("vv1");
    add("vv1", "Chạy RS Laptop", VN("09:00", -5), { k: "td" }); add("vv1", "🧹 Đăng ký lịch vệ sinh", VN("20:00", -1), { k: "nhac" }); add("vv1", "Báo cáo truyền thông", END, { k: "tt" });
    add("vv1", "Check đơn", VN("00:30"), { k: "dau", st: "done", at: VN("00:20"), by: "vv2", note: "Trần Văn Minh đã làm cho cả ca" });
    add("vv1", "Tủ phone", VN("10:00", -3), { st: "missed" }); add("vv1", "Chấm hình Ảnh", VN("21:00", -2), { k: "cuoi", st: "done", late: 35, at: VN("21:35", -2), by: "vv1" });
    add("vv1", "Bạn khác nộp trễ", VN("21:00", -2), { k: "tt", st: "done", late: 50, at: VN("21:50", -2), by: "vv2", note: "Trần Văn Minh đã làm cho cả ca" }); add("vv1", "Việc tuần sau", VN("20:00", 2)); add("vv1", "Lần 1 đã báo lại", VN("10:00", -4), { st: "missed", note: "Quá hạn lần 1, đã báo lần 2, hạn 21:00" });
    const p = await open("vv1"); await until(p, /Việc trễ 7 ngày qua: 1 lần nộp trễ, 1 lần bỏ lỡ/); const t = await ev(p);
    assert.match(t, /2 \| Đang trễ \| 1 \| Cần làm \| 1 \| Đã xong \| 1 \| Sắp tới/, t); assert.match(t, /Đang trễ 2 việc, làm ngay.*Thi đua · 0\/1 mục.*trễ 5 ngày|trễ 4 ngày/, "việc nợ 5 ngày phải thấy");
    assert.match(t, /Đăng ký lịch vệ sinh, trễ/); assert.equal(await p.locator(".ev .e-nhac.bad").count(), 1); assert.match(t, /Đã xong hôm nay.*Đầu ca.*Văn Minh làm cho cả ca/); assert.match(t, /Tủ phone.*bỏ lỡ.*Bỏ lỡ/); assert.match(t, /Cuối ca.*nộp trễ 35 phút/);
    assert.doesNotMatch(t, /Bạn khác nộp trễ|nộp trễ 50|Lần 1 đã báo lại/, "không tính việc bạn khác nộp, không đếm 2 lần");
    assert.equal((await p.textContent('#tabbar [data-page="today"]')).trim(), "Việc hôm nay3", "số trên tab"); await p.screenshot({ path: OUT + "/d149-viec.png", fullPage: true });
    await p.click('[data-jump="next"]'); assert.equal(await p.locator('.ev details[data-k="jobs2"]').evaluate((d) => d.open), true); assert.match(await ev(p), /Việc tuần sau/);
    await p.click(".ev .jb-card"); await p.waitForSelector("#modal:not([hidden])"); assert.match(await p.textContent("#modal"), /Chạy RS Laptop/); await p.click("#modal [data-v=cancel]");
    // tải lại bằng tay; mục đang mở giữ nguyên
    add("vv1", "Việc mới giao", END); await p.click('.ev [data-wk="reload"]'); await until(p, /2 \| Cần làm.*Việc mới giao/); assert.equal(await p.locator('.ev details[data-k="jobs2"]').evaluate((d) => d.open), true, "mục đang mở vẫn mở"); await p.context().close();
    // chưa có lịch ca · đi làm mà không có việc · ngày nghỉ
    const q = await open("vv2"); await until(q, /Chưa thấy lịch ca hôm nay của bạn nên chưa có việc theo ca\. Có đi làm\? Bấm để sửa ca.*Không có việc nào nộp trễ hay bỏ lỡ/); assert.equal(await q.locator("#tabbar .badge").count(), 0); await q.context().close();
    shift("vv3"); const r = await open("vv3"); await until(r, /Hôm nay bạn chưa có việc nào/); await r.context().close();
    psql("update public.shifts set slots = '{}' where staff_id = 'vv3'"); const s = await open("vv3"); await until(s, /Hôm nay bạn nghỉ, không có việc/); await s.context().close();
  },
  async dem() {
    // 1. tối qua mở tool, sáng nay mở lại máy
    add("vv4", "Báo cáo hôm qua", VN("23:00", -1), { k: "cuoi" }); const t0 = Date.parse(`${vnDay(-1)}T21:30:00+07:00`), p = await open("vv4", { clock: new Date(t0) }); await until(p, /Trong hôm nay|1 \| Cần làm/);
    await p.evaluate(() => window.__hide(true)); psql("update public.jobs set status = 'done', done_at = now(), done_staff = 'vv4' where staff_id = 'vv4'"); add("vv4", "Truyền thông mới", END, { k: "tt" }); shift("vv4");
    await p.clock.fastForward(Date.now() - t0); await p.evaluate(() => window.__hide(false)); await until(p, /1 \| Cần làm.*Truyền thông mới/); assert.match(await p.textContent(".hn-top"), new RegExp(`${Number(vnDay().slice(8))}/${Number(vnDay().slice(5, 7))}`), "đổi sang ngày mới"); await p.context().close();
    // 2. đang mở lúc 0 giờ: không chạm vào cũng ra việc ngày mới
    const m = Date.parse(`${vnDay()}T00:00:00+07:00`), q = await open("vv5", { clock: new Date(m - 40e3) }); await until(q, /Chưa thấy lịch ca hôm nay/); add("vv5", "Việc sau 0 giờ", END); shift("vv5");
    await q.clock.fastForward(62e3); await q.waitForTimeout(300); await q.clock.fastForward(16e3); await until(q, /Việc sau 0 giờ/); await q.context().close();
  },
  async mang() {
    add("vv6", "Việc cần thấy", END, { k: "tt" }); shift("vv6");
    // câu hỏi phụ hỏng 1 lần: vẫn thấy việc, bấm vào nộp được
    let n = 0; const p = await open("vv6", { route: (r) => (/job_types/.test(sql(r)) && n++ < 1 ? r.abort() : r.continue()) }); await until(p, /1 \| Cần làm.*Truyền thông/); await p.click(".ev .jb-card"); await p.waitForSelector("#modal:not([hidden])"); await p.context().close();
    // câu hỏi việc hỏng: nói rõ, tự tải lại sau 3 giây; đang có danh sách mà mất mạng thì giữ danh sách cũ
    let bad = true; const q = await open("vv6", { route: (r) => (/"jobs"|public\.jobs|from jobs/.test(sql(r)) && bad ? r.abort() : r.continue()) }); await until(q, /Chưa tải được việc của bạn\..*Mất kết nối mạng, thử lại sau\. Tool đang tự tải lại/); await q.screenshot({ path: OUT + "/d149-mang.png" }); bad = false;
    await until(q, /1 \| Cần làm.*Truyền thông/, 14000); bad = true; await q.click('.ev [data-wk="reload"]'); await until(q, /Đây là danh sách lúc \d\d:\d\d, tool đang tự tải lại.*1 \| Cần làm/); bad = false; await until(q, /Việc hôm nay \| Cập nhật \d\d:\d\d, tải lại \| 0 \| Đang trễ/, 14000); await q.context().close();
    // số doanh thu, thi đua treo mãi: việc vẫn hiện
    const s = await open("vv6", { route: (r) => (/score_board|bi_files|leaderboard/.test(sql(r)) ? null : r.continue()) }); await until(s, /1 \| Cần làm.*Truyền thông/); await s.context().close();
    // câu hỏi việc treo mãi 1 lần: quá 15 giây thì bỏ, tự hỏi lại
    let k = 0; const u = await open("vv6", { init: "window.__get = true", clock: new Date(), route: (r) => (/public\.jobs|"jobs"|from jobs/.test(sql(r)) && k++ < 1 ? null : r.continue()) }); await u.waitForTimeout(800); assert.match(await ev(u), /Đang tải việc của bạn/); await u.clock.runFor(17e3); await until(u, /1 \| Cần làm.*Truyền thông/); assert.ok(k > 1); await u.context().close();
  },
  async moi() {
    let newer = false, asks = 0; const page = (r) => { asks++; return r.fulfill({ contentType: "text/html", body: newer ? index.replace(`app.js?v=${VER}`, `app.js?v=${VER + 1}`) : index }); };
    const p = await open("vv7", { clock: new Date(), page }), ver = () => p.evaluate(() => [window.__cu === 1, document.querySelector('script[src*="app.js?v="]').src.split("v=")[1], location.hash]);
    await until(p, /Chưa thấy lịch ca/); await p.evaluate(() => { window.__cu = 1; }); await p.clock.runFor(130e3); await p.waitForTimeout(200); assert.deepEqual(await ver(), [true, String(VER), "#today"], "không có bản mới thì thôi");
    newer = true; const a0 = asks; await p.clock.runFor(31 * 60e3); await p.waitForFunction((v) => document.querySelector('script[src*="app.js?v="]')?.src.endsWith("=" + v), VER + 1, { timeout: 10000 }); await until(p, /Chưa thấy lịch ca/); assert.deepEqual(await ver(), [false, String(VER + 1), "#today"], "máy để không: tự mở lại"); assert.ok(asks > a0);
    await p.context().close(); newer = false;
    // đang mở hộp: không đụng tới · đóng hộp, đổi trang: mở lại ngay ở trang vừa chọn
    const q = await open("vv7", { clock: new Date(), page }), vq = () => q.evaluate(() => [window.__cu === 1, document.querySelector('script[src*="app.js?v="]').src.split("v=")[1], location.hash]); await until(q, /Chưa thấy lịch ca/); await q.evaluate(() => { window.__cu = 1; }); newer = true;
    await q.click("#btnQuick"); await q.waitForSelector("#modal:not([hidden])"); await q.clock.runFor(40 * 60e3); await q.waitForTimeout(300); assert.deepEqual(await vq(), [true, String(VER), "#today"], "đang mở hộp thì không mở lại tool");
    await q.keyboard.press("Escape"); await q.waitForTimeout(200); await q.click('#tabbar [data-page="health"]'); await q.waitForFunction((v) => document.querySelector('script[src*="app.js?v="]')?.src.endsWith("=" + v), VER + 1, { timeout: 10000 }); assert.deepEqual((await vq()).slice(1), [String(VER + 1), "#health"]); await q.context().close();
  },
  async noi() {
    shift("vv8"); const p = await open("vv8", { clock: new Date() }); await until(p, /Hôm nay bạn chưa có việc nào/); await p.clock.runFor(35e3);
    await p.evaluate(() => window.__sub("CHANNEL_ERROR")); add("vv8", "Việc giao lúc rớt mạng", END); await p.clock.runFor(3000); assert.doesNotMatch(await ev(p), /rớt mạng/); await p.evaluate(() => window.__sub("SUBSCRIBED")); await until(p, /Việc giao lúc rớt mạng/);
    // ở trang khác: số trên tab cũng đổi
    await p.click('#tabbar [data-page="health"]'); add("vv8", "Việc thứ 2", END); await p.clock.runFor(35e3); await p.evaluate(() => { window.__sub("CLOSED"); window.__sub("SUBSCRIBED"); }); await p.clock.runFor(4000); await p.waitForFunction(() => /2$/.test(document.querySelector('#tabbar [data-page="today"]').textContent.trim()), null, { timeout: 6000 }); await p.context().close();
  },
  async yeu() {
    add("vv9", "Việc khi có mạng", END); const init = `if (!sessionStorage.getItem("co-mang")) { localStorage.setItem("thidua-v2-auth", "{}"); localStorage.setItem("fake-email", "vv9@x.vn"); window.__offline = true; }`;
    const p = await open("vv9", { init, login: false }); await p.waitForSelector("#btnRetry", { timeout: 8000 }); assert.equal(await p.isVisible("#login"), false, "không đưa ra màn đăng nhập"); assert.match(await p.textContent("#boot"), /Mất kết nối mạng, thử lại sau\.\s*Tool tự mở lại khi có mạng/); await p.screenshot({ path: OUT + "/d149-yeu.png" });
    await p.evaluate(() => { window.__offline = false; dispatchEvent(new Event("online")); }); await until(p, /Việc khi có mạng/, 15000); await p.context().close();
    const q = await open("vv9", { login: false }); await q.waitForSelector("#login:not([hidden])", { timeout: 8000 }); await q.context().close();   // chưa đăng nhập thì vẫn ra màn đăng nhập
  },
  async ql() {
    psql("delete from public.jobs where due_at < now() and status = 'todo'"); const p = await open("dohung712@gmail.com", { clock: new Date() }); await p.waitForSelector(".hn-late.ok:not([hidden])", { timeout: 15000 }); assert.match(await p.textContent(".hn-late"), /^0việc nhân viên đang trễ7 ngày qua: \d+ việc nộp trễ, \d+ việc bỏ lỡ/); await p.screenshot({ path: OUT + "/d149-ql0.png" });
    add("vv1", "Chạy RS nợ lâu", VN("09:00", -5), { k: "td" }); await p.evaluate(() => window.__hide(true)); await p.clock.runFor(30e3); await p.evaluate(() => window.__hide(false)); await p.waitForFunction(() => /^1việc nhân viên đang trễ.*Thị Lan 1/s.test(document.querySelector(".hn-late")?.textContent || ""), null, { timeout: 8000 }); assert.equal(await p.locator(".hn-late.ok").count(), 0);
    await p.waitForFunction(() => /Thị Lan.*1 việc quá hạn: Chạy RS nợ lâu/s.test(document.querySelector('[data-k="remind"]')?.textContent || ""), null, { timeout: 8000 });   // Nhắc việc khớp với Việc trễ
    await p.click(".hn-late"); await p.waitForSelector(".lt-j"); assert.match(await p.locator(".lt > .hn-card").first().textContent(), /Chạy RS nợ lâu/); await p.screenshot({ path: OUT + "/d149-ql.png" });
    add("vv2", "Trễ thêm", VN("09:00", -6)); await p.evaluate(() => window.__hide(true)); await p.clock.runFor(30e3); await p.evaluate(() => window.__hide(false)); await p.waitForFunction(() => /Trễ thêm/.test(document.querySelector(".lt > .hn-card")?.textContent || ""), null, { timeout: 8000 }); await p.context().close();
  },
};
const pick = process.argv.slice(2).filter((x) => PARTS[x]), run = pick.length ? pick : Object.keys(PARTS);
psql(CLEAN + `; insert into public.staff(id, name, dept) values ${Object.entries(PEOPLE).map(([i, n]) => `('${i}', '${n}', 'TGDĐ')`).join(",")}; insert into public.memberships(email, role, staff_id, stores) select id || '@x.vn', 'employee', id, '{TGDĐ}' from public.staff where id in ${IDS};
  insert into public.settings(key, value) values ('SHIFT_SLOTS', '["07:30-09:00","09:00-12:00","12:00-15:00","15:00-18:00","18:00-21:00","21:00-22:00"]') on conflict (key) do update set value = excluded.value`);
let ok = true; b = await chromium.launch();
try { for (const k of run) { await PARTS[k](); console.log("D149", k, "đạt"); } assert.deepEqual(errors, []); console.log("run25: đạt"); } catch (e) { ok = false; console.log("run25 LỖI:", e.message, (e.stack || "").split("\n").find((l) => /run25/.test(l)) || ""); console.log(errors); }
finally { await b.close(); psql(CLEAN); }
process.exit(ok ? 0 : 1);
