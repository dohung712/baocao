// Kiểm thử: file code CŨ trong lưu đệm máy (sw.js, D57) lệch với file MỚI không được làm trắng trang (sự cố 10/12/2026 sau #10:
// bi-quick.js cũ chưa có export mới → bi-live.js lỗi nạp → cả trang 🏠 Hôm nay của QL hiện "Không tải được trang").
//  • lưu đệm cũ + file mới: 🏠 Hôm nay vẫn lên đủ (4 số chính, danh sách việc), không có banner lỗi (chỉ thiếu thẻ 📸 Agent)
//  • 1 trang bị lỗi nạp file lệch bản: tool tự dọn lưu đệm code + tải lại 1 lần → trang lên bình thường
// Chạy trên máy chủ thử (localhost) nên service worker hoạt động; không đụng dữ liệu.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const fake = readFileSync(new URL("./fake-supabase.js", import.meta.url), "utf8");
const BASE = "http://localhost:8790/v2/";
const b = await chromium.launch(), errors = [];
try {
  const p = await (await b.newContext({ viewport: { width: 1360, height: 900 } })).newPage();
  const navs = [];
  p.on("framenavigated", (f) => { if (f === p.mainFrame()) navs.push(f.url()); });
  p.on("pageerror", (e) => { if (!/\.is is not a function/.test(e.message)) errors.push("pageerror: " + e.message); });
  await p.route(/fonts\.(googleapis|gstatic)|tesseract/, (r) => r.abort());
  await p.route(/cdn\.jsdelivr\.net\/npm\/@supabase/, (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await p.route(/functions\/v1\//, (r) => r.fulfill({ contentType: "application/json", body: '{"status":"success","items":[]}' }));
  const login = async () => { if (await p.locator("#lEmail").isVisible()) { await p.fill("#lEmail", "dohung712@gmail.com"); await p.fill("#lPass", "x"); await p.click("#fPass button[type=submit]"); } await p.waitForSelector("#app:not([hidden])", { timeout: 30000 }); };
  const stale = (path, src) => p.evaluate(async ([u, src]) => {   // đặt 1 file "cũ" vào lưu đệm code của service worker (src = null → xoá)
    const c = await caches.open((await caches.keys()).find((k) => k.startsWith("v2-app-")));
    if (src === null) await c.delete(u); else await c.put(u, new Response(src, { headers: { "content-type": "text/javascript; charset=utf-8" } }));
  }, [new URL(path, BASE).href, src]);

  // máy dùng tool từ trước: service worker đã nhận quyền + lưu đệm file code (CDN supabase giả được đặt sẵn vì SW tự lấy thư viện, không qua route của trang)
  await p.goto(BASE + "#today"); await login(); await p.evaluate(() => navigator.serviceWorker.ready);
  await p.evaluate(async (src) => { await (await caches.open("v2-lib")).put("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.76.0/+esm", new Response(src, { headers: { "content-type": "text/javascript" } })); }, fake);
  await p.reload(); await login(); await p.waitForTimeout(7000);   // SW lưu đệm đủ + các lần "hỏi lại ngầm" 4 giây xong
  assert.ok(await p.evaluate(async () => (await caches.keys()).some((k) => k.startsWith("v2-app-"))), "service worker chưa lưu đệm code");

  // 1) bi-quick.js bản cũ (thiếu pills / loadCheck / checkHtml) trong lưu đệm, bi-live.js mới tải mới
  await stale("js/bi-quick.js", "export const biToday = async () => ({}); export const openBiQuick = async () => {}; export const biQuickCard = () => {};");
  await stale("js/bi-live.js", null);
  await p.evaluate(() => sessionStorage.setItem("v2-reload", String(Date.now())));   // chặn lần tự tải lại: ở đây phải tự đứng được, không nhờ tự chữa
  await p.reload(); await login(); await p.waitForSelector("#qlK b", { timeout: 20000 });
  const home = await p.evaluate(() => ({ kpi: document.querySelectorAll("#qlK .qlkpi").length, day: !!document.querySelector("#qlDay"), banner: document.querySelector(".banner.bad")?.innerText || "" }));
  assert.equal(home.kpi, 4, "Hôm nay thiếu 4 số chính khi lưu đệm cũ");
  assert.ok(home.day, "Hôm nay thiếu danh sách việc");
  assert.equal(home.banner, "", "Hôm nay hiện banner lỗi: " + home.banner);
  console.log("lưu đệm cũ lệch file mới: Hôm nay vẫn lên đủ (4 số chính + danh sách việc)");

  // 2) trang ai.js bản cũ import export không còn → tự dọn lưu đệm + tải lại 1 lần → trang lên
  await stale("js/pages/ai.js", 'import { __khongCo } from "../ui.js"; export const render = () => {};');
  navs.length = 0;
  await p.evaluate(() => { sessionStorage.removeItem("v2-reload"); location.hash = "ai"; });
  await p.waitForFunction(() => /Mọi AI của tool ở 1 chỗ/.test(document.querySelector("#view")?.innerText || ""), null, { timeout: 20000 });
  assert.equal(await p.evaluate(() => document.querySelector(".banner.bad")?.innerText || ""), "", "trang AI vẫn báo lỗi sau khi tự chữa");
  assert.ok(navs.length >= 1, "tool không tự tải lại để chữa lệch file");
  console.log("trang lỗi lệch file: tự dọn lưu đệm + tải lại, trang 🤖 Trợ lý AI lên bình thường");
} catch (e) { errors.push("run19 error: " + (e.stack || e.message || e)); } finally { await b.close(); }
if (errors.length) { console.log(errors.join("\n")); process.exit(1); }
console.log("✅ run19: lưu đệm cũ lệch file mới không làm trắng trang");
