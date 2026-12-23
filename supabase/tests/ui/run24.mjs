// Kiểm thử D139 + D141 Tiếng Anh Topzone (tab riêng, Tiến độ và kết quả):
//  • NV Topzone: có tab Tiếng Anh, thẻ trong Việc hôm nay, học trọn 1 bài (nghe, nói có chấm, đóng vai, kiểm tra), học bù trước; làm sai thì chưa qua; đang học dở mở lại học tiếp
//  • NV TGDĐ: không thấy gì · bị khoá thì trang đăng ký bận ghi đúng lý do · QL: Theo dõi, Miễn, Duyệt cho OFF ca, Tra câu
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { LESSONS, strip } from "../../../v2/js/lib-english.js";
const PORT = process.env.PORT || 8790, OUT = process.env.OUT || "/tmp", errors = [], pushed = [];
const psql = (sql) => execFileSync("psql", ["-h", "/tmp", "-p", "5433", "-U", "postgres", "-d", process.env.TEST_DB || "t1", "-Atc", sql]).toString().trim();
const fake = readFileSync(new URL("./fake-supabase.js", import.meta.url), "utf8");
const IDS = "('ea1','ea2','ea3','ea4')", CLEAN = `select set_config('app.claim_admin', '1', true); delete from public.en_days where staff_id in ${IDS}; delete from public.agent_items where staff_id in ${IDS}; delete from public.shift_overrides where staff_id in ${IDS}; delete from public.shifts where staff_id in ${IDS}; delete from public.memberships where email like 'ea_@x.vn'; delete from public.staff where id in ${IDS}`;
psql(CLEAN);
psql(`insert into public.staff(id, name, dept) values ('ea1', 'Nguyễn Thị Mai', 'Topzone'), ('ea2', 'Trần Văn Bình', 'Topzone'), ('ea3', 'Lê Thu Hà', 'TGDĐ'), ('ea4', 'Phạm Quốc Cường', 'Topzone');
  insert into public.memberships(email, role, staff_id, stores) values ('ea1@x.vn', 'employee', 'ea1', '{Topzone}'), ('ea2@x.vn', 'employee', 'ea2', '{Topzone}'), ('ea3@x.vn', 'employee', 'ea3', '{TGDĐ}'), ('ea4@x.vn', 'employee', 'ea4', '{Topzone}');
  select set_config('app.claim_admin', '1', true);
  insert into public.memberships(email, role, stores) values ('ea8@x.vn', 'manager', '{Topzone}');
  insert into public.settings(key, value) values ('EN_RULE', '{"from": "2026-01-01", "hm": "23:59"}'), ('SHIFT_SLOTS', '["07:30-09:00","09:00-12:00","12:00-15:00","15:00-18:00","18:00-21:00","21:00-22:00"]') on conflict (key) do update set value = excluded.value;
  insert into public.shifts(staff_id, d, slots, hours, source) select s, public.vn_today(), '{2,3}', 6, 'test' from unnest(array['ea1','ea2','ea3','ea4']) s;
  insert into public.en_days(staff_id, d, n) values ('ea1', public.vn_today() - 1, 1);`);
// ea2: tuần trước quên 4 ngày → khoá và vào Duyệt
psql(`insert into public.en_days(staff_id, d, n) select 'ea2', date_trunc('week', public.vn_today())::date - 7 + g, g + 1 from generate_series(0, 3) g;
  insert into public.shifts(staff_id, d, slots, hours, source) select s, x, '{2,3}', 6, 'test' from (values ('ea1', public.vn_today() - 1)) v(s, x) on conflict do nothing;
  insert into public.shifts(staff_id, d, slots, hours, source) select 'ea2', date_trunc('week', public.vn_today())::date - 7 + g, '{2,3}', 6, 'test' from generate_series(0, 3) g on conflict do nothing;
  select public.en_tick();`);
const VOICE = `(() => { window.__said = []; const S = { cancel() {}, getVoices: () => [{ name: "Samantha", lang: "en-US" }], addEventListener() {}, speak(u) { window.__said.push(u.text + (u.rate < 0.7 ? "|cham" : "")); setTimeout(() => u.onend && u.onend(), 5); } };
  Object.defineProperty(window, "speechSynthesis", { value: S, configurable: true }); window.SpeechSynthesisUtterance = function (t) { this.text = t; };
  window.webkitSpeechRecognition = window.SpeechRecognition = function () { this.start = () => setTimeout(() => { if (window.__mic) this.onresult({ results: [[{ transcript: window.__mic }]] }); else this.onerror({ error: window.__err || "no-speech" }); this.onend(); }, 20); this.stop = () => {}; }; })();`;
