// Kiểm thử: 🏠 Hôm nay của QL → 📸 Agent Số liệu trực tiếp (v2/js/bi-live.js)
//  • có số BI tháng + thi đua → bản tin hiện đúng đơn vị (triệu → "3,82 tỷ"), 4 số chính ở Hôm nay hết lỗi đơn vị
//  • bấm 📤 Úp ảnh → hộp tải ảnh → máy chủ (giả lập) đọc xong 1 ảnh Doanh thu trong ngày → bản tin phía sau hộp cập nhật NGAY
//  • bấm 📋 Chép bản tin → clipboard đúng bản tin · đồng hồ lượt AI · NV không thấy thẻ · không lỗi trang
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const psql = (sql) => execFileSync("psql", ["-h", "/tmp", "-p", "5433", "-U", "postgres", "-d", process.env.TEST_DB || "t1", "-Atc", sql]).toString().trim();
const fake = readFileSync(new URL("./fake-supabase.js", import.meta.url), "utf8");
const OUT = process.env.OUT || "/tmp", errors = [];
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
const yday = new Date(Date.parse(today + "T00:00:00Z") - 864e5).toISOString().slice(0, 10), month = today.slice(0, 7);
const IMG = OUT + "/bi-live.png"; writeFileSync(IMG, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"));

// ---- dữ liệu thật dạng ngày 09/12: TGDĐ 895 / 2.970, Topzone 2.929 / 7.897 (triệu đồng), 12 + 7 môn thi đua
psql(`delete from public.bi_files where file_id like 't-%'; delete from public.ai_usage; delete from public.settings where key = 'AI_EMPTY'`);
const J = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb";
const rev = (ch, dt, target, fc) => psql(`insert into public.bi_files(file_id,name,kind,channel,captured_at,data_through,month,data,status,processed_at) values ('t-rev-${ch}','Doanh thu ${ch}','store_revenue','${ch}', now() - interval '20 minutes', '${yday}', '${month}', ${J({ kind: "store_revenue", view: "month", channel: ch, month, days_elapsed: 9, days_total: 31, revenue: { dt_qd: dt, target, forecast: fc, pct_target: Math.round((fc * 1000) / target) / 10 } })}, 'ok', now() - interval '15 minutes')`);
rev("TGD", 895, 2970, 2935); rev("AAR", 2929, 7897, 9603);
const prog = (name, actual, target, pct, forecast, unit = "DT") => ({ name, unit, actual, target, pct, forecast });
const contest = (ch, programs) => psql(`insert into public.bi_files(file_id,name,kind,channel,captured_at,data_through,month,data,status,processed_at) values ('t-con-${ch}','Thi đua ${ch}','store_contest','${ch}', now() - interval '20 minutes', '${yday}', '${month}', ${J({ kind: "store_contest", channel: ch, programs })}, 'ok', now() - interval '14 minutes')`);
contest("TGD", [prog("Laptop", 60, 300, 20, 66), prog("Điện thoại OPPO", 10, 70, 14.3, 49), prog("Phụ kiện", 90, 100, 90, 120), prog("SIM số đẹp", 8, 30, 26.7, 92, "SL")]);
contest("AAR", [prog("Laptop", 73, 383, 19, 66), prog("Điện thoại OPPO", 14, 92, 15.2, 52), prog("Phụ kiện", 10, 10, 100, 130), prog("SIM số đẹp", 0, 0, 0, 0, "SL")]);
psql(`insert into public.ai_usage(at,use,model,ok,status,ms,err) select now() - interval '5 minutes','bi','gemini-3.8-flash',true,200,1500,'' from generate_series(1,3); insert into public.ai_usage(at,use,model,ok,status,ms,err) values (now() - interval '4 minutes','bi','gemini-3-flash-preview',false,429,300,'quota')`);
psql(`insert into public.settings(key,value) values ('AI_EMPTY', '{"gemini-3-flash-preview": ${Date.now() + 3600e3}}'::jsonb) on conflict (key) do update set value = excluded.value`);

psql(`insert into public.staff(id, name, dept) values ('1001', 'NV 1001', 'Topzone') on conflict do nothing; insert into public.memberships(email, role, staff_id, stores) values ('nv1001@x.vn', 'employee', '1001', '{Topzone}') on conflict do nothing`);   // tài khoản NV để kiểm "NV không thấy"
const CLEAN = `delete from public.bi_files where file_id like 't-%'; delete from public.ai_usage; delete from public.settings where key = 'AI_EMPTY'; delete from public.memberships where email = 'nv1001@x.vn'; delete from public.staff where id = '1001'`;
let b;
try {
b = await chromium.launch();
async function open(email, vp = { width: 1360, height: 900 }) {
  const ctx = await b.newContext({ viewport: vp, permissions: ["clipboard-read", "clipboard-write"] });
  const p = await ctx.newPage();
  // bộ giả lập supabase của test chưa có .is() (commit-card.js, notif.js dùng) → lỗi của bộ giả lập, không phải của thẻ Agent
  p.on("pageerror", (e) => { if (!/\.is is not a function/.test(e.message)) errors.push("pageerror: " + e.message); });
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push("console: " + m.text()); });
  await p.route(/fonts\.(googleapis|gstatic)|tesseract/, (r) => r.abort());
  await p.route(/cdn\.jsdelivr\.net\/npm\/@supabase/, (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await p.route(/functions\/v1\/bi$/, (r) => {
    const body = JSON.parse(r.request().postData() || "{}"); let out = { status: "success" };
    if (body.mode === "folder") out = { status: "success", url: "https://drive.example.test/folder" };
    if (body.mode === "upload") {   // giả lập máy chủ: lưu Drive + AI đọc xong ảnh Doanh thu "trong ngày" của 2 siêu thị
      psql(`insert into public.bi_files(file_id,name,kind,captured_at,data_through,month,data,status,processed_at) values ('t-day-1','Doanh thu ngày','store_revenue', now() - interval '2 minutes', '${today}', null, ${J({ kind: "store_revenue", view: "day", stores: [{ store_code: "933", channel: "TGD", dt_qd: 245, target_day: 510, pct_day: 48 }, { store_code: "10341", channel: "AAR", dt_qd: 700, target_day: 1050, pct_day: 67 }] })}, 'ok', now()) on conflict (file_id) do nothing`);
      out = { status: "success", files: body.files.map((f, i) => ({ id: "t-day-" + (i + 1), name: f.name, kind: "store_revenue", channel: null, hold: false })), contestRows: null, proposals: 0, moved: 0 };
    }
    return r.fulfill({ contentType: "application/json", body: JSON.stringify(out) });
  });
  await p.route(/functions\/v1\/(?!bi$)/, (r) => r.fulfill({ contentType: "application/json", body: '{"status":"success","items":[]}' }));
  await p.goto("http://localhost:8790/v2/");
  await p.fill("#lEmail", email); await p.fill("#lPass", "x"); await p.click("#fPass button[type=submit]");
  await p.waitForSelector("#app:not([hidden])", { timeout: 30000 }); await p.waitForTimeout(1500);
  return p;
}
const text = (p, sel) => p.evaluate((s) => document.querySelector(s)?.textContent || "", sel);

// ---------- QL (chủ quản) trên máy tính
let p = await open("dohung712@gmail.com");
await p.waitForSelector("#lvCard [data-lv-text]", { timeout: 15000 }); await p.waitForTimeout(1500);
let brief = await text(p, "[data-lv-text]");
console.log("— bản tin buổi sáng —\n" + brief);
assert.match(brief, /💰 Lũy kế tháng \(tới hết \d\d\/\d\d, ngày 9\/31\): 3,82 tỷ \/ 10,87 tỷ = 35% · dự kiến 115%/);
assert.match(brief, /TGDĐ 895 tr \/ 2,97 tỷ \(30% · dự kiến 99%\) · Topzone 2,93 tỷ \/ 7,90 tỷ \(37% · dự kiến 122%\)/);
assert.match(brief, /🏁 Thi đua toàn siêu thị .*: 1\/4 môn dự kiến ≥ 100%/);   // 4 môn cộng 2 siêu thị; chỉ Phụ kiện (100/110 → dự kiến 313%) vượt
assert.match(brief, /Gần đạt, nên đẩy: SIM số đẹp \(dự kiến 92%, còn 22\)/);   // 8/30 sau 9/31 ngày → dự kiến 92%; môn tính theo số lượng nên không có "tr"
assert.match(brief, /⏱️ Trong ngày: chưa có ảnh/);
const kpi = await p.$$eval("#qlK .qlkpi", (x) => x.map((y) => y.textContent.replace(/\s+/g, " ").trim()));
console.log("4 số chính:", kpi.join(" | "));
assert.ok(kpi[0].includes("Doanh thu tháng · BI") && kpi[0].includes("3,82 tỷ"), "số BI tính bằng triệu phải hiện '3,82 tỷ': " + kpi[0]);
const st = await text(p, "[data-lv-st]"), ai = await text(p, "[data-lv-ai]");
console.log("ảnh hôm nay:", st.replace(/\s+/g, " ").trim(), "\nAI:", ai.trim());
assert.match(st, /Doanh thu siêu thị: 2 ảnh/); assert.match(st, /Thi đua siêu thị: 2 ảnh/); assert.match(st, /Thẻ nhân viên: chưa có/);
assert.match(ai, /3 lượt chạy, 1 lỗi/); assert.match(ai, /1 mô hình hết lượt/);
assert.ok(await p.$eval("[data-lv-warn]", (e) => e.hidden), "ảnh mới đọc 14 phút trước → chưa cảnh báo số cũ");
await p.screenshot({ path: OUT + "/bi-live-desktop-1.png", fullPage: true });

// ---------- úp ảnh: hộp tải → máy chủ đọc xong → bản tin phía sau cập nhật ngay
await p.click('[data-lv="up"]'); await p.waitForSelector("#bqWrap", { timeout: 8000 });
await p.setInputFiles('#bqGrid [data-in="0"]', IMG); await p.waitForTimeout(500);
assert.match(await text(p, "#bqSend"), /Tải lên 1 ảnh/);
await p.click("#bqSend");
await p.waitForFunction(() => /Trong ngày \d\d\/\d\d/.test(document.querySelector("[data-lv-text]")?.textContent || ""), null, { timeout: 30000 });
brief = await text(p, "[data-lv-text]");
console.log("— sau khi úp ảnh Doanh thu trong ngày —\n" + brief.split("\n").slice(0, 3).join("\n"));
assert.match(brief, /⏱️ Trong ngày \d\d\/\d\d \(BI chụp \d\d:\d\d\): TGDĐ 245 tr \/ 510 tr \(48%\) · Topzone 700 tr \/ 1,05 tỷ \(67%\) · Tổng 945 tr \/ 1,56 tỷ \(61%\)/);
assert.ok(await p.$("#bqWrap"), "hộp tải ảnh vẫn mở trong lúc thẻ phía sau đã cập nhật");
await p.screenshot({ path: OUT + "/bi-live-modal.png" });
await p.click('#modalBody [data-v="cancel"]'); await p.waitForTimeout(600);
assert.ok(!(await p.$("#bqWrap")), "đóng hộp");
assert.match(await text(p, "[data-lv-st]"), /Doanh thu siêu thị: 3 ảnh/, "số ảnh hôm nay cập nhật sau khi úp");

// ---------- chép bản tin
await p.click('[data-lv="copy"]'); await p.waitForTimeout(400);
const clip = await p.evaluate(() => navigator.clipboard.readText());
assert.equal(clip, await text(p, "[data-lv-text]")); assert.ok(clip.startsWith("📊 SỐ LIỆU BI "));
console.log("toast:", await text(p, "#toast"));
await p.screenshot({ path: OUT + "/bi-live-desktop-2.png", fullPage: true });

// ---------- ảnh mới từ máy khác (hoặc tool tự đọc ảnh Drive) → bản tin tự cập nhật không cần bấm
psql(`update public.bi_files set data = jsonb_set(data, '{stores,0,dt_qd}', '300'), processed_at = now() where file_id = 't-day-1'`);
await p.evaluate(() => document.querySelector('[data-lv="refresh"]').click());   // đường làm mới tay; vòng tự xem 90 giây / realtime dùng cùng hàm
await p.waitForFunction(() => /TGDĐ 300 tr/.test(document.querySelector("[data-lv-text]")?.textContent || ""), null, { timeout: 15000 });
await p.context().close();

// ---------- điện thoại
p = await open("dohung712@gmail.com", { width: 412, height: 915 });
await p.waitForSelector("#lvCard [data-lv-text]", { timeout: 15000 }); await p.waitForTimeout(1500);
console.log("overflow ngang (điện thoại):", await p.evaluate(() => document.documentElement.scrollWidth - innerWidth));
assert.ok((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, "không tràn ngang trên điện thoại");
await p.screenshot({ path: OUT + "/bi-live-mobile.png", fullPage: true });
await p.context().close();

// ---------- NV không thấy thẻ của QL
p = await open("nv1001@x.vn", { width: 412, height: 915 });
assert.equal(await p.$$eval(".lv-card", (x) => x.length), 0, "NV không thấy Agent của QL");
await p.context().close();


console.log(errors.length ? "⚠️ lỗi trang:\n" + errors.join("\n") : "không có lỗi trang");
assert.equal(errors.length, 0);
console.log("✅ run18: Agent Số liệu trực tiếp đạt");
} catch (e) {
  console.error("run18 error: " + String(e.message || e).split("\n").slice(0, 6).join(" | "));
  process.exitCode = 1;
} finally {
  psql(CLEAN);
  await b?.close();
}
