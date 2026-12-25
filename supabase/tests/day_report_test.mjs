// D156 Báo cáo cuối ngày: node supabase/tests/day_report_test.mjs
import assert from "node:assert/strict";
import { tiles, groups, stars, whyBad, isRed, tien } from "../../v2/js/lib-day.js";
const it = (n, a, st, miss, star = 0) => ({ n, a, t: 2, pct: a * 50, st, miss, star });
const x = { at: "2026-12-25T14:00:00Z", rev: 42, total: 900, items: [it("A", 2, "Về số", 0, 200), it("B", 1, "Chưa về", 3, -100), it("C", 0, "Chưa về", 2), it("D", 1, "Chưa về", 1)], pen: [{ n: "Trễ", star: -50 }],
  commit: { rev: 50, ok: true, rep: { pct: 78 } }, jobs: { n: 3, done: 2, late: 1, miss: 0, open: 1 }, leads: { n: 10, hen: 2 }, gg: { ok: 1, wait: 1, hits: 4 } };
const g = groups(x), T = Object.fromEntries(tiles(x, { fc: 121, a: 940, t: 1000, left: 7 }, 115).map((t) => [t.t, t]));
assert.deepEqual([g.red, g.sold, g.none].map((l) => l.map((i) => i.n)), [["B"], ["A", "D"], ["C"]]);   // mỗi môn chỉ nằm 1 nhóm
assert.ok(!isRed({ st: "Về số", miss: 5 }) && isRed({ st: "Chưa về", miss: 3 }) && !isRed({ st: "Chưa về", miss: 2 }));
assert.deepEqual(stars(x), { plus: 200, minus: -100, pen: -50, day: 50, total: 900 });
assert.equal(T["Doanh thu ngày"].k, "y"); assert.equal(T["Dự kiến tháng"].v, "121%"); assert.equal(T["Dự kiến tháng"].k, "g"); assert.equal(T["Việc được giao"].k, "r"); assert.equal(T["Đánh giá Google"].k, "");
assert.equal(tiles({ items: [] }, null).length, 8);   // chưa có gì vẫn ra đủ 8 ô
assert.ok(whyBad("Hết hàng, mai ") && whyBad("ngắn") && !whyBad("Hết hàng, mai xin chuyển kho")); assert.equal(tien(1500), "1,5 tỷ");
console.log("day_report: đạt");