let b; const phone = { width: 390, height: 844 };
async function open(email, vp = phone) {   // chặn sw.js: tải lại trang mà qua sw thì thư viện giả không được dùng
  const p = await (await b.newContext({ viewport: vp, serviceWorkers: "block" })).newPage(); await p.addInitScript(VOICE);
  p.on("pageerror", (e) => { if (!/\.is is not a function/.test(e.message)) errors.push(e.message); });
  await p.route(/fonts\.(googleapis|gstatic)|tesseract/, (r) => r.abort());
  await p.route(/cdn\.jsdelivr\.net\/npm\/@supabase/, (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await p.route(/functions\/v1\//, (r) => { const d = JSON.parse(r.request().postData() || "{}"); if (d.mode === "send") pushed.push(d); return r.fulfill({ contentType: "application/json", body: '{"status":"success","message":"Đã gửi"}' }); });
  await p.goto(`http://localhost:${PORT}/v2/`); await p.fill("#lEmail", email); await p.fill("#lPass", "x"); await p.click("#fPass button[type=submit]");
  await p.waitForSelector("#app:not([hidden])", { timeout: 15000 }); return p;
}
const BY = new Map(LESSONS.flatMap((l) => l.p.map(([en, vi]) => [en, strip(vi)]))), RE = new Map([...BY].map(([a, c]) => [c, a])), QA = new Map(LESSONS.flatMap((l) => l.q.map((q) => [q[0], q[1]])));
// Trả lời phần kiểm tra: đúng hết, hoặc sai `bad` câu
async function answer(p, bad = 0) {
  for (let k = 0; k < 8; k++) {
    await p.waitForSelector(`.en-opts button:not([disabled])`); const cap = await p.textContent(".en-quiz .en-cap"); let right;
    if (/Nghe/.test(cap)) right = BY.get(await p.locator(".en-quiz [data-say]").first().getAttribute("data-say")); else { const ask = await p.textContent(".en-ask"); right = /Chọn câu/.test(cap) ? RE.get(ask) : QA.get(ask); }
    const opts = await p.locator(".en-opts button").allTextContents(), at = opts.indexOf(right); assert.ok(at >= 0, `không thấy đáp án: ${cap} / ${right} / ${opts}`);
    await p.locator(".en-opts button").nth(k < bad ? (at + 1) % 3 : at).click(); await p.waitForSelector(".en-opts button.y"); if (k === 0 && !bad) await p.screenshot({ path: OUT + "/d139-hoi.png" }); await p.click("[data-x=next]");
  }
}
async function learn(p, n, shots) {
  await p.click(".en-hero [data-lesson]"); await p.waitForSelector(".en-intro"); if (shots) await p.screenshot({ path: OUT + "/d139-mo.png" }); await p.click("[data-x=begin]");
  for (const [en] of LESSONS[n - 1].p) { await p.waitForFunction((t) => document.querySelector(".en-say .en-ear")?.dataset.say === t, en); await p.evaluate((t) => { window.__mic = t; }, en); await p.click("[data-x=mic]"); await p.click("[data-x=next]"); }
  for (const [who, en] of LESSONS[n - 1].d) { await p.waitForSelector(".en-talk"); if (who === "n") { await p.evaluate((t) => { window.__mic = t; }, en); await p.click("[data-x=mic]"); await p.waitForSelector(".en-talk [data-x=next]"); if (shots) await p.screenshot({ path: OUT + "/d139-vai.png" }); } await p.click("[data-x=next]"); }
}
async function nv() {
  const p = await open("ea1@x.vn"); await p.waitForSelector(".ev .en-job", { timeout: 10000 });
  assert.deepEqual((await p.locator("#tabbar button").allTextContents()).map((x) => x.trim()), ["Hôm nay", "Tiếng Anh2", "＋", "Sức khỏe"], "tab có số bài phải học");
  assert.match(await p.textContent(".ev .en-job"), /Học bù Tiếng Anh bài 1.*Còn 2 bài, tính cả bài hôm nay/s); assert.match(await p.textContent(".ev"), /[23] việc cần làm/); await p.screenshot({ path: OUT + "/d139-home.png" });
  await p.click(".ev .en-job"); await p.waitForSelector(".en-hero"); assert.match(await p.textContent(".en-hero"), /Học bù bài ngày.*Bài 1\. Chào khách/s); await p.screenshot({ path: OUT + "/d139-nay.png" });
  // nói sai rồi nói đúng; nghe chậm; thoát giữa chừng mở lại học tiếp
  await p.click(".en-hero [data-lesson]"); await p.click("[data-x=begin]"); await p.waitForSelector(".en-say");
  await p.evaluate(() => { window.__mic = "hello top"; }); await p.click("[data-x=mic]"); await p.waitForFunction(() => /Máy nghe: “hello top”/.test(document.querySelector(".en-msg").textContent)); assert.equal(await p.locator("[data-x=next]").count(), 0, "chưa đạt thì thử lại"); await p.screenshot({ path: OUT + "/d139-noi.png" });
  await p.evaluate(() => { window.__mic = ""; }); await p.click("[data-x=mic]"); await p.waitForFunction(() => /Chưa nghe rõ/.test(document.querySelector(".en-msg").textContent)); await p.click("[data-x=next]");   // 2 lần chưa được thì cho qua
  await p.waitForFunction(() => /2\/6/.test(document.querySelector(".en-top").textContent)); await p.click(".en-two [data-slow]"); assert.ok((await p.evaluate(() => window.__said)).includes("How are you today?|cham"));
  await p.click("[data-x=quit]"); await p.waitForSelector(".en-hero"); assert.equal(await p.textContent(".en-hero [data-lesson]"), "Học tiếp"); await p.click(".en-hero [data-lesson]"); await p.waitForFunction(() => /2\/6/.test(document.querySelector(".en-top").textContent));
  await p.evaluate(() => localStorage.removeItem("thidua-v2-en")); await p.click("[data-x=quit]"); await p.waitForSelector(".en-hero"); await p.evaluate(() => localStorage.removeItem("thidua-v2-en")); await p.click(".en-seg [data-seg=prog]"); assert.match(await p.textContent(".en-prog"), /Còn 30 bài.*Bài 2.*Hôm nay.*Bài 1.*Còn nợ/s); await p.click('.en-cells [data-lesson="2"]'); await p.waitForSelector(".en-intro"); assert.match(await p.textContent(".en-intro"), /Bài 1\./, "còn nợ bài 1 thì mở bài 1 trước"); await p.click("[data-x=quit]"); await p.waitForSelector(".en-prog"); await p.click(".en-seg [data-seg=now]"); await p.waitForSelector(".en-hero");
  await learn(p, 1, true); await answer(p, 3); await p.waitForSelector(".en-end.bad"); assert.match(await p.textContent(".en-end"), /63%.*Câu cần xem lại/s); assert.equal(psql("select count(*) from public.en_days where staff_id = 'ea1' and done_at is not null"), "0", "chưa đạt 80% thì chưa ghi"); await p.screenshot({ path: OUT + "/d139-sai.png", fullPage: true });
  await p.click("[data-x=redo]"); await answer(p); await p.waitForSelector(".en-end.ok"); assert.match(await p.textContent(".en-end"), /100%.*Đã học bù bài 1\. Còn 1 bài/s);
  await p.click("[data-x=quit]"); await p.waitForFunction(() => /Bài 2\./.test(document.querySelector(".en-hero")?.textContent || "")); assert.match(await p.textContent(".en"), /Tuần này bạn quên 1 lần|Đã học 1\/30/);
  await learn(p, 2); await answer(p); await p.waitForSelector(".en-end.ok"); assert.equal(await p.locator("#tabbar .badge").count(), 0, "học hết thì tab hết số"); await p.click("[data-x=prog]"); await p.waitForSelector(".en-prog"); await p.click("[data-seg=now]"); await p.waitForFunction(() => /xong bài hôm nay/.test(document.querySelector(".en-hero")?.textContent || ""));
  assert.equal(psql("select string_agg(n || ':' || score, ',' order by n) from public.en_days where staff_id = 'ea1' and done_at is not null"), "1:100,2:100");
  await p.click(".en-go"); await p.waitForFunction(() => /Đúng trung bình100%Đúng hạn1\/2/.test(document.querySelector(".en-prog")?.textContent || ""));
  assert.match(await p.textContent(".en-prog"), /Còn 28 bài.*2\/30 bài.*Kết quả từng bài.*Bài 2.*100%.*Bài 1.*học bù.*100%.*28 bài sắp tới/s); assert.deepEqual(await p.locator(".en-cells button").evaluateAll((l) => l.slice(0, 3).map((x) => x.className)), ["late", "ok", ""]);
  assert.equal(await p.locator(".en-cells button").count(), 30); await p.screenshot({ path: OUT + "/d140-tiendo.png", fullPage: true });
  await p.click('.en-cells [data-lesson="7"]'); await p.waitForSelector(".en-intro"); assert.match(await p.textContent(".en-intro"), /Bài 7\..*chưa tính vào tiến độ/s); await p.click("[data-x=quit]"); await p.waitForSelector(".en-prog");
  await p.click("[data-seg=find]"); await p.fill("#enQ", "hoan thue"); assert.match(await p.textContent(".en-found"), /we don't offer tax refund/); await p.locator(".en-ph").first().click(); assert.match((await p.evaluate(() => window.__said)).at(-1), /tax refund/); await p.screenshot({ path: OUT + "/d139-tra.png" });
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "không tràn ngang");
  await p.click("#tabbar [data-page=today]"); await p.waitForSelector(".ev"); await p.waitForFunction(() => !document.querySelector(".ev .en-job")); await p.context().close();
}
async function other() {   // TGDĐ không có tab; máy không cho micro thì tự đọc; bị khoá ghi đúng lý do
  const p = await open("ea3@x.vn"); await p.waitForSelector(".ev"); assert.equal(await p.locator("#tabbar button").count(), 3); assert.equal(await p.locator(".en-job, [data-go=english]").count(), 0); await p.context().close();
  const q = await open("ea4@x.vn"); await q.waitForSelector(".en-job"); await q.click("#tabbar [data-page=english]"); await q.click(".en-hero [data-lesson]"); await q.click("[data-x=begin]"); await q.evaluate(() => { window.__mic = ""; window.__err = "not-allowed"; });
  await q.click("[data-x=mic]"); await q.waitForSelector("[data-x=aloud]"); await q.click("[data-x=aloud]"); await q.click("[data-x=next]"); await q.waitForFunction(() => /2\/6/.test(document.querySelector(".en-top").textContent)); await q.context().close();
  const r = await open("ea2@x.vn"); await r.waitForSelector(".en-job"); await r.click("#tabbar [data-page=english]"); await r.waitForSelector(".en-hero"); assert.match(await r.textContent(".en"), /Đang bị khoá đăng ký bận/); await r.click(".en-rule summary"); await r.screenshot({ path: OUT + "/d139-khoa.png", fullPage: true });
  await r.click("#tabbar [data-page=today]"); await r.locator(".hn-jobs summary").click(); await r.locator('.td-app[data-go="cv:busy"]').click(); await r.waitForSelector(".bw-weeks"); await r.click(`[data-bw="${psql("select date_trunc('week', public.vn_today())::date + 7")}"]`);
  await r.waitForFunction(() => /Bạn quên bài Tiếng Anh từ 2 lần trong tuần/.test(document.querySelector(".bw")?.textContent || "")).catch(async () => { throw new Error("chưa ghi lý do khoá: " + (await r.textContent(".bw")).slice(0, 300)); }); await r.context().close();
}
async function ql() {
  // D141: QL có tab riêng; bấm ngay lúc Hôm nay còn đang tải thì trang cũ không được vẽ đè
  const y = await open("ea8@x.vn", { width: 360, height: 740 }); await y.click("#tabbar [data-page=english]"); await y.waitForSelector(".en-track"); assert.deepEqual((await y.locator("#tabbar button").allTextContents()).map((x) => x.replace(/\d+$/, "").trim()), ["Hôm nay", "Sức khỏe", "Nhân viên", "Việc", "Ca", "Tiếng Anh"]);
  assert.deepEqual(await y.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, [...document.querySelectorAll("#tabbar button")].every((x) => x.scrollWidth <= x.clientWidth + 1)]), [true, true], "6 tab vừa máy 360px"); await y.screenshot({ path: OUT + "/d140-ql360.png" }); await y.context().close();
  // chủ quản xem như NV: mở bài được, không ghi kết quả
  const v = await open("dohung712@gmail.com"); await v.evaluate(() => localStorage.setItem("thidua-v2-viewas", JSON.stringify({ role: "employee", staff_id: "ea1" }))); await v.goto(`http://localhost:${PORT}/v2/#english`); await v.reload(); await v.waitForSelector(".en-hero [data-lesson]"); await v.click(".en-hero [data-lesson]"); await v.waitForSelector(".en-intro"); assert.match(await v.textContent(".en-intro"), /xem thử, tool không ghi kết quả/); await v.context().close();
  const p = await open("dohung712@gmail.com"); await p.waitForSelector(".hn-top"); await p.click("#tabbar [data-page=english]"); await p.waitForSelector(".en-track", { timeout: 10000 });
  const t = await p.textContent(".en-track"); assert.match(t, /bạn quên từ 4 lần trong tuần/); assert.match(t, /Văn Bình.*Nợ 4 bài/s); assert.doesNotMatch(t, /Thu Hà/); await p.screenshot({ path: OUT + "/d139-ql.png", fullPage: true });
  await p.click("[data-remind]"); await p.waitForTimeout(300); assert.ok(pushed.at(-1).ids.includes("ea2"));
  await p.click('.en-p[data-k="ea2"] summary'); await p.locator('.en-p[data-k="ea2"] [data-excuse]').last().click(); await p.locator(".modal .btn.primary").click(); await p.waitForTimeout(700);
  assert.equal(psql("select string_agg(coalesce(miss_n::text, '-'), ',' order by n) from public.en_days where staff_id = 'ea2' and missed_at is not null"), "-,1,2,3", "miễn 1 lần thì đếm lại");
  await p.click('.en-p[data-k="ea2"] summary'); await p.locator('.en-p[data-k="ea2"] [data-excuse]').last().click(); await p.locator(".modal .btn.primary").click(); await p.waitForTimeout(700); assert.equal(psql("select max(miss_n) from public.en_days where staff_id = 'ea2'"), "4");
  // QL xem thử bài kiểm tra giữa kỳ: không ghi gì
  await p.click("[data-seg=path]"); await p.click('[data-lesson="15"]'); await p.waitForSelector(".en-intro"); assert.match(await p.textContent(".en-intro"), /Kiểm tra giữa kỳ.*16 câu hỏi.*không ghi kết quả/s); assert.equal(await p.isVisible(".page-h h1"), false, "đang học thì ẩn đầu trang");
  await p.click("[data-x=begin]"); await p.waitForFunction(() => /1\/8/.test(document.querySelector(".en-top").textContent)); await p.click("[data-x=quit]"); await p.waitForSelector(".en-seg button.on");
  assert.equal(psql("select status from public.agent_items where kind = 'en_off' and staff_id = 'ea2'"), "open", "bỏ miễn thì mục cho OFF ca mở lại ở Duyệt");
  await p.goto(`http://localhost:${PORT}/v2/#duyet`); await p.waitForSelector(".ag-card"); const c = p.locator(".ag-card", { hasText: "cho OFF ca" }).first(); assert.match(await c.textContent(), /Văn Bình.*lần 4 trong tuần/s); await c.locator("[data-ask=offday]").click(); await p.waitForSelector("#agDue"); await p.waitForTimeout(400); await p.screenshot({ path: OUT + "/d139-duyet.png" }); await p.click("#agOk"); await p.waitForTimeout(800);
  assert.equal(psql("select cardinality(slots) from public.shifts where staff_id = 'ea2' and d = public.vn_today() + 1"), "0", "ca ngày mai thành OFF"); await p.context().close();
}
try {
  b = await chromium.launch(); const only = process.argv[2];
  if (!only || only === "nv") await nv(); if (!only || only === "other") await other(); if (!only || only === "ql") await ql();
  assert.deepEqual(errors, []); console.log("✅ run24 D139 + D141 OK");
} finally { await b?.close(); psql(CLEAN + "; delete from public.settings where key = 'EN_RULE'"); }
