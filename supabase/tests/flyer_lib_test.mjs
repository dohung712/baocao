// D166 lib-flyer.js: chia đều, cắt đường, đọc file Cơ hội, tính hiệu quả (dữ liệu giả)
import assert from "node:assert/strict";
import * as L from "../../v2/js/lib-flyer.js";
const road = (i, a, n, len = 1, pay = "Ngày 5-10") => ({ i, a, n, pay, c: [16, 108], p: [[[16, 108], [16 + len / 110.6, 108]]] });
const area = (name, n, id) => ({ place: "a:" + name, name, roads: Array.from({ length: n }, (_, k) => road(id + k, name, `Đường ${name} ${k}`, 0.2 + (k % 4) * 0.3)) });
const A = [area("Phan Đăng Lưu - 30/4", 12, 100), area("30/4 - Tiểu La", 9, 200), area("Tiểu La - 30/4", 8, 300), area("Xô Viết Nghệ Tĩnh - NHT - CMT8", 20, 400), area("Xô Viết Nghệ Tĩnh - Phan Đăng Lưu", 15, 500), area("Đối diện siêu thị", 4, 600)];
const R = [["Đường A", 100, 1], ["Đường B", 50, 1], ["Đường C", 50, 1], ["Đường D", 50, 1], ["Đường E", 100, 1], ["Chợ Nguyễn Tri Phương", 200, 2], ["Lê Đại + Tân An", 200, 2]].map(([name, qty, people], i) => ({ id: i + 1, place: "r:" + (i + 1), name, qty, people, active: true, sort: i, last_used: null }));
const S = (n) => Array.from({ length: n }, (_, i) => "s" + i), perS = (r) => r.people.map((p) => p.tasks.reduce((a, t) => a + t.assigns.find((x) => x.s === p.s).q, 0));
let runs = 0;
for (let n = 1; n <= 11; n++) for (const total of [97, 500, 1000, 2003]) for (let k = 1; k <= A.length; k++) {
  const on = A.slice(0, k), o = L.autoArea(S(n), on, { "Phan Đăng Lưu - 30/4": ["s0"] }), r = L.buildArea(total, on.map((a) => ({ ...a, staff: o.get(a.place) }))); runs++;
  assert.deepEqual(r.errors, [], `${n} người, ${total} tờ, ${k} khu`); const q = perS(r);
  assert.equal(r.tasks.reduce((a, t) => a + t.q, 0), total); assert.ok(Math.max(...q) - Math.min(...q) <= 1, "đều từng người"); assert.equal(r.people.length, n, "ai cũng có phần");
  const ids = r.tasks.flatMap((t) => t.roadList.map((x) => x.i)); assert.equal(new Set(ids).size, ids.length, "không ai đi trùng đường"); assert.equal(ids.length, on.reduce((a, x) => a + x.roads.length, 0), "không sót đường");
  assert.ok(r.tasks.every((t) => t.assigns.length === 1 && t.q > 0));
}
for (let n = 1; n <= 7; n++) for (const total of [59, 300, 500]) { const a = L.autoRoute(total, S(n), R); if (!a) continue; runs++;
  const r = L.buildRoute(total, a.picks.map((p) => ({ ...p, ...R.find((x) => x.place === p.place), staff: p.staff }))); assert.deepEqual(r.errors, []); const q = perS(r); assert.ok(Math.max(...q) - Math.min(...q) <= 1); assert.equal(r.people.length, n);
  assert.ok(r.tasks.every((t) => t.assigns.length === 1 || L.isMarket(t.name)), "chỉ chợ mới nhiều người"); }
assert.equal(L.autoRoute(99999, S(3), R), null, "không đủ tuyến"); assert.ok(L.buildRoute(100, [{ ...R[0], staff: ["s0", "s1"] }]).errors[0].includes("chỉ 1 người"));
assert.ok(L.buildArea(100, [{ ...A[5], staff: S(5) }]).errors[0].includes("chỉ có 4 đường")); assert.ok(L.buildArea(0, []).errors.length === 2);
{ const r = L.buildArea(100, [{ ...A[0], staff: ["s0"] }, { place: "r:6", name: "Chợ Nguyễn Tri Phương", market: true, roads: [], staff: ["s1", "s2"] }]); assert.deepEqual(r.errors, []); assert.equal(r.tasks.reduce((a, t) => a + t.q, 0), 100); assert.equal(r.tasks[1].assigns.length, 2); }

