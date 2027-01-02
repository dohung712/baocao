// D132 mốc thứ 2: node --experimental-strip-types --no-warnings supabase/tests/week_test.mjs
import { dayGoal, revDay, monGoal, needMon, weekEnd, weekRev, weekCon, powerOf, weekSplit, weekAssign } from "../functions/_shared/week-lib.js";
import { withWeek } from "../functions/_shared/dayplan-lib.ts";
import { revImg, conImg, staffImg, weekImg } from "../functions/_shared/export-svg.ts";
let n = 0; const bad = [];
const eq = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: ra ${JSON.stringify(got)}, đúng phải ${JSON.stringify(want)}`); }, r1 = (x) => Math.round(x * 10) / 10;

if (typeof process !== "undefined") { const { readFileSync } = await import("node:fs"), rd = (p) => readFileSync(new URL(p, import.meta.url), "utf8").replace(/\r\n/g, "\n"); eq("2 bản week-lib.js giống hệt", rd("../functions/_shared/week-lib.js") === rd("../../v2/js/week-lib.js"), true); }
eq("số môn: 12 cần 7, 7 cần 5, 13 cần 8, 1 cần 1", [12, 7, 13, 1, 0].map(needMon), [7, 5, 8, 1, 0]);
eq("chủ nhật tuần này", ["2026-12-19", "2026-12-20", "2026-12-21", "2026-12-29"].map(weekEnd), ["2026-12-20", "2026-12-20", "2026-12-27", "2026-12-31"]);

// Doanh thu: target 3100, đã bán 1800 tới 18/12, mốc 115% tới hết 20/12 = 3100 × 1,15 × 20/31 = 2300 → thiếu 500, 2 ngày, 250/ngày
const w = weekRev({ actual: 1800, target: 3100 }, "2026-12-18", "2026-12-19", 115);
eq("doanh thu mốc thứ 2", [w.to, w.gap, w.per, w.days, w.left, r1(w.fc)].map(r1), [2300, 500, 250, 2, 2, 100]);
eq("BI chụp trễ nửa ngày thì phải dư nửa ngày", r1(weekRev({ actual: 1800, target: 3100, forecast: (1800 * 31) / 18.5 }, "2026-12-18", "2026-12-19", 115).to), 2357.5);
eq("đủ rồi", weekRev({ actual: 2400, target: 3100 }, "2026-12-18", "2026-12-19", 115).ok, true);
eq("số tháng trước thì chờ", weekRev({ actual: 1800, target: 3100 }, "2026-12-31", "2027-01-01", 130), null);

const row = (name, actual, sl) => ({ name, type: sl ? "SỐ LƯỢNG" : "DOANH THU", actual, target: 31, forecast: (actual * 100) / 18 });
const rows = [row("A", 20), row("B", 18.5), row("C", 17, true), row("D", 16), row("E", 12), row("F", 5), row("G", 1), { name: "Topzone", type: "DOANH THU", actual: 1, target: 100 }];
const c = weekCon(rows, "2026-12-18", "2026-12-19");
eq("7 môn cần 5, đang có 2", [c.total, c.want, c.now, c.miss], [7, 5, 2, 3]);
eq("tool chọn môn dễ nhất", c.pick.map((x) => x.name), ["A", "B", "C", "D", "E"]);
eq("cần bán tới hết chủ nhật: B 1,5 giữ, C 3 cái, D 4", [c.all[1].need, c.all[1].hold, c.all[2].need, c.all[3].need], [1.5, true, 3, 4]);
const G = { months: { "2027-01": { pct: 111, mon: { TGD: 15, AAR: 8 } } } };
eq("D176 số môn đặt riêng theo tháng", [monGoal(G, "2027-01", "TGD"), monGoal(G, "2027-01", "AAR"), monGoal(G, "2027-02", "TGD"), monGoal({}, "2027-01", "TGD"), monGoal({ months: { "2027-01": { mon: { TGD: 0 } } } }, "2027-01", "TGD")], [15, 8, null, null, null]);
const R21 = Array.from({ length: 21 }, (_, i) => ({ name: "M" + i, type: "SỐ LƯỢNG", actual: i, target: 10 })), w21 = (g) => { const x = weekCon(R21, "2027-01-05", "2027-01-06", null, g); return [x.total, x.want, x.pick.length]; };
eq("21 môn: chưa đặt cần 12, đặt 15 cần 15, đặt quá thì bằng tổng", [w21(null), w21(15), w21(40)], [[21, 12, 12], [21, 15, 15], [21, 21, 21]]);
eq("quản lý đổi môn", weekCon(rows, "2026-12-18", "2026-12-19", ["F", "G", "không có"]).pick.map((x) => x.name), ["F", "G"]);

// Sức bán + chia: min 115% × 310 ÷ 31 = 11,5/ngày
eq("sức bán không dưới min", [powerOf({ t: 310, a: 90, el: 18, tot: 31 }, 115), powerOf({ t: 310, a: 90, el: 18, tot: 31 }, 115, 5), powerOf({ t: 310, a: 90, el: 18, tot: 31 }, 115, 20)].map((x) => r1(x.power)), [11.5, 11.5, 20]);
const sp = weekSplit(90, [{ id: "a", power: 20, hours: { "2026-12-19": 6, "2026-12-20": 6 } }, { id: "b", power: 10, hours: { "2026-12-19": 0, "2026-12-20": 6 } }, { id: "c", power: 10, hours: { "2026-12-19": 6, "2026-12-20": 6 } }], "2026-12-19", "2026-12-20");
eq("chia theo giờ × sức bán", ["a", "b", "c"].map((k) => [r1(sp.by.get(k).today), r1(sp.by.get(k).week)]), [[25.7, 51.4], [0, 12.9], [12.9, 25.7]]);
eq("cộng lại đủ số thiếu", r1([...sp.by.values()].reduce((a, x) => a + x.week, 0)), 90);
const g = weekAssign([{ name: "A", sl: false, need: 10 }, { name: "C", sl: true, need: 2.2 }, { name: "D", sl: false, need: 0 }], [{ id: "a", w: 20, pct: { A: 50 } }, { id: "b", w: 0 }, { id: "c", w: 10, pct: { A: 10 } }]);
eq("người nghỉ không nhận môn, số cái không chia lẻ", [[...g.keys()], [...g.values()].flat().filter((x) => x.n === "C").reduce((a, x) => a + x.q, 0), r1([...g.values()].flat().filter((x) => x.n === "A").reduce((a, x) => a + x.q, 0))], [["a", "c"], 3, 10]);
const many = weekAssign(Array.from({ length: 9 }, (_, i) => ({ name: "m" + i, sl: false, need: 1 })), [{ id: "a", w: 1 }, { id: "b", w: 1 }]);
eq("nhiều môn, ít người: môn nào cũng có người bán", new Set([...many.values()].flat().map((x) => x.n)).size, 9);
eq("giao 1 cái cho 1 người", [...weekAssign([{ name: "s", sl: true, need: 0.3 }], [{ id: "a", w: 1 }, { id: "b", w: 2 }]).values()].flat().length, 1);

// Cộng vào cam kết: lấy số cao hơn
const plan = { rev_need: 30, items: [{ n: "A", q: 5, b: 100, g: "keo" }, { n: "Z", q: 1, b: 10, g: "giu" }] }, p1 = withWeek(plan, { end: "2026-12-20", rev: 41.23, power: 12, items: [{ n: "A", q: 3, sl: false, p: 50, b: 100 }, { n: "C", q: 2, sl: true, p: 10, b: 9 }] });
eq("D177: thêm môn, doanh thu giữ nguyên", [p1.rev_need, p1.wk.rev, p1.items.map((x) => [x.n, x.q])], [30, undefined, [["A", 5], ["C", 2], ["Z", 1]]]);
eq("không có môn thì giữ nguyên", withWeek(plan, { end: "x", items: [] }).rev_need, 30);
// D177 mục tiêu ngày: target 3100, 31 ngày, đích 111% → thấp nhất 111/ngày, tối đa 200/ngày
const dg = (a, el, fc) => { const g = dayGoal({ a, t: 3100, el, tot: 31, fc }, 111); return [r1(g.need), g.over, g.capped]; };
eq("trên đích: giữ 111/ngày", dg(1500, 10), [111, true, false]);
eq("đã về đích cả tháng: vẫn 111/ngày", dg(3500, 20), [111, true, false]);
eq("dưới đích: (3441 − 1000) ÷ 21", dg(1000, 10), [116.2, false, false]);
eq("dưới đích nhiều: tối đa 200/ngày", dg(300, 20), [200, false, true]);
eq("lấy dự kiến của BI khi có", [dg(1112, 10, 112), dg(1112, 10, 110)], [[111, true, false], [111, false, false]]);
eq("ngày đầu tháng chưa có số", dg(0, 0), [111, false, false]);
eq("chưa có target", dayGoal({ a: 1, t: 0, el: 1, tot: 31 }, 111), null);
{ const P = (actual) => ({ actual, target: 3100, el: 10, tot: 31, fcPct: (actual * 310) / 3100 }), x = P(1500), y = P(1000);
  eq("cả siêu thị = cộng 2 siêu thị", r1(revDay({ actual: 2500, target: 6200, el: 10, tot: 31, fcPct: 125, parts: [x, y] }, 111).need), 227.2); }
eq("không có mốc thì như cũ", withWeek(plan, undefined), plan);

// Ảnh: dựng được cả khi thiếu số
const D = { date: "2026-12-19", dow: "T7", through: "2026-12-18", missing: [], stores: [{ name: "TGDĐ" }, { name: "Topzone" }], people: [], end: null };
eq("ảnh khi chưa có số", [revImg(D), conImg(D, D.stores[0]), staffImg(D), weekImg(D)].every((i) => i.svg.startsWith("<svg") && i.h > 200 && !/NaN|undefined|null/.test(i.svg)), true);

if (bad.length) { console.error("SAI:\n" + bad.join("\n")); if (typeof process !== "undefined") process.exit(1); } else console.log(`week_test: đạt ${n} phép thử`);
export const result = { n, bad };
