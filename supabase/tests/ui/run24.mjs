//  • D146 (phần tu): quản lý tự học, có lưu, không hạn, không thẻ nhắc
//  • D147 (phần mic): học bằng bộ nghe thật chạy trên máy (v2/asr), micro giả phát file giọng đọc: tự dừng, chấm, câu khác không chấm, mạng yếu, từ chối micro. Các phần khác tắt bộ nghe này để thử đường dự phòng
// Kiểm thử D139 + D141 Tiếng Anh Topzone (tab riêng, Tiến độ và kết quả):
//  • NV Topzone: có tab Tiếng Anh, thẻ trong Việc hôm nay, học trọn 1 bài (nghe, nói có chấm, đóng vai, kiểm tra), học bù trước; làm sai thì chưa qua; đang học dở mở lại học tiếp
//  • D144 (phần nho): đầu bài ôn 5 câu cũ chỉ hiện tiếng Việt (nói đúng, nói sai 2 lần, không nhớ, xếp chữ), thoát mở lại không hỏi lại, luyện câu yếu; QL xem nắm bài, kiểm tra miệng 5 tình huống
//  • NV TGDĐ: không thấy gì · bị khoá thì trang đăng ký bận ghi đúng lý do · QL: Theo dõi, Miễn, Duyệt cho OFF ca, Tra câu
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { LESSONS, strip, tiles } from "../../../v2/js/lib-english.js";
const PORT = process.env.PORT || 8790, OUT = process.env.OUT || "/tmp", errors = [], pushed = [];
const psql = (sql) => execFileSync("psql", ["-h", "/tmp", "-p", "5433", "-U", "postgres", "-d", process.env.TEST_DB || "t1", "-Atc", sql]).toString().trim();
const fake = readFileSync(new URL("./fake-supabase.js", import.meta.url), "utf8");
const IDS = "('ea1','ea2','ea3','ea4','ea5','ea6','ea7')", CLEAN = `select set_config('app.claim_admin', '1', true); delete from public.en_days where staff_id in ${IDS}; delete from public.agent_items where staff_id in ${IDS}; delete from public.shift_overrides where staff_id in ${IDS}; delete from public.shifts where staff_id in ${IDS}; delete from public.memberships where email like 'ea_@x.vn'; delete from public.staff where id in ${IDS}`;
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
const TTS = `(() => { window.__said = []; const S = { cancel() {}, getVoices: () => [{ name: "Samantha", lang: "en-US" }], addEventListener() {}, speak(u) { window.__said.push(u.text + (u.rate < 0.7 ? "|cham" : "")); setTimeout(() => u.onend && u.onend(), 5); } };
  Object.defineProperty(window, "speechSynthesis", { value: S, configurable: true }); window.SpeechSynthesisUtterance = function (t) { this.text = t; }; })();`;
const VOICE = TTS + `(() => { Object.defineProperty(window, "DecompressionStream", { value: undefined });   // không có thì tool dùng bộ nhận giọng của trình duyệt
  window.webkitSpeechRecognition = window.SpeechRecognition = function () { this.start = () => setTimeout(() => { if (window.__mic) this.onresult({ results: [[{ transcript: window.__mic }]] }); else this.onerror({ error: window.__err || "no-speech" }); this.onend(); }, 20); this.stop = () => {}; }; })();`;
