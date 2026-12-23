// Kiểm thử D122 thẻ gộp trên trang 🏠 Ca của tôi (NV, điện thoại):
//  • việc lặp lại có cột "Gộp vào" → mỗi ngày 1 thẻ 🌅 Đầu ca / 📣 Truyền thông / 🌙 Cuối ca (+ 🎯 Thi đua từ hành động cam kết)
//  • mở thẻ Cuối ca → tick dòng chung + checklist riêng + "Không phát sinh" → 📤 Gửi → dòng chung xong cho cả ca
//  • dòng chung người khác đã làm hiện "👥 … đã làm cho cả ca" · không lỗi trang
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const psql = (sql) => execFileSync("psql", ["-h", "/tmp", "-p", "5433", "-U", "postgres", "-d", process.env.TEST_DB || "t1", "-Atc", sql]).toString().trim();
const fake = readFileSync(new URL("./fake-supabase.js", import.meta.url), "utf8");
const OUT = process.env.OUT || "/tmp", errors = [];
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
const tmr = new Date(Date.parse(today + "T00:00:00Z") + 864e5).toISOString().slice(0, 10);
const J = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb";
const IDS = "('1001','cbx2','cbx3')";
const CLEAN = `delete from public.jobs where staff_id in ${IDS}; delete from public.job_templates where key like 'ui20-%'; delete from public.shifts where staff_id in ${IDS};
  delete from public.memberships where email = 'nv1001@x.vn'; delete from public.staff where id in ${IDS}; update public.settings set value = '"2026-12-21"' where key = 'COMBO_FROM'; delete from public.day_shots where url like '/v2/icons/%'`;
psql(CLEAN);
psql(`insert into public.staff(id, name, dept) values ('1001', 'Nguyễn Thị Lan', 'Topzone'), ('cbx2', 'Trần Văn Minh', 'Topzone'), ('cbx3', 'Lê Quỳnh Anh', 'Topzone') on conflict do nothing;
  insert into public.memberships(email, role, staff_id, stores) values ('nv1001@x.vn', 'employee', '1001', '{Topzone}') on conflict do nothing;
  update public.settings set value = to_jsonb('${today}'::text) where key = 'COMBO_FROM';
  insert into public.shifts(staff_id, d, slots) values ('1001', '${tmr}', '{1,2,3,4,5,6}'::int[]), ('cbx2', '${tmr}', '{4,5,6}'::int[]), ('cbx3', '${tmr}', '{1,2,3}'::int[])`);
