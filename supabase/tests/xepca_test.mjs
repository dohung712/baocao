// node supabase/tests/xepca_test.mjs — kiểm thử bộ xếp ca D17 (v2/js/lib-xepca.js), dữ liệu giả
import { solve, report, sheetAoa, importRows, patterns, slotHours } from "../../v2/js/lib-xepca.js";
import assert from "node:assert/strict";

const SLOTS = ["07:30-09:00", "09:00-12:00", "12:00-15:00", "15:00-18:00", "18:00-21:00", "21:00-22:00"];
const days = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"];
const wk = (a) => a, rep = (n, v) => Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((i) => [String(i), n(i) ?? v]));
const S933 = { need: rep((i) => (i >= 5 ? [2, 3, 2, 3, 3, 2] : [2, 2, 2, 2, 2, 2])) };
const S10341 = { need: rep((i) => (i >= 6 ? [2, 4, 2, 4, 3, 2] : [2, 3, 2, 3, 3, 2])) };
const A = [{ id: "a1", name: "Thy" }, { id: "a2", name: "Nhân" }, { id: "a3", name: "Trang" }, { id: "a4", name: "Trâm" }];
const B = [{ id: "b1", name: "Linh" }, { id: "b2", name: "Trinh" }, { id: "b3", name: "Hiếu" }, { id: "b4", name: "MTrang" }, { id: "b5", name: "QAnh" }];

assert.deepEqual(slotHours(SLOTS), [1.5, 3, 3, 3, 3, 1]);
assert.ok(patterns(slotHours(SLOTS), 9).every((p) => p.reduce((s, x) => s + [1.5, 3, 3, 3, 3, 1][x - 1], 0) <= 9));

for (const [name, staff, store, pairs, maxH] of [["933 9h", A, S933, [["a1", "a2"]], 9], ["933 12h", A, S933, [["a1", "a2"]], 12], ["10341 9h", B, S10341, [["b3", "b5"]], 9], ["10341 12h", B, S10341, [["b3", "b5"]], 12], ["933 14h", A, S933, [["a1", "a2"]], 14]]) {
  const busy = [{ staff_id: staff[0].id, busy_date: days[2], type: "OFF", shifts: [] }, { staff_id: staff[1].id, busy_date: days[4], type: "BAN", shifts: [1, 2] }];
  const cfg = { max_day_h: maxH, min_off: 1, pairs };
  const t = Date.now();
  const r = solve({ days, staff, busy, cfg, store, slots: SLOTS });
  const ms = Date.now() - t;
  // Ưu tiên 1 + 2: tuyệt đối không trùng OFF / bận
  assert.equal(r.busyHits.length, 0, name + " trùng lịch bận");
  assert.deepEqual(r.grid[staff[0].id + "|" + days[2]], []);
  assert.ok(!r.grid[staff[1].id + "|" + days[4]].some((x) => x <= 2));
  assert.equal(r.gaps.length, 0); assert.equal(r.longDays.length, 0); assert.equal(r.shortDays.length, 0, name + " có ngày < 4h");
  const hs = r.per.map((p) => p.hours); assert.ok(Math.max(...hs) - Math.min(...hs) <= 12, name + " lệch giờ " + hs); assert.equal(r.noOff.length, 0, name + " thiếu ngày OFF");
  console.log(`${name}: ${ms}ms · thiếu ${r.missingHours}h (${r.short.length} ô) · cặp trùng ${r.pairHits.length} · giờ ${r.per.map((p) => p.name + " " + p.hours).join(", ")}`);
}

