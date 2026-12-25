// D160 Lý do riêng khi chưa đăng ký bận được. node supabase/tests/busy_why_test.mjs
import assert from "node:assert/strict";
import { reasons } from "../../v2/js/busy-why.js";
const wk = "2027-01-04", dl = { hm: "12:00", label: "thứ 5", day: "2026-12-31" }, base = { wk, today: "2026-12-30", dl, late: false, max: 2, dept: "Topzone", gate: { locks: [], fee: 100, star: 500 }, why: { commit: [], en: [] } };
const ks = (x) => reasons({ ...base, ...x }).map((r) => r.k).join();
assert.equal(ks({}), ""); assert.equal(ks({ gate: null, why: null }), ""); assert.equal(ks({ late: true }), "late"); assert.equal(ks({ d: "2026-12-29" }), "past"); assert.equal(ks({ d: wk, full: true }), "full");
const z = { locks: [], fee: 100, star: 0 }; assert.equal(ks({ gate: z }), "star"); assert.equal(ks({ gate: z, d: wk, type: "OFF" }), ""); assert.equal(ks({ gate: z, d: wk, type: "BAN" }), "star"); assert.equal(ks({ gate: z, d: wk, type: "BAN", hasBan: true }), ""); assert.equal(ks({ gate: { locks: [], star: 0 } }), "", "chưa tới ngày luật mới thì 0 sao không chặn");
const L = { ...base, gate: { locks: [wk], fee: 100, star: 0 }, why: { commit: [{ wk, days: ["2026-12-03", "2026-12-10", "2026-12-18"] }], en: [{ from: wk, to: "2027-01-17", days: ["2026-12-28", "2026-12-29", "2026-12-30"] }] } }, r = reasons(L), t = JSON.stringify(r);
assert.equal(r.map((x) => x.k).join(), "commit,en,star"); for (const s of ["trễ 3 lần trong tháng", "03/12, 10/12, 18/12", "Khoá tuần 04/01 đến 10/01", "quên bài Tiếng Anh 3 lần", "đến 17/01"]) assert.ok(t.includes(s), s);
assert.equal(ks({ gate: { locks: [wk], why: { [wk]: "Bạn nhận cam kết trễ từ 3 lần trong tháng" }, star: 5 }, why: null }), "lock"); assert.ok(!/undefined|null|NaN/.test(t));
console.log("busy_why_test OK");