const T = (key, row, title, rule, type = null) => psql(`insert into public.job_templates(key, row_no, title, rule, type_id) values ('ui20-${key}', ${row}, '${title}', ${J({ days: "daily", stores: ["TOPZONE"], ...rule })}, ${type})`);
T("don", 1, "Kiểm tra đơn hàng đi giao Topzone", { who: "rotate", kind: "each", times: [{ hm: "09:00" }, { hm: "13:00" }, { hm: "17:00" }, { hm: "21:00" }], proof: "none", photo_min: 0, detail: "📷 Báo cáo: Kiểm tra rồi bấm hoàn tất", combo: [{ k: "dau", m: "tick" }, { k: "cuoi", m: "tick" }] });
T("xuat", 2, "Xuất chuyển kho", { who: "slots", kind: "group", times: [{ hm: "14:00", slot: 3 }, { hm: "21:15", slot: 6 }], proof: "photo", photo_min: 1, detail: "📷 Báo cáo: Chụp hình ảnh đã xuất chuyển kho", combo: [{ k: "cuoi", m: "yn" }] });
T("nhap", 3, "Check lệnh nhập kho hằng ngày", { who: "slots", kind: "group", times: [{ hm: "21:30", slot: 6 }], proof: "photo", photo_min: 1, detail: "📷 Báo cáo: Chụp hình ERP đã hoàn tất tích nhận hàng", combo: [{ k: "cuoi", m: "yn" }] });
T("cc", 4, "CV Cuối Ca", { who: "at", kind: "each", times: [{ hm: "14:45" }, { hm: "21:45" }], proof: "check", photo_min: 1, checklist: ["Đã chấm công", "Đã nộp tiền giữ cuối ca", "Giao dịch đã xong + dọn quầy"], combo: [{ k: "cuoi" }] });
T("8n", 5, "Chấm hình Ảnh 8NTTT", { who: "at", kind: "group", times: [{ hm: "14:45" }, { hm: "21:45" }], proof: "photo", photo_min: 1, detail: "📷 Báo cáo: Chấm hình ảnh trên tool MWG", combo: [{ k: "cuoi" }] });
T("live", 6, "Live Tiktok hàng ngày", { who: "rotate", kind: "each", times: [{ hm: "12:00" }, { hm: "18:00" }], proof: "check", checklist: ["Ảnh"], photo_min: 1, combo: [{ k: "tt" }] });
T("tt", 7, "Báo Cáo truyền thông hàng ngày", { who: "all", kind: "each", times: [{ hm: "11:00" }], proof: "photo", photo_min: 1, detail: "📷 Báo cáo: Ảnh chụp màn hình đã báo cáo LINE TRUYỀN THÔNG", combo: [{ k: "tt" }] });
T("vscn", 8, "Vệ sinh cuối ngày và báo cáo hình ảnh lên LINE", { who: "slots", kind: "group", times: [{ hm: "22:00", slot: 6 }], proof: "check", photo_min: 1, checklist: ["Quét sàn, lau sàn nhà", "Đổ rác", "Dọn khu vực bán hàng, bàn thu ngân", "Hàng chuyển kho để gọn gàng"], pen_late: 200, pen_step: 50, late: { eod: true }, open: { before: 60 }, combo: [{ k: "vscn" }] });
psql(`select public.rt_generate('${tmr}')`);
// 🖼️ ảnh tổng kết hôm nay của 2 siêu thị — NV Topzone chỉ thấy ảnh Topzone
psql(`insert into public.day_shots(d, store, url, info) values (public.vn_today(), 'TOPZONE', '/v2/icons/icon-512.png', '{"bad":1}'), (public.vn_today(), 'TGDD', '/v2/icons/icon-192.png', '{}')
  on conflict (d, store) do update set url = excluded.url, info = excluded.info`);
// đưa về hôm nay (giả lập 20:50): Đầu ca đã quá hạn, Cuối ca đang mở nộp
psql(`update public.jobs set due_at = due_at - interval '1 day', start_at = start_at - interval '1 day' where staff_id in ${IDS} and combo is not null;
  update public.jobs set start_at = now() - interval '5 minutes' where staff_id in ${IDS} and combo ->> 'k' in ('cuoi', 'vscn');
  update public.jobs set due_at = public._vn_ts(public.vn_today(), '21:45') where staff_id in ${IDS} and combo ->> 'k' = 'cuoi'`);
// Minh (ca tối) đã tick Xuất chuyển kho "Không phát sinh" cho cả ca
psql(`update public.jobs set status = 'done', done_at = now() - interval '3 minutes', done_staff = 'cbx2', done_by = 'x', note = 'Trần Văn Minh đã làm cho cả ca · Không phát sinh', combo = combo || '{"v":"none"}'
       where staff_id in ('1001','cbx2') and title = 'Xuất chuyển kho'`);
// 🎯 Thi đua: 2 hành động cam kết hôm nay
psql(`insert into public.jobs(title, detail, staff_id, due_at, proof, photo_min, photo_max, links_min, created_by, combo) values
  ('🏃 Chạy RS · Laptop: 2 suất 17h', 'x', '1001', now() + interval '1 hour', 'photo', 1, 6, 0, 'x', '{"k":"td","m":"photo"}'),
  ('🎬 Quay video · Điện thoại OPPO', 'x', '1001', now() + interval '1 hour', 'photo', 1, 6, 1, 'x', '{"k":"td","m":"photo"}')`);