// Rule 24/11: ưu tiên khối 1-3 / 4-6, tuyệt đối không ngày 1 ca, xếp lại (seed khác) ra lịch khác
import { parsePat } from "../../v2/js/lib-xepca.js";
assert.deepEqual(parsePat("1-3"), [1, 2, 3]); assert.deepEqual(parsePat("456"), [4, 5, 6]); assert.equal(parsePat("1,3"), null); assert.equal(parsePat("13"), null);
{
  const cfg = { max_day_h: 14, min_day_h: 3, min_off: 0, min_slots: 2, prefer: ["1-3", "4-6"], pairs: [["a1", "a2"]] };
  const r1 = solve({ days, staff: A, busy: [], cfg, store: S933, slots: SLOTS, seed: 11 });
  const r2 = solve({ days, staff: A, busy: [], cfg, store: S933, slots: SLOTS, seed: 97 });
  assert.equal(r1.fewSlots.length, 0, "có ngày 1 ca"); assert.equal(r1.gaps.length, 0);
  const work = Object.values(r1.grid).filter((g) => g.length).length;
  console.log(`933 ưu tiên 123/456: thiếu ${r1.missingHours}h · ${work - r1.nonPref.length}/${work} ngày đúng khối ưu tiên · giờ ${r1.per.map((p) => p.hours).join(", ")}`);
  assert.ok(r1.nonPref.length <= work / 2, "quá ít ngày theo khối ưu tiên");
  assert.notDeepEqual(r1.grid, r2.grid, "xếp lại phải ra lịch khác");
  const r3 = solve({ days, staff: A, busy: [], cfg: { ...cfg, forbid: ["1-2"] }, store: S933, slots: SLOTS });
  assert.ok(!Object.values(r3.grid).some((g) => g.join() === "1,2"), "khối cấm vẫn bị xếp");
}

// Ô chốt tay được giữ nguyên, báo cáo lịch sửa tay bắt được trùng bận
const r2 = solve({ days, staff: A, busy: [], cfg: { max_day_h: 9, min_off: 1, pairs: [] }, store: S933, slots: SLOTS, fixed: { "a1|2026-11-30": [5, 6] } });
assert.deepEqual(r2.grid["a1|2026-11-30"], [5, 6]);
const rp = report({ days, staff: A, grid: { ...r2.grid, "a2|2026-12-01": [1, 2] }, cfg: { pairs: [] }, store: S933, slots: SLOTS, busy: [{ staff_id: "a2", busy_date: "2026-12-01", type: "BAN", shifts: [2] }] });
assert.deepEqual(rp.busyHits, [{ id: "a2", d: "2026-12-01", kind: "ban", slots: [2] }]);

// File Excel: đọc lại bằng parser của baocao ra đúng lịch
const { parseShiftAoa } = await import("../../v2/js/lib-shift.js");
const rows = [{ id: "18450", name: "Đỗ Xuân Hùng", pos: "BP Quản Lý Siêu Thị - ĐMX" }, { id: "29649", name: "Nguyễn Thị Thy", pos: "BP All In One - ĐMX" }];
const grid = { "18450|2026-11-30": [4, 5, 6], "29649|2026-11-30": [1, 2, 3], "29649|2026-12-06": [2, 3, 4, 5] };
const { aoa } = sheetAoa({ days, rows, grid, slots: SLOTS });
const back = parseShiftAoa(aoa, "2026-11-28");
assert.ok(back.ok); assert.equal(back.days.length, 7);
assert.deepEqual(back.people.map((p) => [p.user, p.dept, p.days["2026-11-30"].slots, p.days["2026-12-06"].slots]),
  [["18450", "BP Quản Lý Siêu Thị - ĐMX", [4, 5, 6], []], ["29649", "BP All In One - ĐMX", [1, 2, 3], [2, 3, 4, 5]]]);
