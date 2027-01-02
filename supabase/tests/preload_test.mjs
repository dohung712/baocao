// D180: index.html phải khai báo tải sẵn ĐỦ các file mà trang đầu cần, không thì điện thoại tải nối đuôi từng đợt (chậm 1 đến 2 giây).
//   node supabase/tests/preload_test.mjs         kiểm tra
//   node supabase/tests/preload_test.mjs --ghi   ghi lại danh sách vào v2/index.html khi thêm / bớt import
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { posix } from "node:path";
import assert from "node:assert/strict";
const root = fileURLToPath(new URL("../../", import.meta.url)), F = root + "v2/index.html", A = "<!-- D180 tai-san -->", Z = "<!-- /D180 tai-san -->";
const IMP = /(?:^|\n)\s*(?:import|export)\s+(?:[\w*{][^;"'`]*?\sfrom\s*)?["'](\.[^"']+)["']/g;
function need(starts) {   // mọi file nạp tĩnh, kể cả nạp gián tiếp
  const seen = new Set(), walk = (f) => { if (seen.has(f)) return; seen.add(f); for (const [, p] of readFileSync(root + f, "utf8").matchAll(IMP)) walk(posix.join(posix.dirname(f), p.split("?")[0])); };
  starts.forEach(walk); return seen;
}
const both = need(["v2/js/app.js", "v2/js/moi.js", "v2/js/pages/today.js", "v2/js/clean-gate.js"]), nv = need(["v2/js/pages/emp.js"]), ql = need(["v2/js/pages/qlhome.js"]);
const skip = new Set(["v2/js/app.js", "v2/js/moi.js"]), href = (f) => (f.startsWith("v2/") ? f.slice(3) : "../" + f);   // 2 file này có thẻ <script> riêng
const list = (s, not = new Set()) => [...s].filter((f) => !skip.has(f) && !not.has(f)).map(href);
const L = { both: list(both), nv: list(nv, both), ql: list(ql, both) };
const block = `${A}\n${L.both.map((h) => `<link rel="modulepreload" href="${h}">`).join("\n")}\n<script>/* file chỉ 1 vai trò cần: theo lần mở trước, chưa biết thì coi là nhân viên */
(function () { var q = false; try { q = localStorage.getItem("v2-vai") === "ql"; } catch (e) {}
  (q ? ${JSON.stringify(L.ql)} : ${JSON.stringify(L.nv)}).forEach(function (h) { var l = document.createElement("link"); l.rel = "modulepreload"; l.href = h; document.head.appendChild(l); }); })();</script>\n${Z}`;
const html = readFileSync(F, "utf8").replace(/\r\n/g, "\n"), i = html.indexOf(A), j = html.indexOf(Z);
assert.ok(i > 0 && j > i, "index.html thiếu dấu D180 tai-san");
if (process.argv.includes("--ghi")) writeFileSync(F, html.slice(0, i) + block + html.slice(j + Z.length));
else assert.equal(html.slice(i, j + Z.length), block, "danh sách tải sẵn đã cũ, chạy: node supabase/tests/preload_test.mjs --ghi");
for (const f of [...both, ...nv, ...ql]) assert.ok(existsSync(root + f), f);
assert.ok(both.size > 30 && !/v2\/js\/app\.js"/.test(block));
console.log(`tải sẵn: chung ${L.both.length}, riêng NV ${L.nv.length}, riêng QL ${L.ql.length}`);