const nCard = Number(psql(`select count(distinct combo ->> 'k') from public.jobs where staff_id = '1001' and combo is not null`));
assert.equal(nCard, 5, "NV có 5 loại thẻ (đầu ca, truyền thông, cuối ca, vệ sinh cuối ngày, thi đua)");

let b;
try {
  b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: Number(process.env.DSF || 1) });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => { if (!/\.is is not a function/.test(e.message)) errors.push("pageerror: " + e.message); });
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push("console: " + m.text()); });
  await p.route(/fonts\.(googleapis|gstatic)|tesseract/, (r) => r.abort());
  await p.route(/cdn\.jsdelivr\.net\/npm\/@supabase/, (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await p.route(/functions\/v1\//, (r) => r.fulfill({ contentType: "application/json", body: '{"status":"success","items":[]}' }));
  await p.goto("http://localhost:8790/v2/");
  await p.fill("#lEmail", "nv1001@x.vn"); await p.fill("#lPass", "x"); await p.click("#fPass button[type=submit]");
  await p.waitForSelector("#app:not([hidden])", { timeout: 30000 });
  await p.waitForSelector(".cb-card", { timeout: 20000 }); await p.waitForTimeout(800);
  const cards = await p.$$eval(".cb-card b", (x) => x.map((y) => y.textContent.trim()));
  console.log("thẻ:", cards.join(" | "));
  assert.ok(cards.some((t) => /^Cuối ca · 1\/5 mục/.test(t)), "thẻ Cuối ca 1/5 (xuất kho đã xong)");
  assert.ok(cards.some((t) => /^Thi đua · 0\/2 mục/.test(t)), "thẻ Thi đua 2 dòng");
  assert.equal(await p.locator(".jb-card:not(.cb-card):not(.leg)").count(), 0, "không còn thẻ lẻ");
  await p.screenshot({ path: OUT + "/combo-home.png", fullPage: false });
  await p.waitForSelector("#empShot:not([hidden]) .ds-fig", { timeout: 10000 });
  const shots = await p.$$eval("#empShot .ds-fig figcaption b", (x) => x.map((y) => y.textContent.trim()));
  assert.deepEqual(shots, ["Topzone 10341"], "NV Topzone chỉ thấy ảnh tổng kết Topzone");
  assert.ok(await p.locator("#empShot .pill.bad", { hasText: "1 người thiếu việc" }).count(), "nhãn người thiếu việc");
  // mở thẻ Cuối ca
  await p.locator(".cb-card", { hasText: "Cuối ca" }).first().click();
  await p.waitForSelector("#cbBox .cb-it"); await p.waitForTimeout(400);
  assert.match(await p.textContent("#cbBox"), /Trần Văn Minh đã làm cho cả ca/);
  await p.screenshot({ path: OUT + "/combo-cuoi.png", fullPage: false });
  // gửi thiếu: chưa tick đủ checklist → báo lỗi
  await p.check("#cbBox [data-ck] >> nth=0");
  await p.click("#cbSend"); await p.waitForTimeout(300);
  assert.match(await p.textContent("#cbBox .cb-msg"), /Tick đủ/);
  await p.check("#cbBox [data-ck] >> nth=1"); await p.check("#cbBox [data-ck] >> nth=2");
  await p.check("#cbBox [data-tk]");   // đơn hàng (dòng chung)
  await p.check("#cbBox [data-yn][value=none]");   // nhập kho: Không phát sinh
  await p.click("#cbSend");
  await p.waitForSelector("#cbBox", { state: "detached", timeout: 10000 }); await p.waitForTimeout(1200);
  assert.equal(psql(`select status from public.jobs where staff_id = 'cbx2' and combo ->> 'k' = 'cuoi' and title like 'Kiểm tra đơn%'`), "done", "dòng chung xong cho Minh");
  assert.equal(psql(`select status from public.jobs where staff_id = 'cbx2' and title = 'CV Cuối Ca'`), "todo", "dòng riêng của Minh vẫn chờ");
  assert.equal(psql(`select note from public.jobs where staff_id = '1001' and title = 'Check lệnh nhập kho hằng ngày'`), "Không phát sinh");
  const after = await p.$$eval(".cb-card b", (x) => x.map((y) => y.textContent.trim()));
  console.log("sau khi gửi:", after.join(" | "));
  assert.ok(after.some((t) => /^Cuối ca · 4\/5 mục/.test(t)), "còn 8NTTT (ảnh)");
  // thẻ Thi đua: tick + 1 ảnh chung + link video
  await p.locator(".cb-card", { hasText: "Thi đua" }).first().click();
  await p.waitForSelector("#cbBox .cb-shared"); await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + "/combo-thidua.png", fullPage: false });
  await p.check("#cbBox [data-tk] >> nth=0"); await p.click("#cbSend"); await p.waitForTimeout(300);
  assert.match(await p.textContent("#cbBox .cb-msg"), /1 ảnh chung/);
  await p.click(".modal [data-v=cancel]"); await p.waitForTimeout(300);
  // D123 🧽 Vệ sinh cuối ngày: tick rõ 4 mục + ảnh báo cáo LINE; 1 người nộp là xong cho cả ca
  await p.locator(".cb-card", { hasText: "Vệ sinh cuối ngày" }).first().click();
  await p.waitForSelector("#cbBox [data-ck]"); await p.waitForTimeout(300);
  assert.equal(await p.locator("#cbBox [data-ck]").count(), 4, "4 mục tick");
  for (let k = 0; k < 4; k++) await p.check(`#cbBox [data-ck] >> nth=${k}`);
  await p.click("#cbSend"); await p.waitForTimeout(300);
  assert.match(await p.textContent("#cbBox .cb-msg"), /cần thêm 1 ảnh/);
  await p.setInputFiles("#cbBox [data-pick]", new URL("../../../v2/icons/icon-192.png", import.meta.url).pathname); await p.waitForTimeout(600);
  await p.screenshot({ path: OUT + "/combo-vscn.png", fullPage: false });
  await p.click("#cbSend");
  await p.waitForSelector("#cbBox", { state: "detached", timeout: 10000 }); await p.waitForTimeout(800);
  assert.equal(psql(`select string_agg(status, ',' order by staff_id) from public.jobs where staff_id in ('1001','cbx2') and combo ->> 'k' = 'vscn'`), "done,done", "1 người nộp → xong cả ca");
  // 📝 Báo cáo cuối ngày: bước 1 = thẻ Cuối ca (còn 8NTTT cần ảnh) · 📣 tự điền khi đã nộp thẻ Truyền thông
  psql(`update public.jobs set status = 'done', done_at = now(), done_staff = '1001', photos = '[{"id":"x"},{"id":"y"}]'::jsonb, links = '{https://tiktok.com/x}' where staff_id = '1001' and title = 'Báo Cáo truyền thông hàng ngày'`);
  await p.evaluate(() => { location.hash = "#report"; });
  await p.waitForSelector("#rpCombo .cb-it", { timeout: 15000 }); await p.waitForTimeout(600);
  assert.match(await p.textContent("#rpCombo"), /Chấm hình Ảnh 8NTTT/);
  if (await p.$("#mediaCard")) assert.match(await p.textContent("#mediaCard"), /tự điền từ thẻ/);
  await p.screenshot({ path: OUT + "/combo-report.png", fullPage: false });
  if (errors.length) { console.log(errors.join("\n")); throw new Error("lỗi trang"); }
  console.log("run20 OK");
} finally {
  await b?.close();
  psql(CLEAN);
}