let b; const phone = { width: 390, height: 844 };
async function open(email, vp = phone, br = b, init = VOICE, before) {   // chặn sw.js: tải lại trang mà qua sw thì thư viện giả không được dùng
  const p = await (await br.newContext({ viewport: vp, serviceWorkers: "block" })).newPage(); await p.addInitScript(init); await before?.(p);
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
  assert.deepEqual((await p.locator("#tabbar button").allTextContents()).map((x) => x.trim()), ["Việc hôm nay", "Tiếng Anh2", "＋", "Sức khỏe"], "tab có số bài phải học");
  assert.match(await p.textContent(".ev .en-job"), /Học bù Tiếng Anh bài 1.*Còn 2 bài, tính cả bài hôm nay/s); assert.match(await p.textContent('.ev [data-jump="open"]'), /^[23]Cần làm$/); await p.screenshot({ path: OUT + "/d139-home.png" });
  await p.click(".ev .en-job"); await p.waitForSelector(".en-hero"); assert.match(await p.textContent(".en-hero"), /Học bù bài ngày.*Bài 1\. Chào khách/s); await p.screenshot({ path: OUT + "/d139-nay.png" });
  // nói sai rồi nói đúng; nghe chậm; thoát giữa chừng mở lại học tiếp
  await p.click(".en-hero [data-lesson]"); await p.click("[data-x=begin]"); await p.waitForSelector(".en-say");
  await p.evaluate(() => { window.__mic = "hello top"; }); await p.click("[data-x=mic]"); await p.waitForFunction(() => /Máy nghe: “hello top”/.test(document.querySelector(".en-msg").textContent)); assert.equal(await p.locator("[data-x=next]").count(), 0, "chưa đạt thì thử lại"); await p.screenshot({ path: OUT + "/d139-noi.png" });
  await p.evaluate(() => { window.__mic = ""; }); await p.click("[data-x=mic]"); await p.waitForFunction(() => /chưa nghe được/.test(document.querySelector(".en-msg").textContent)); await p.click("[data-x=next]");   // 2 lần chưa được thì cho qua
  await p.waitForFunction(() => /2\/6/.test(document.querySelector(".en-top").textContent)); await p.click(".en-two [data-slow]"); assert.ok((await p.evaluate(() => window.__said)).includes("How are you today?|cham"));
  await p.click("[data-x=quit]"); await p.waitForSelector(".en-hero"); assert.equal(await p.textContent(".en-hero [data-lesson]"), "Học tiếp"); await p.click(".en-hero [data-lesson]"); await p.waitForFunction(() => /2\/6/.test(document.querySelector(".en-top").textContent));
  await p.evaluate(() => localStorage.removeItem("thidua-v2-en")); await p.click("[data-x=quit]"); await p.waitForSelector(".en-hero"); await p.evaluate(() => localStorage.removeItem("thidua-v2-en")); await p.click(".en-seg [data-seg=prog]"); assert.match(await p.textContent(".en-prog"), /Còn 30 bài.*Bài 2.*Hôm nay.*Bài 1.*Còn nợ/s); await p.click('.en-cells [data-lesson="2"]'); await p.waitForSelector(".en-intro"); assert.match(await p.textContent(".en-intro"), /Bài 1\./, "còn nợ bài 1 thì mở bài 1 trước"); await p.click("[data-x=quit]"); await p.waitForSelector(".en-prog"); await p.click(".en-seg [data-seg=now]"); await p.waitForSelector(".en-hero");
  await learn(p, 1, true); await answer(p, 3); await p.waitForSelector(".en-end.bad"); assert.match(await p.textContent(".en-end"), /63%.*Câu cần xem lại/s); assert.equal(psql("select count(*) from public.en_days where staff_id = 'ea1' and done_at is not null"), "0", "chưa đạt 80% thì chưa ghi"); await p.screenshot({ path: OUT + "/d139-sai.png", fullPage: true });
  await p.click("[data-x=redo]"); await answer(p); await p.waitForSelector(".en-end.ok"); assert.match(await p.textContent(".en-end"), /100%.*Đã học bù bài 1\. Còn 1 bài/s);
  await p.click("[data-x=quit]"); await p.waitForFunction(() => /Bài 2\./.test(document.querySelector(".en-hero")?.textContent || "")); assert.match(await p.textContent(".en"), /Tuần này bạn quên 1 lần|Đã học 1\/30/);
  await learn(p, 2); await answer(p); await p.waitForSelector(".en-end.ok"); assert.equal(await p.locator("#tabbar [data-page=english] .badge").count(), 0, "học hết thì tab hết số"); await p.click("[data-x=prog]"); await p.waitForSelector(".en-prog"); await p.click("[data-seg=now]"); await p.waitForFunction(() => /xong bài hôm nay/.test(document.querySelector(".en-hero")?.textContent || ""));
  assert.equal(psql("select string_agg(n || ':' || first_score || ':' || tries || ':' || score, ',' order by n) from public.en_days where staff_id = 'ea1' and done_at is not null"), "1:63:2:100,2:100:1:100", "giữ điểm làm lần đầu");
  assert.equal(psql("select count(*) || ',' || count(say) || ',' || min(say) || ',' || (min(due) - public.vn_today()) from public.en_cards where staff_id = 'ea1'"), "12,12,100,1", "điểm nói từng câu, mai mới ôn");
  await p.click(".en-go"); await p.waitForFunction(() => /Đúng trung bình100%Đúng hạn1\/2/.test(document.querySelector(".en-prog")?.textContent || ""));
  assert.match(await p.textContent(".en-prog"), /Còn 28 bài.*2\/30 bài.*Kết quả từng bài.*Bài 2.*100%.*Bài 1.*học bù.*100%.*28 bài sắp tới/s); assert.deepEqual(await p.locator(".en-cells button").evaluateAll((l) => l.slice(0, 3).map((x) => x.className)), ["late", "ok", ""]);
  assert.equal(await p.locator(".en-cells button").count(), 30); await p.screenshot({ path: OUT + "/d140-tiendo.png", fullPage: true });
  await p.click('.en-cells [data-lesson="7"]'); await p.waitForSelector(".en-intro"); assert.match(await p.textContent(".en-intro"), /Bài 7\..*bài này luyện thêm nên chưa tính/s); await p.click("[data-x=quit]"); await p.waitForSelector(".en-prog");
  await p.click("[data-seg=find]"); await p.fill("#enQ", "hoan thue"); assert.match(await p.textContent(".en-found"), /we don't offer tax refund/); await p.locator(".en-ph").first().click(); assert.match((await p.evaluate(() => window.__said)).at(-1), /tax refund/); await p.screenshot({ path: OUT + "/d139-tra.png" });
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "không tràn ngang");
  await p.click("#tabbar [data-page=today]"); await p.waitForSelector(".ev"); await p.waitForFunction(() => !document.querySelector(".ev .en-job")); await p.context().close();
}
// D148: học trước. Trước ngày bắt đầu học luôn 3 bài (thoát giữa chừng, trượt 1 lần), hết lượt trong ngày; tới ngày làm việc thì khỏi học, quản lý thấy đã học trước
async function truoc() {
  psql(`update public.settings set value = value || jsonb_build_object('from', public.vn_today() + 1) where key = 'EN_RULE'; delete from public.en_days where staff_id = 'ea4'`);
  const p = await open("ea4@x.vn"); await p.waitForSelector(".ev"); assert.equal(await p.locator(".en-job").count(), 0); await p.click("#tabbar [data-page=english]"); await p.waitForSelector(".en-hero");
  assert.match(await p.textContent(".en-hero"), /Bắt đầu từ ngày.*Học trước được tính luôn, tới ngày khỏi học lại\. Hôm nay còn học được 3 bài.*Học trước bài 1/s); await p.screenshot({ path: OUT + "/d148-truoc.png" });
  await learn(p, 1); await answer(p, 3); await p.waitForSelector(".en-end.bad"); await p.click("[data-x=redo]"); await answer(p); await p.waitForSelector(".en-end.ok"); assert.match(await p.textContent(".en-end"), /Đã ghi nhận bài 1 học trước/); assert.doesNotMatch(await p.textContent(".en-end"), /không ghi/); await p.screenshot({ path: OUT + "/d148-xong.png" });
  await p.click("[data-x=quit]"); await p.waitForFunction(() => /học trước 1 bài.*còn học được 2 bài.*Học trước bài 2/s.test(document.querySelector(".en-hero")?.textContent || "")); assert.match(await p.textContent(".en-go"), /1\/30/); assert.equal(await p.locator("#tabbar [data-page=english] .badge").count(), 0);
  for (const n of [2, 3]) { await learn(p, n); await answer(p); await p.waitForSelector(".en-end.ok"); await p.click("[data-x=quit]"); await p.waitForFunction((k) => document.querySelector(".en-go")?.textContent.includes(k + "/30"), n); }
  assert.match(await p.textContent(".en-hero"), /học trước 3 bài, đủ cho 3 ngày làm việc tới\. Hôm nay bạn đã học đủ 3 bài/); await p.screenshot({ path: OUT + "/d148-du.png" });
  await p.click(".en-hero [data-lesson]"); await p.waitForSelector(".en-intro"); assert.match(await p.textContent(".en-intro"), /Bài 4\..*đã học đủ 3 bài.*chưa tính/s); await p.click("[data-x=quit]"); await p.waitForSelector(".en-hero");
  assert.equal(psql("select string_agg(n || ':' || first_score || ':' || ahead, ',' order by n) from public.en_days where staff_id = 'ea4'"), "1:63:true,2:100:true,3:100:true");
  psql("update public.settings set value = value || jsonb_build_object('from', public.vn_today()) where key = 'EN_RULE'; update public.en_days set d = d - 1, done_at = done_at - interval '1 day' where staff_id = 'ea4'");   // qua hôm sau
  await p.click("#tabbar [data-page=today]"); await p.waitForSelector(".ev"); await p.click("#tabbar [data-page=english]"); await p.waitForFunction(() => /xong bài hôm nay.*học trước 2 bài.*Học trước bài 4/s.test(document.querySelector(".en-hero")?.textContent || ""));
  await p.click(".en-seg [data-seg=prog]"); await p.waitForSelector(".en-prog"); assert.match(await p.textContent(".en-prog"), /Bài 3.*Học trước.*Bài 1.*học trước/s); await p.screenshot({ path: OUT + "/d148-tiendo.png", fullPage: true });
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await p.context().close();
  const q = await open("dohung712@gmail.com"); await q.waitForSelector(".hn-top"); await q.click("#tabbar [data-page=english]"); await q.waitForSelector(".en-track"); const t = await q.textContent('.en-p[data-k="ea4"]'); assert.match(t, /3\/30 bài.*Đã học trước/s); assert.match(await q.textContent(".en-track"), /Hôm nay 1\/\d bạn đã học/); await q.screenshot({ path: OUT + "/d148-ql.png" }); await q.context().close();
}
// D144: ea5 đã học 3 bài, 18 câu tới hạn, hôm nay bài 4
async function nho() {
  psql(`insert into public.staff(id, name, dept) values ('ea5', 'Lê Bảo Ngọc', 'Topzone'); insert into public.memberships(email, role, staff_id, stores) values ('ea5@x.vn', 'employee', 'ea5', '{Topzone}');
    insert into public.shifts(staff_id, d, slots, hours, source) values ('ea5', public.vn_today(), '{2,3}', 6, 'test');
    insert into public.en_days(staff_id, d, n, done_at, score, first_score, tries, secs) select 'ea5', public.vn_today() - 4 + g, g, now() - interval '2 days', 100, 88, 1, 600 from generate_series(1, 3) g;
    insert into public.en_cards(staff_id, n, i, say, bad, due) select 'ea5', g, k, case when g = 1 and k = 0 then 40 else 90 end, case when g = 1 and k = 0 then '{1}'::int[] else '{}' end, public.vn_today() from generate_series(1, 3) g, generate_series(0, 5) k;`);
  const p = await open("ea5@x.vn"); await p.waitForSelector(".en-job"); await p.click("#tabbar [data-page=english]"); await p.waitForSelector(".en-hero"); assert.match(await p.textContent(".en-hero"), /Bài 4\..*Đầu bài ôn 5 câu cũ/s); await p.click(".en-hero [data-lesson]"); await p.waitForSelector(".en-recall");
  const cur = async () => { const vi = await p.textContent(".en-ask"); return RE.get(vi); }, at = (k) => p.waitForFunction((t) => document.querySelector(".en-top span")?.textContent === t && !document.querySelector(".en-recall [data-x=next]"), k + "/5");
  await at(1); let en = await cur(); assert.ok(en && !(await p.textContent(".en-recall")).includes(en), "không lộ câu tiếng Anh"); assert.equal((await p.evaluate(() => window.__said)).length, 0, "không đọc trước"); await p.screenshot({ path: OUT + "/d144-on.png" });
  const mic = async (t) => { await p.evaluate((x) => { window.__mic = x; }, t); await p.click("[data-x=mic]"); };
  await mic(en); await p.waitForSelector(".en-recall [data-x=next]"); assert.match(await p.textContent(".en-msg"), /bạn nhớ câu này, 3 ngày nữa hỏi lại/); assert.match(await p.textContent(".en-recall"), new RegExp(en.replace(/[?.]/g, "\\$&"))); await p.screenshot({ path: OUT + "/d144-nho.png" }); await p.click("[data-x=next]");
  await at(2); en = await cur(); await mic("banana"); await p.waitForFunction(() => /Máy nghe: “banana”.*thử thêm 1 lần/.test(document.querySelector(".en-msg").textContent)); assert.ok(!(await p.textContent(".en-recall")).includes(en)); await mic(""); await p.waitForFunction(() => /chưa nghe được/.test(document.querySelector(".en-msg").textContent)); assert.equal(await p.locator(".en-recall [data-x=next]").count(), 0, "máy không nghe được thì không tính là sai");
  await mic("banana"); await p.waitForSelector(".en-tiles"); assert.match(await p.textContent(".en-msg"), /Máy nghe: “banana”.*Có thể máy nghe nhầm/); await p.screenshot({ path: OUT + "/d145-nham.png" }); await p.click("[data-x=forgot]"); await p.waitForSelector(".en-recall [data-x=next]"); assert.match(await p.textContent(".en-msg"), /chưa nhớ\. Mai tool hỏi lại/); await mic(en); await p.waitForFunction(() => /Rất tốt/.test(document.querySelector(".en-msg").textContent)); await p.click("[data-x=next]");
  await at(3); await p.click("[data-x=forgot]"); await p.waitForSelector(".en-recall [data-x=next]"); await p.click("[data-x=next]");
  // chỗ ồn: xếp chữ, sai 1 lần rồi đúng
  await at(4); en = await cur(); assert.equal(await p.locator("[data-x=mic]").count(), 1); const W = tiles(en); await p.click("[data-x=tile]"); await p.waitForSelector(".en-tiles"); const put = async (l) => { for (const w of l) await p.locator(".en-tiles button:not([disabled])", { hasText: new RegExp("^" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$") }).first().click(); };
  await put([...W].reverse()); await p.waitForFunction(() => /Chưa đúng thứ tự/.test(document.querySelector(".en-msg").textContent)); await put(W.slice(0, 2)); await p.locator(".en-line button").nth(1).click(); assert.equal(await p.locator(".en-line button").count(), 1, "chạm lại để bỏ ra"); await p.screenshot({ path: OUT + "/d144-xep.png" }); await p.click("[data-x=talk]"); await p.waitForSelector("[data-x=mic]"); await p.click("[data-x=tile]"); await put(W); await p.waitForSelector(".en-recall [data-x=next]"); assert.match(await p.textContent(".en-msg"), /bạn nhớ câu này/);
  // thoát giữa chừng: 4 câu đã hỏi không hỏi lại, chỉ còn 1
  await p.click("[data-x=quit]"); await p.waitForFunction(() => /Đầu bài ôn 1 câu cũ/.test(document.querySelector(".en-hero")?.textContent || "")); await p.click(".en-hero [data-lesson]"); await p.waitForFunction(() => document.querySelector(".en-top span")?.textContent === "1/1"); await mic(await cur()); await p.waitForSelector(".en-recall [data-x=next]"); assert.equal(await p.textContent("[data-x=next]"), "Vào bài mới"); await p.click("[data-x=next]"); await p.waitForSelector(".en-intro"); assert.match(await p.textContent(".en-kept"), /nhớ 1\/1/);
  assert.equal(psql("select string_agg(x, ' ' order by x) from (select (due - public.vn_today()) || ':' || how || ':' || last_ok x from public.en_cards where staff_id = 'ea5' and seen > 0) z"), "1:mic:false 1:xep:false 3:mic:true 3:mic:true 3:xep:true");
  await p.click("[data-x=quit]"); await p.waitForSelector(".en-hero"); await p.click("[data-seg=prog]"); await p.waitForFunction(() => /Nhớ câu cũ3\/5/.test(document.querySelector(".en-skill")?.textContent || "")); assert.match(await p.textContent(".en-skill"), /Nói đúng87%Nhớ câu cũ3\/5Kiểm tra miệngChưa có.*Đọc sai: Welcome.*Luyện 3 câu này/s); await p.screenshot({ path: OUT + "/d144-tiendo.png", fullPage: true });
  await p.click("[data-drill=weak]"); for (let k = 0; k < 3; k++) { await p.waitForFunction((t) => document.querySelector(".en-top span")?.textContent === t && !document.querySelector(".en-recall [data-x=next]"), k + 1 + "/3"); await mic(await cur()); await p.waitForSelector(".en-recall [data-x=next]"); await p.click("[data-x=next]"); } await p.waitForSelector(".en-end"); assert.match(await p.textContent(".en-end"), /Nhớ 3\/3 câu/); await p.click("[data-x=quit]"); await p.waitForSelector(".en-prog");
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await p.context().close();
  // quản lý: nắm bài + kiểm tra miệng
  const q = await open("ea8@x.vn"); await q.click("#tabbar [data-page=english]"); await q.waitForSelector(".en-wk"); assert.match(await q.textContent(".en-wk"), /tuần này0\/1 bạn.*Bảo Ngọc.*Chưa kiểm tra lần nào/s); await q.click('.en-p[data-k="ea5"] summary'); const t = await q.textContent('.en-p[data-k="ea5"]'); assert.match(t, /Nắm bài.*Nói đúng87%Nhớ câu cũ4\/6Làm lần đầu88%Kiểm tra miệngChưa có.*Câu còn yếu.*quên.*88% rồi 100%/s); await q.screenshot({ path: OUT + "/d144-ql.png", fullPage: true });
  await q.click('.en-wk [data-oral="ea5"]'); for (let k = 0; k < 5; k++) { await q.waitForFunction((x) => document.querySelector(".en-top span")?.textContent === x, k + 1 + "/5"); if (k === 1) { await q.screenshot({ path: OUT + "/d144-mieng.png" }); await q.click("[data-x=back]"); await q.waitForSelector(".en-judge .on1"); await q.click('[data-ok="1"]'); } await q.click(`[data-ok="${k < 2 ? 1 : 0}"]`); }
  await q.waitForSelector("[data-flip]"); assert.match(await q.textContent(".en-end"), /Đạt 2\/5/); assert.equal(psql("select count(*) from public.en_oral"), "0", "chưa bấm Lưu thì chưa ghi"); await q.screenshot({ path: OUT + "/d144-kq.png", fullPage: true }); await q.locator("[data-flip]").nth(4).click(); await q.waitForFunction(() => /Đạt 3\/5/.test(document.querySelector(".en-end").textContent)); await q.locator("[data-flip]").nth(4).click(); await q.click("[data-x=save]");
  await q.waitForFunction(() => /1\/1 bạn.*Đã kiểm tra đủ/s.test(document.querySelector(".en-wk")?.textContent || "")); assert.equal(psql("select ok || '/' || total || ' ' || jsonb_array_length(items) from public.en_oral where staff_id = 'ea5'"), "2/5 5"); assert.match(await q.textContent('.en-p[data-k="ea5"] summary'), /Cần kèm thêm: kiểm tra miệng đạt 2\/5/); assert.ok(Number(psql("select count(*) from public.en_cards where staff_id = 'ea5' and how = 'mieng' and due = public.vn_today() + 1")) >= 3, "câu chưa đạt vào phần ôn từ mai");
  await q.click('.en-p[data-k="ea5"] summary'); assert.match(await q.textContent('.en-p[data-k="ea5"] .en-grasp'), /chưa đạt.*Kiểm tra miệng lại/s); assert.equal(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await q.click("[data-seg=path]"); await q.click('[data-lesson="3"]'); await q.waitForSelector(".en-recall"); await q.click("[data-x=skip]"); await q.waitForSelector(".en-intro"); assert.equal(await q.locator(".en-kept").count(), 0); await q.context().close();
  const s = await open("ea5@x.vn"); await s.click("#tabbar [data-page=english]"); await s.click("[data-seg=prog]"); await s.waitForSelector(".en-skill"); assert.match(await s.textContent(".en-skill"), /Kiểm tra miệng2\/5.*đạt 2\/5 ngày/s); await s.context().close();
}
async function other() {   // TGDĐ không có tab; máy không cho micro thì tự đọc; bị khoá ghi đúng lý do
  const p = await open("ea3@x.vn"); await p.waitForSelector(".ev"); assert.equal(await p.locator("#tabbar button").count(), 3); assert.equal(await p.locator(".en-job, [data-go=english]").count(), 0); await p.context().close();
  const q = await open("ea4@x.vn"); await q.waitForSelector(".en-job"); await q.click("#tabbar [data-page=english]"); await q.click(".en-hero [data-lesson]"); await q.click("[data-x=begin]"); await q.evaluate(() => { window.__mic = ""; window.__err = "not-allowed"; });
  await q.click("[data-x=mic]"); await q.waitForSelector("[data-x=aloud]"); await q.click("[data-x=aloud]"); await q.click("[data-x=next]"); await q.waitForFunction(() => /2\/6/.test(document.querySelector(".en-top").textContent)); await q.context().close();
  const r = await open("ea2@x.vn"); await r.waitForSelector(".en-job"); await r.click("#tabbar [data-page=english]"); await r.waitForSelector(".en-hero"); assert.match(await r.textContent(".en"), /Đang bị khoá đăng ký bận/); await r.click(".en-rule summary"); await r.screenshot({ path: OUT + "/d139-khoa.png", fullPage: true });
  await r.click("#tabbar [data-page=today]"); await r.locator(".hn-jobs summary").click(); await r.locator('.td-app[data-go="cv:busy"]').click(); await r.waitForSelector(".bw-weeks"); await r.click(`[data-bw="${psql("select date_trunc('week', public.vn_today())::date + 7")}"]`);
  await r.waitForFunction(() => /Bạn quên bài Tiếng Anh từ 2 lần trong tuần/.test(document.querySelector(".bw")?.textContent || "")).catch(async () => { throw new Error("chưa ghi lý do khoá: " + (await r.textContent(".bw")).slice(0, 300)); }); await r.context().close();
}
async function tu() {   // D146: quản lý tự học, có lưu, không hạn
  psql(`insert into public.staff(id, name, dept) values ('ea6', 'Đỗ Minh Khôi', 'Quản Lý'), ('ea7', 'Võ Thanh Tâm', 'Quản Lý');
    select set_config('app.claim_admin', '1', true); insert into public.memberships(email, role, staff_id, stores) values ('ea6@x.vn', 'manager', 'ea6', '{Topzone}'), ('ea7@x.vn', 'employee', 'ea7', '{Topzone}');`);
  const fit = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(".en-seg button")].every((x) => x.scrollWidth <= x.clientWidth + 1)), segs = async (p) => (await p.locator("[data-seg]").allTextContents()).join("|");
  const learn = async (p) => { await p.click(".en-hero [data-lesson]"); await p.waitForSelector(".en-intro, .en-recall"); if (await p.locator("[data-x=skip]").count()) await p.click("[data-x=skip]"); await p.waitForSelector(".en-intro"); assert.doesNotMatch(await p.textContent(".en-intro"), /xem thử|học thử/); };
  const p = await open("ea6@x.vn", { width: 360, height: 740 }); await p.click("#tabbar [data-page=english]"); await p.waitForSelector(".en-track"); assert.equal(await segs(p), "Theo dõi|Tự học|Tiến độ|Tra câu"); assert.doesNotMatch(await p.textContent(".en-track"), /Minh Khôi|Thanh Tâm/); assert.equal(await fit(p), true, "4 mục vừa máy 360px");
  await p.click("[data-seg=now]"); await p.waitForSelector(".en-hero"); assert.match(await p.textContent(".en-hero"), /Bài tiếp theo của bạn.*Bài 1\..*không có hạn và không tính quên/s); assert.doesNotMatch(await p.textContent(".en-hero"), /Xong trước/); await p.screenshot({ path: OUT + "/d146-tuhoc.png" });
  await learn(p); await p.click("[data-x=quit]"); await p.waitForSelector(".en-hero");
  psql("update public.en_days set done_at = now(), score = 90, secs = 600 where staff_id = 'ea6' and n = 1; insert into public.en_cards(staff_id, n, i, due) select 'ea6', 1, g, public.vn_today() from generate_series(0, 5) g");
  await p.click("[data-seg=prog]"); await p.waitForFunction(() => /1\/30 bài/.test(document.querySelector(".en-prog")?.textContent || "")); const t = await p.textContent(".en-prog"); assert.match(t, /Đã học.*Bài tiếp theo/s); assert.doesNotMatch(t, /Đúng hạn|đúng hạn|Hôm nay|Xong trước/); await p.screenshot({ path: OUT + "/d146-tiendo.png", fullPage: true });
  await p.click('.en-cells [data-lesson="9"]'); await p.waitForSelector(".en-intro"); assert.match(await p.textContent(".en-intro"), /đang học thử/); await p.click("[data-x=quit]"); await p.waitForSelector(".en-prog"); await p.click("[data-seg=now]"); await p.waitForFunction(() => /Bài 2\./.test(document.querySelector(".en-hero")?.textContent || "")); await learn(p);   // có ôn câu cũ, bỏ qua được
  await p.context().close(); assert.equal(psql("select string_agg(n || ':' || free || ':' || (done_at is not null), ' ' order by n) from public.en_days where staff_id = 'ea6'"), "1:true:true 2:true:false");
  // tài khoản nhân viên nhóm Quản Lý: có tab, không có thẻ trong Việc hôm nay, không có số đỏ
  const q = await open("ea7@x.vn"); await q.waitForSelector(".ev"); await q.click("#tabbar [data-page=english]"); await q.waitForSelector(".en-hero"); assert.equal(await segs(q), "Tự học|Tiến độ|Tra câu"); assert.match(await q.textContent(".en-hero"), /không có hạn/); assert.equal(await q.locator("#tabbar [data-page=english] .badge").count(), 0);
  await q.click("#tabbar [data-page=today]"); await q.waitForSelector(".ev"); await q.waitForTimeout(400); assert.equal(await q.locator(".en-job").count(), 0); await q.context().close();
}
async function micro() {
  const SAID = "After early nightfall the yellow lamps would light up.", clip = readFileSync(new URL("../data/en-nghe.wav", import.meta.url)).subarray(44), body = Buffer.concat([Buffer.alloc(32000), clip, Buffer.alloc(32000 * 9)]), h = Buffer.alloc(44), wav = OUT + "/en-mic.wav";
  h.write("RIFF"); h.writeUInt32LE(36 + body.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(body.length, 40); writeFileSync(wav, Buffer.concat([h, body]));
  const c = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${wav}%noloop`] });
  const swap = (p) => p.route(/js\/en-lessons\.js/, async (r) => r.fulfill({ contentType: "text/javascript", body: (await (await r.fetch()).text()).replace("Hello! Welcome to TopZone.", SAID) }));
  const start = async (p) => { await p.goto(`http://localhost:${PORT}/v2/#english`); await p.waitForSelector(".en-hero [data-lesson]"); await p.click(".en-hero [data-lesson]"); await p.click("[data-x=begin]"); await p.waitForFunction((t) => document.querySelector(".en-say .en-ear")?.dataset.say === t, SAID); };
  const btn = (p, re) => p.waitForFunction((x) => new RegExp(x).test(document.querySelector("[data-x=mic]")?.textContent || ""), re, { timeout: 20000 }), msg = (p, re) => p.waitForFunction((x) => new RegExp(x).test(document.querySelector(".en-msg")?.textContent || ""), re, { timeout: 25000 });
  try {
    const good = async () => {
      const p = await open("ea1@x.vn", phone, c, TTS, swap); await start(p); assert.match(await p.textContent(".en-load"), /Đang tải bộ nghe|bấm Cho phép/);
      await p.click("[data-x=mic]"); await btn(p, "Đang nghe"); await p.waitForFunction(() => Number(getComputedStyle(document.querySelector("[data-x=mic]")).getPropertyValue("--lv")) > 0.3); await p.screenshot({ path: OUT + "/d147-nghe.png" }); await msg(p, "Rất tốt, đúng 100%"); await p.screenshot({ path: OUT + "/d147-dung.png" });   // không bấm gì thêm, đọc hết câu là tự dừng
      assert.equal(await p.locator(".en-en .y").count(), 9); assert.deepEqual(await p.evaluate(() => [JSON.parse(localStorage.getItem("v2-nghe")), speechSynthesis.speaking]), [{ mic: 1 }, undefined], "chạy êm thì xoá dấu phòng sập máy"); await p.waitForTimeout(300);
      assert.equal(psql("select string_agg(how || ':' || res || ':' || pct || ':' || (wait > 0 and secs > 3 and ms > 0 and load > 0), ' ') from public.en_mic where staff_id = 'ea1'"), "may:ok:100:true"); assert.equal(psql("select say from public.en_cards where staff_id = 'ea1' and i = 0"), "100");
      await p.click("[data-x=next]"); await p.click("[data-x=mic]"); await btn(p, "Đang nghe"); await p.click(".en-two [data-say]"); await btn(p, "Bấm rồi nói"); assert.equal(await p.textContent(".en-msg"), "", "đang nói mà bấm Nghe thì không tính lần nào");
      await p.click("[data-x=mic]"); await btn(p, "Đang nghe"); await p.waitForTimeout(4600); await p.click("[data-x=mic]"); await msg(p, "Máy nghe thành “after early nightfall.*không chấm lần này"); assert.equal(await p.locator("[data-x=next]").count(), 0);   // chạm lần nữa = nói xong
      assert.equal(psql("select count(*) from public.en_cards where staff_id = 'ea1' and i = 1"), "0", "câu khác thì không ghi điểm"); assert.equal(await p.evaluate(() => document.querySelector("[data-x=mic]").classList.contains("live")), false);
      await p.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("no", "NotAllowedError")); }); await p.click("[data-x=mic]"); await msg(p, "bấm micro lần nữa rồi chọn Cho phép"); await p.click("[data-x=mic]"); await msg(p, "Máy chưa cho tool dùng micro"); assert.equal(await p.locator("[data-x=aloud]").count(), 1, "không có micro thì đọc to theo mẫu");
      assert.equal(p.workers().length, 1); await p.click("[data-x=quit]"); await p.waitForSelector(".en-hero"); await p.click("#tabbar [data-page=today]"); await p.waitForSelector(".ev"); await p.waitForTimeout(300); assert.equal(p.workers().length, 0, "rời trang thì trả bộ nhớ"); await p.context().close();
    };
    const weak = async () => {   // chưa tải được bộ nghe: báo mạng yếu, có mạng lại thì chấm được ngay, lần sau mở không tải nữa
      let cut = true, n = 0; const p = await open("ea4@x.vn", phone, c, TTS, swap); await p.context().route(/v2\/asr\//, (r) => { n++; return cut ? r.abort() : r.continue(); }); await start(p);
      await p.click("[data-x=mic]"); await msg(p, "Mạng yếu, chưa tải xong bộ nghe"); cut = false; await p.click("[data-x=mic]"); await msg(p, "Rất tốt, đúng 100%"); const had = n;
      await p.reload(); await p.waitForSelector(".en-hero [data-lesson]"); await p.click(".en-hero [data-lesson]"); await p.waitForSelector(".en-play"); await p.click("[data-x=mic]"); await msg(p, "đúng|Máy nghe"); assert.ok(had >= 4 && n === had, `lần sau không tải lại (${had}, ${n})`);
      await p.evaluate(() => localStorage.setItem("v2-nghe", JSON.stringify({ n: 2, t: Date.now() }))); assert.equal(await p.evaluate(async () => (await import("/v2/js/nghe.js?sap")).can()), false, "sập 2 lần liền thì nghỉ 7 ngày"); await p.context().close();
    };
    await Promise.all([good(), weak()]);
  } finally { await c.close(); }
}
async function ql() {
  // D141: QL có tab riêng; bấm ngay lúc Hôm nay còn đang tải thì trang cũ không được vẽ đè
  const y = await open("ea8@x.vn", { width: 360, height: 740 }); await y.click("#tabbar [data-page=english]"); await y.waitForSelector(".en-track"); assert.deepEqual((await y.locator("#tabbar button").allTextContents()).map((x) => x.replace(/\d+$/, "").trim()), ["Hôm nay", "Sức khỏe", "Nhân viên", "Việc", "Ca", "Tiếng Anh"]);
  assert.deepEqual(await y.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, [...document.querySelectorAll("#tabbar button")].every((x) => x.scrollWidth <= x.clientWidth + 1)]), [true, true], "6 tab vừa máy 360px"); await y.screenshot({ path: OUT + "/d140-ql360.png" }); await y.context().close();
  // chủ quản xem như NV: mở bài được, không ghi kết quả
  const v = await open("dohung712@gmail.com"); await v.evaluate(() => localStorage.setItem("thidua-v2-viewas", JSON.stringify({ role: "employee", staff_id: "ea1" }))); await v.goto(`http://localhost:${PORT}/v2/#english`); await v.reload(); await v.waitForSelector(".en-hero [data-lesson]"); await v.click(".en-hero [data-lesson]"); await v.waitForSelector(".en-intro"); assert.match(await v.textContent(".en-intro"), /xem thử, tool không ghi kết quả/); await v.context().close();
  psql("insert into public.en_mic(staff_id, how, res, at) select 'ea2', 'may', case when g = 1 then 'ok' else 'NotAllowedError' end, now() - g * interval '1 minute' from generate_series(1, 5) g; insert into public.en_mic(staff_id, how, res) select 'ea4', 'may', 'ok' from generate_series(1, 5)");
  const p = await open("dohung712@gmail.com"); await p.waitForSelector(".hn-top"); await p.click("#tabbar [data-page=english]"); await p.waitForSelector(".en-track", { timeout: 10000 });
  const t = await p.textContent(".en-track"); assert.match(t, /bạn quên từ 4 lần trong tuần/); assert.match(t, /Văn Bình.*Nợ 4 bài/s); assert.doesNotMatch(t, /Thu Hà/); await p.screenshot({ path: OUT + "/d139-ql.png", fullPage: true });
  assert.match(t, /Văn Bình.*Micro chưa nghe được: 4\/5 lần, chưa bấm Cho phép micro/s); assert.equal((t.match(/Micro chưa nghe được/g) || []).length, 1, "bạn nào nghe được thì không báo");
  await p.click("[data-remind]"); await p.waitForTimeout(300); assert.ok(pushed.at(-1).ids.includes("ea2"));
  await p.click('.en-p[data-k="ea2"] summary'); await p.locator('.en-p[data-k="ea2"] [data-excuse]').last().click(); await p.locator(".modal .btn.primary").click(); await p.waitForTimeout(700);
  assert.equal(psql("select string_agg(coalesce(miss_n::text, '-'), ',' order by n) from public.en_days where staff_id = 'ea2' and missed_at is not null"), "-,1,2,3", "miễn 1 lần thì đếm lại");
  await p.click('.en-p[data-k="ea2"] summary'); await p.locator('.en-p[data-k="ea2"] [data-excuse]').last().click(); await p.locator(".modal .btn.primary").click(); await p.waitForTimeout(700); assert.equal(psql("select max(miss_n) from public.en_days where staff_id = 'ea2'"), "4");
  // QL xem thử bài kiểm tra giữa kỳ: không ghi gì
  await p.click("[data-seg=prog]"); await p.waitForFunction(() => /chưa gắn hồ sơ nhân viên/.test(document.querySelector(".en-body").textContent)); await p.click('[data-lesson="15"]'); await p.click("[data-x=skip]"); await p.waitForSelector(".en-intro"); assert.match(await p.textContent(".en-intro"), /Kiểm tra giữa kỳ.*16 câu hỏi.*không ghi kết quả/s); assert.equal(await p.isVisible(".page-h h1"), false, "đang học thì ẩn đầu trang");
  await p.click("[data-x=begin]"); await p.waitForFunction(() => /1\/8/.test(document.querySelector(".en-top").textContent)); await p.click("[data-x=quit]"); await p.waitForSelector(".en-seg button.on");
  assert.equal(psql("select status from public.agent_items where kind = 'en_off' and staff_id = 'ea2'"), "open", "bỏ miễn thì mục cho OFF ca mở lại ở Duyệt");
  await p.goto(`http://localhost:${PORT}/v2/#duyet`); await p.waitForSelector(".ag-card"); const c = p.locator(".ag-card", { hasText: "cho OFF ca" }).first(); assert.match(await c.textContent(), /Văn Bình.*lần 4 trong tuần/s); await c.locator("[data-ask=offday]").click(); await p.waitForSelector("#agDue"); await p.waitForTimeout(400); await p.screenshot({ path: OUT + "/d139-duyet.png" }); await p.click("#agOk"); await p.waitForTimeout(800);
  assert.equal(psql("select cardinality(slots) from public.shifts where staff_id = 'ea2' and d = public.vn_today() + 1"), "0", "ca ngày mai thành OFF"); await p.context().close();
}
try {
  b = await chromium.launch(); const only = process.argv[2];
  if (!only || only === "nv") await nv(); if (!only || only === "nho") await nho(); if (!only || only === "other") await other(); if (!only || only === "tu") await tu(); if (!only || only === "ql") await ql(); if (!only || only === "mic") await micro(); if (!only || only === "truoc") await truoc();
  assert.deepEqual(errors, []); console.log("✅ run24 D139 + D141 + D144 + D145 + D146 + D147 + D148 OK");
} finally { await b?.close(); psql(CLEAN + "; delete from public.en_days where free; delete from public.settings where key = 'EN_RULE'"); }
