// D169 chia lượt đăng ký trực vệ sinh: thứ 7 cho cả tuần sau, ngày thường chỉ lấp ngày trống trong 2 ngày
import assert from "node:assert/strict";
globalThis.Deno ||= { env: { get: () => "x" }, serve() {} };
const { planWeek, lockDay, openDays, fillDay, planTo } = await import("../functions/_shared/cleanauto.ts");
const P = Array.from({ length: 9 }, (_, i) => ({ id: "n" + i, n: i % 3, future: i === 0 })), days = (a, n) => Array.from({ length: n }, (_, i) => new Date(Date.parse(a) + i * 864e5).toISOString().slice(0, 10));
let r = planWeek("2027-01-02", days("2027-01-03", 14), P, () => true);   // thứ 7
assert.equal(r.length, 8); assert.deepEqual(r.map((x) => x.d), days("2027-01-03", 8)); assert.equal(new Set(r.map((x) => x.id)).size, 8);
assert.ok(!r.some((x) => x.id === "n8" ) || r.filter((x) => ["n0", "n3", "n6"].includes(x.id)).length === 3, "người ít lần nhất luôn có lượt");
r = planWeek("2027-01-05", ["2027-01-07", "2027-01-09"], P, (id, d) => id === "n6"); assert.deepEqual(r, [{ d: "2027-01-07", id: "n3" }]);
// D186: ngày của đợt để dành cho bạn chưa có ngày; 21:00 xếp ngày mai, sáng xếp bù hôm nay
assert.deepEqual(openDays(["2027-01-10", "2027-01-12"], { to: "2027-01-11", need: [1] }), ["2027-01-12"]); assert.equal(openDays(["2027-01-10"], { to: "2027-01-11", need: [] }).length, 1); assert.equal(openDays(["2027-01-10"], null).length, 1);
assert.deepEqual(["20:59", "21:02", "07:02", "12:02", "06:52"].map((hm) => fillDay({ date: "2027-01-09", hm }, "21:00")), ["", "2027-01-10", "2027-01-09", "", ""]); assert.equal(fillDay({ date: "2027-01-09", hm: "22:00" }, ""), "");
assert.equal(planTo("2027-01-09"), "2027-01-17"); assert.equal(planTo("2027-01-11"), "2027-01-13");
assert.equal(planWeek("2027-01-05", ["2027-01-09"], P, () => true).length, 0);
assert.equal(planWeek("2027-01-02", days("2027-01-03", 8), P.slice(0, 2), () => false).length, 2);
assert.equal(lockDay({ on: true, warn_from: "2027-01-01" }, "2026-12-31"), false); assert.equal(lockDay({ on: true, warn_from: "2027-01-01" }, "2027-01-01"), true); assert.equal(lockDay({ on: false, warn_from: "2027-01-01" }, "2027-02-01"), false); assert.equal(lockDay(null, "2027-02-01"), false);
console.log("clean_plan_test OK");
