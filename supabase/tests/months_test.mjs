// D165: phép tính doanh thu theo tháng (số giả)
import assert from "node:assert/strict";
import { ALL, at, axis, forecast, grow, guess, kind, nextMonth, nextTarget, parse, quarters, series, total, years } from "../../v2/js/lib-months.js";
const R = (m, s, t, a, to = null) => ({ m, s, t, a, to });
const rows = [R("2025-01", "TGD", 100, 80), R("2025-01", "AAR", 200, 200), R("2025-02", "TGD", 100, 100), R("2026-01", "TGD", 100, 120), R("2026-01", "AAR", 200, 180), R("2026-02", "TGD", 100, 50, "2026-02-10"), R("2026-02", "AAR", 200, 90, "2026-02-12"), R("2026-03", "TGD", 100, null)];
assert.deepEqual(years(rows), ["2026", "2025"]);
const s = series(rows, "TGD", 2026), t = total(s);
assert.equal(s.length, 12); assert.equal(s[0].pct, 120); assert.equal(s[0].yoy, 50);
assert.equal(s[1].yoy, null, "tháng đang chạy không so năm trước"); assert.equal(s[2].pct, null); assert.equal(s[3].t, null);
assert.deepEqual([t.n, t.t, t.a, t.pct, t.yn, t.yoy, t.hit], [1, 100, 120, 120, 1, 50, 1], "chỉ cộng tháng đủ số");
assert.deepEqual(at(rows, ALL, "2026-01"), { t: 300, a: 300, to: null }); assert.equal(at(rows, ALL, "2026-02").to, "2026-02-10"); assert.equal(at(rows, ALL, "2025-02"), null, "thiếu 1 siêu thị thì không cộng");
assert.equal(total(series([], "TGD", 2026)).pct, null);
assert.deepEqual(axis(19000), [0, 10000, 20000]); assert.deepEqual(axis(4300), [0, 2500, 5000]); assert.ok([1, 7, 99, 101, 3333].every((v) => axis(v)[2] >= v));
assert.deepEqual(["12.345", "12345", "12345,5", "1234.5", "1.234.567,5", "", "12 000"].map(parse), [12345, 12345, 12345.5, 1234.5, 1234567.5, null, 12000]);
assert.ok(["abc", "-5", "1,2,3", "12.34.5"].every((v) => Number.isNaN(parse(v))));
assert.equal(nextMonth(rows, "2026-02"), "2026-02"); assert.equal(nextMonth(rows, "2026-04"), "2026-02");
// năm cũ không có target: vẫn cộng doanh thu, vẫn so năm sau, không tính % và không vào tổng target
const o = [R("2030-01", "TGD", null, 40), R("2030-02", "TGD", 50, 60), R("2030-01", "AAR", 10, 10), R("2031-01", "TGD", null, 60), R("2031-02", "TGD", 50, 30)], w = total(series(o, "TGD", 2030)), z = series(o, "TGD", 2031);
assert.deepEqual([w.n, w.tn, w.a, w.t, w.pct, w.hit], [2, 1, 100, 50, 120, 1]); assert.equal(series(o, "TGD", 2030)[0].t, null); assert.equal(series(o, "TGD", 2030)[0].pct, null);
assert.equal(z[0].yoy, 50); assert.equal(z[0].pct, null); assert.equal(total(z).yoy, -10); assert.deepEqual(at(o, ALL, "2030-01"), { t: null, a: 50, to: null });
assert.equal(total([series(o, "TGD", 2030)[0]]).pct, null); assert.equal(nextMonth(o, "2031-03"), "2031-03", "tháng cũ không target không bị nhắc thiếu số");
// mức tăng, dự kiến, quý
const F = [R("2030-04", "TGD", 100, 100), R("2030-05", "TGD", 100, 200), R("2031-04", "TGD", 120, 150), R("2031-05", "TGD", 150, 50, "2031-05-10")];
const gr = grow(F, "TGD", "2031-05"); assert.equal(gr.tm, 25); assert.equal(gr.ty, 50); assert.equal(gr.am, null, "tháng đang chạy chưa tính mức tăng doanh thu"); assert.equal(Math.round(grow(F, "TGD", "2031-04").ay), 50);
const fc = forecast(F, "TGD", "2031-05"); assert.equal(fc.a, 155); assert.equal(Math.round(fc.pct), 103); assert.equal(fc.yoy, -22.5); assert.equal(forecast(F, "TGD", "2031-04"), null);
const q = quarters(F, "TGD", 2031); assert.deepEqual([q[1].n, q[1].est, Math.round(q[1].yoy * 100) / 100], [2, true, 1.67]); assert.equal(q[0].yoy, null);
// tháng Tết và ước target
assert.deepEqual(["2025-01", "2026-02", "2027-01", "2026-01", "2027-02", "2027-04"].map(kind), ["tet", "tet", "tet", "near", "near", "norm"]);
const G = []; for (const y of [2025, 2026]) for (let i = 1; i <= 12; i++) for (const s of ["TGD", "AAR"]) G.push(R(`${y}-${String(i).padStart(2, "0")}`, s, y === 2026 ? (kind(`2026-${String(i).padStart(2, "0")}`) === "tet" ? 200 : 120) : null, 100));
const e1 = guess(G, "TGD", "2027-05"); assert.equal(Math.round(e1.mid), 120); assert.equal(Math.round(e1.err), 0); assert.equal(Math.round(e1.lo), 108, "khoảng ít nhất ±10%"); assert.equal(e1.weak, false);
assert.equal(guess(G, "TGD", "2027-01"), null, "mới 1 lần Tết thì không ước"); assert.equal(Math.round(guess(G, ALL, "2027-05").mid), 240); assert.equal(nextTarget(G), "2027-01"); assert.equal(guess(G, "TGD", "2029-05"), null, "không có cùng kỳ");
console.log("months_test OK");