assert.equal(aoa[2][3], 7); assert.equal(aoa[3][3], 19.5);
assert.equal(importRows({ days, rows, grid, slots: SLOTS }).find((x) => x.staff_id === "29649" && x.d === "2026-12-06").hours, 12);
// D171: cho ca gãy nhưng không "về rồi quay lại chỉ để làm Ca 6" (4+6, 1236…); không còn ai khác thì vẫn phải đủ người Ca 6
{
  const lone = (g) => g.length > 1 && ((g.includes(6) && !g.includes(5)) || (g.includes(1) && !g.includes(2)));   // D172: thêm Ca 1 lẻ
  const cfg = { max_day_h: 14, min_day_h: 3, min_off: 0, min_slots: 2, prefer: ["1-3", "4-6"], avoid: ["1-2", "3-6"], gap_ok: true, off_registered_only: true, no_short: true, pairs: [["a1", "a2"]] };
  const off = (id, ...d) => d.map((x) => ({ staff_id: id, busy_date: days[x], type: "OFF", shifts: [] }));
  for (let s = 1; s <= 6; s++) {
    const r = solve({ days, staff: A, busy: off("a4", 5, 6), cfg, store: S933, slots: SLOTS, seed: s * 7919 });
    assert.ok(!Object.values(r.grid).some(lone), "D171: còn ngày làm lẻ Ca 1 / Ca 6 (seed " + s + ")");
    assert.equal(r.short.length, 0, "D171: thiếu người");
  }
  const r = solve({ days, staff: A, busy: [...off("a3", 0), ...off("a4", 0), { staff_id: "a1", busy_date: days[0], type: "BAN", shifts: [5] }], cfg, store: S933, slots: SLOTS });
  assert.ok(r.grid["a1|" + days[0]].includes(6), "D171: chỉ còn 2 người thì vẫn phải đủ Ca 6");
}
// D173: NV có OFF so giờ TB mỗi ngày (hơn 1–3h), tránh ngày < 7h, ít ngày dài / gãy, bù 4 tuần
{
  const { carryOf, isBreak3 } = await import("../../v2/js/lib-xepca.js");
  assert.ok(isBreak3([1, 2, 4, 5]) && isBreak3([1, 2, 4, 5, 6]) && !isBreak3([1, 2, 3, 4, 5]) && !isBreak3([1, 2, 5, 6]));
  const d28 = [...Array(28)].map((_, i) => new Date(Date.parse("2026-11-02T00:00:00Z") + i * 864e5).toISOString().slice(0, 10));
  const hist = d28.flatMap((d, i) => [{ staff_id: "a1", d, slots: i < 8 ? [1, 2, 4, 5, 6] : [1, 2, 3] }, { staff_id: "a2", d, slots: i < 4 ? [] : [4, 5, 6] }]);
  const c = carryOf(hist, ["a1", "a2"]);
  assert.deepEqual(c, { a1: { S: 8, T: -12, U: 4 }, a2: { S: -8, T: 12, U: -4 } });
  assert.deepEqual(carryOf(hist.slice(0, 10), ["a1", "a2"]), {}, "dưới 14 ngày thì không bù");
  const cfg = { max_day_h: 14, min_day_h: 3, min_off: 0, min_slots: 2, prefer: ["1-3", "4-6"], avoid: ["1-2", "3-6"], gap_ok: true, off_registered_only: true, no_short: true, hour_gap: 4, pairs: [["a1", "a2"]] };
  const off = [5, 6].map((x) => ({ staff_id: "a4", busy_date: days[x], type: "OFF", shifts: [] }));
  const r = solve({ days, staff: A, busy: off, cfg, store: S933, slots: SLOTS, seed: 7919 });
  const dup = r.per.reduce((t, p) => t + p.d + p.g, 0), o = r.fair.offAvg[0];
  console.log(`D173: dài + gãy ${dup} · dưới 7h ${r.under.length} · chênh giờ ${r.fair.hourGap} · OFF hơn ${o.diff}h/ngày`);
  assert.equal(r.short.length, 0); assert.equal(r.over.length, 0, "D173: dư người"); assert.equal(o.id, "a4"); assert.ok(o.diff >= 0.5 && o.diff <= 3, "NV OFF lệch giờ TB " + o.diff);
  assert.ok(dup <= 9, "nhiều ngày dài / gãy: " + dup); assert.ok(r.under.length <= 3, "nhiều ngày dưới 7h"); assert.ok(r.fair.hourGap <= 5, "chênh giờ " + r.fair.hourGap);
}
console.log("✅ xepca OK");