// Đọc file: bảng mỗi ngày 1 dòng (dán từ Google Sheet, ô nhiều dòng có nháy)
const T1 = `T1/2027\tCHI TIẾT\nNGÀY\tÂM\tCƠ HỘI\tVIỆC\tPHỤ TRÁCH\n"Thứ 2\n4/1"\t27/11\tTUẦN LƯƠNG CHÍNH 5-10/1\t"1. Bắt đầu phát 1.200 tờ rơi: đối diện ST, 30/4 - Tiểu La - 2/9\n2. Roadshow"\tAn: tờ rơi\n"Thứ 3\n5/1"\t28/11\tTUẦN LƯƠNG\t1. Tờ rơi Phan Đăng Lưu - 30/4, Tiểu La - 30/4\tAn\n"Thứ 4\n6/1"\t29/11\tTUẦN LƯƠNG\t1. Tờ rơi XVNT - NHT - CMT8\tAn\n"Chủ nhật\n10/1"\t3/12\tHOT SALE\t1. Sáng phát tờ rơi chợ Nguyễn Tri Phương\t\n"Thứ 5\n14/1"\t7/12\t\t"1. Phát hết số tờ rơi còn lại\n2. Đếm số khách cầm tờ rơi vào ST"\t\n"Thứ 2\n18/1"\t11/12\tTẾT\t1. Tờ rơi Phan Đăng Lưu - 30/4\t`;
let p = L.suggestPlan(L.tsv(T1), "2027-01", A, R); assert.equal(p.days, 9, "6 ngày có dòng + 3 ngày trong kỳ lương 5-10/1"); assert.equal(p.total, 1200);
assert.deepEqual(p.rows.map((r) => [r.from.slice(8), r.places.join("|"), r.on]), [["04", "a:Đối diện siêu thị|a:30/4 - Tiểu La", true], ["05", "a:Phan Đăng Lưu - 30/4|a:Tiểu La - 30/4", true], ["06", "a:Xô Viết Nghệ Tĩnh - NHT - CMT8", true], ["10", "r:6", true], ["14", "", false], ["18", "a:Phan Đăng Lưu - 30/4", false]]);
assert.equal(p.rows.reduce((a, r) => a + r.qty, 0), 1200); assert.ok(p.rows[1].why.includes("LƯƠNG") && !JSON.stringify(p.rows).includes("An: tờ rơi"));
let g = L.batches(p.rows); assert.deepEqual(g.map((x) => [x.from, x.to, x.days, x.qty]), [["2027-01-04", "2027-01-10", 7, 1200]]); assert.equal(L.batches(p.rows.map((r) => ({ ...r, camp: 5 }))).length, 0);
assert.equal(L.suggestPlan(L.tsv(T1), "2027-02", A, R).days, 0, "sai tháng thì không đọc");
// Lịch dạng ô, số ngày trần kiểu Excel "7.0", không ghi tờ rơi → gợi ý theo ngày lương + sự kiện
const cal = [["", "TUẦN 1", "CƠ HỘI", "NGÀY", "7.0", "8.0", "9.0", "10.0", "11.0"], ["", "", "", "Vụ mùa", "TUẦN LƯƠNG 7-10/12"], ["", "", "", "Sự kiện", "", "", "", "", "Mở bán máy mới"], ["", "TUẦN 2", "CƠ HỘI", "NGÀY", "14.0", "15.0", "16.0", "17.0", "18.0"], ["", "", "", "Vụ mùa"]];
p = L.suggestPlan(cal, "2026-12", A, R, 600); assert.equal(p.days, 10); assert.deepEqual(p.rows.map((r) => [r.from, r.to]), [["2026-12-07", "2026-12-10"], ["2026-12-11", "2026-12-11"]]); assert.deepEqual(p.rows[1].places, ["a:Đối diện siêu thị"]); assert.equal(p.rows.reduce((a, r) => a + r.qty, 0), 600);
assert.ok(L.isPay("Tuần lương công nhân") && !L.isPay("Hàng chất lượng cao, số lượng ít")); assert.ok(L.payHit("Ngày 1-5 và 5-10", 8, 12) && !L.payHit("Ngày 1-5", 8, 12));

// Hiệu quả
const places = [{ k: "a:X", code: "K1", n: "X" }, { k: "a:Y", code: "K2", n: "Y" }, { k: "a:Z", code: "K3", n: "Z" }], task = (a, q, done, due = "2026-12-08") => ({ area: a, qty: q, due_date: due, assigns: [{ qty: q, done_at: done == null ? null : "x", done_qty: done }] });
const camps = [{ id: 1, start_date: "2026-12-06", cost_print: 300000, cost_labor: null, tasks: [task("X", 200, 200), task("Y", 300, 300), task("Z", 100, 40)] }];
let id = 0; const c = (o) => ({ id: ++id, campaign_id: 1, place: "a:X", is_new: true, stage: "ask", via: "street", came_on: null, amount: null, dup_of: null, ...o });
const custs = [...Array(8)].map(() => c({})).concat([c({ stage: "bought", via: "flyer", came_on: "2026-12-10", amount: 1000000 }), c({ dup_of: 9, stage: "bought", via: "flyer", came_on: "2026-12-12", amount: 500000 }), c({ place: "a:Y" }), c({ place: "", campaign_id: null }), c({ campaign_id: 99 })]);
const r = L.results({ camps, custs, places, today: "2026-12-28", hits: [{ code: "K1", d: "2026-12-07", n: 4 }, { code: "K1", d: "2026-12-01", n: 9 }] }), by = Object.fromEntries(r.rows.map((x) => [x.place, x]));
assert.equal(by["a:X"].all, 9, "trùng số tính 1 khách"); assert.equal(by["a:X"].orders, 2); assert.equal(by["a:X"].money, 1500000); assert.equal(by["a:X"].withFlyer, 1); assert.equal(by["a:X"].hits, 4, "không tính lượt quét trước đợt"); assert.equal(by[""].all, 1);
assert.equal(by["a:X"].tip.k, "again"); assert.equal(by["a:Y"].tip.k, "drop"); assert.equal(by["a:Z"].tip.k, "wait"); assert.equal(by["a:Z"].per100, null, "ít tờ thì không ra tỷ lệ");
assert.ok(Math.abs(by["a:X"].cost - 300000 * 200 / 540) < 1e-6); assert.ok(by["a:X"].perNew > 0); assert.equal(by["a:Y"].perNew, null); assert.equal(Math.round(r.total.cost), 300000);
const early = L.results({ camps, custs, places, today: "2026-12-10" }); assert.ok(early.rows.filter((x) => x.place).every((x) => x.tip.k === "wait"), "mới phát thì chưa kết luận");
assert.equal(L.results({ camps: [{ ...camps[0], cost_print: null }], custs, places, today: "2026-12-28" }).total.perNew, null, "chưa nhập chi phí thì không tính");
assert.equal(L.phoneFix("+84 905 111 222"), "0905111222");
console.log(`flyer_lib: đạt (${runs} lần chia)`);
