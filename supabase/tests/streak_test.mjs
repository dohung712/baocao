// D151 chuỗi 7 ngày: node --no-warnings supabase/tests/streak_test.mjs
import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
import { streaks, byItem, nudge, nudgeItem, after, teleText } from "../functions/_shared/streak-lib.js";
const rd = (p) => readFileSync(new URL(p, import.meta.url), "utf8").replace(/\r\n/g, "\n"); assert.equal(rd("../functions/_shared/streak-lib.js"), rd("../../v2/js/streak-lib.js"), "2 bản streak-lib.js giống hệt");
const D = (n) => `2026-12-${String(n).padStart(2, "0")}`, min = () => 115;
const run = (o, m = min, span) => streaks({ today: D(24), from: "2026-11-23", alias: {}, items: [], staff: [{ id: "1", name: "Nguyễn Văn An", dept: "TGDĐ" }], off: [], commits: [], ...o }, m, span)[0];
const card = (d, r, p = [], o = {}) => ({ s: "1", d: d > 0 ? D(d) : `2026-11-${30 + d}`, r, t: 620, n: 9, p, z: [], ...o }), k = (l) => l.map((c) => c.k).join(" ");
// Doanh thu: min = 620 × 115% ÷ 31 = 23 tr
let p = run({ cards: [16, 17, 18, 19, 20, 21, 22, 23].map((d, i) => card(d, [100, 123, 130, 153, 153, 176, 199, 222][i])), off: [{ s: "1", d: D(20) }] });
assert.equal(p.rev.min, 23); assert.equal(k(p.rev.cells), "ok low ok off ok ok ok"); assert.deepEqual([p.rev.ok, p.rev.n, p.rev.run, p.rev.good], [5, 6, 4, true], "OFF không làm đứt chuỗi");
assert.deepEqual(p.days, [17, 18, 19, 20, 21, 22, 23].map(D), "7 ngày gần nhất, không tính hôm nay");
assert.equal(run({ cards: [card(22, 100), card(23, 120)] }, () => 100).rev.cells[6].k, "ok", "mức min riêng từng bạn");
p = run({ cards: [card(20, 100), card(22, 146), card(23, 150)] }); assert.equal(k(p.rev.cells.slice(4)), "na ok low", "thiếu thẻ 21: chia đều 2 ngày");
p = run({ cards: [card(20, 100), card(22, 125), card(23, 126)], off: [{ s: "1", d: D(21) }] }); assert.equal(k(p.rev.cells.slice(4)), "off ok low", "ngày thiếu là OFF thì tính cả cho ngày làm");
p = run({ cards: [card(21, 100), card(22, 130)], off: [{ s: "1", d: D(22) }] }); assert.equal(p.rev.cells[5].k, "ok", "OFF mà có số thì tính");
// Môn: có số / vượt số (115 ÷ 31 = 3,7) / trống
const it = (vals, o = {}) => run({ cards: vals.map((v, i) => card(24 - vals.length + i, 1, v === null ? [["Khác", 5]] : [["Loa", v]])), ...o }).items.find((x) => x.name === "Loa");
let x = it([10, 10, 13, 13, 13, 17, 17, 17]); assert.equal(k(x.cells), "zero sold zero zero over zero zero"); assert.deepEqual([x.sold, x.over, x.dry, x.flag], [2, 1, 2, false]);
x = it([10, 10, 14, 14, 14, 14, 14, 14]); assert.deepEqual([x.dry, x.flag, Math.round(x.fc)], [5, true, 19]);
x = it([10, 10, 14, 14, 14, 14, 14, 14], { off: [{ s: "1", d: D(21) }, { s: "1", d: D(22) }] }); assert.equal(x.dry, 3, "ngày OFF không tính là trống");
assert.equal(it([90, 90, 90, 90, 90, 90, 90, 90]).flag, false, "lũy kế từ 90% thì không cảnh báo");
assert.equal(it([80, 80, 80, 80, 80]).flag, true);
x = it([10, 10, 10, null, 10, 10, 10, 10]); assert.equal(x.cells[2].k, "zero", "thẻ đọc sót môn, hôm sau không tăng: vẫn là trống"); x = it([10, 10, 10, null, 19, 19, 19, 19]); assert.equal(k(x.cells.slice(2, 4)), "na over", "đọc sót rồi có tăng: ngày sót là chưa rõ");
p = run({ cards: [22, 23].map((d) => card(d, 1, [["Khác", 5]], { z: ["Loa", "Topzone"], n: 2 })) }); x = p.items.find((y) => y.name === "Loa"); assert.deepEqual([x.pct, x.dry, x.flag], [0, 23, true], "chưa có số từ đầu tháng = 0%"); assert.ok(!p.items.some((y) => y.name === "Topzone"), "bỏ dòng tổng siêu thị");
p = run({ cards: [card(22, 1, [["Loa", 20]]), card(23, 1, [["Khác", 5]], { z: ["Loa"], n: 9 })] }); assert.equal(p.items.find((y) => y.name === "Loa").pct, 20, "đang 20% mà thẻ sau báo chưa có số: giữ 20%");
// Sang tháng: BI tính lại từ 0, chuỗi trống nối tiếp
p = streaks({ today: "2026-12-03", from: "2026-11-02", alias: {}, items: [], staff: [{ id: "1", name: "A", dept: "TGDĐ" }], off: [], commits: [], cards: [card(-2, 1, [["Loa", 50]]), card(-1, 1, [["Loa", 50]]), card(0, 1, [["Loa", 50]]), card(1, 1, [["Loa", 0]]), card(2, 1, [["Loa", 0]])] }, min)[0];
assert.deepEqual([p.items[0].dry, k(p.items[0].cells.slice(-4))], [4, "zero zero zero zero"]);
// Gộp tên theo bảng tên môn, đếm cam kết sáng: 1 ngày 1 lần
p = run({ alias: { "vi tra sau": "Trả chậm FE" }, cards: [20, 21, 22, 23].map((d) => card(d, 1, [[d % 2 ? "Ví trả sau" : "Trả chậm FE", 9]])), commits: [{ s: "1", d: D(22), i: ["Ví trả sau", "Trả chậm FE"], ok: [] }, { s: "1", d: D(23), i: ["Trả chậm FE"], ok: ["Trả chậm FE"] }, { s: "1", d: "2026-11-30", i: ["Trả chậm FE"], ok: [] }, { s: "2", d: D(23), i: ["Trả chậm FE"], ok: [] }] });
assert.equal(p.items.length, 1); assert.deepEqual([p.items[0].cm, p.items[0].cmOk, p.cmDays], [2, 1, 2]);
assert.match(nudge(p).body, /Trả chậm FE: 3 ngày, cam kết 2 lần, đạt 1/); assert.equal(byItem([p])[0].flags, 1);
const t = teleText([{ ...p, name: "Trần <B>" }], D(23)); assert.match(t, /tới hết 23\/12/); assert.match(t, /Trần &lt;B&gt;<\/b>: Trả chậm FE 3 ngày \(cam kết 2, đạt 1\)/); assert.equal(teleText([{ ...p, flags: [] }], D(23)), null);
const many = Array.from({ length: 90 }, (_, i) => ({ ...p, name: "Bạn số " + i })); const big = teleText(many, D(23)); assert.ok(big.length <= 4096 && (big.match(/<b>/g).length === big.match(/<\/b>/g).length), "tin dài vẫn đúng thẻ");
assert.deepEqual(streaks({ today: D(24), from: D(1), staff: [{ id: "1", name: "A", dept: "TGDĐ" }], cards: [] }, min), []);
// D158 chọn 7 / 10 / 15 ngày / đầu tháng, so kỳ trước, nhắc theo môn, theo dõi sau nhắc
{ const cards = Array.from({ length: 31 }, (_, i) => i - 7).map((n) => card(n, n > 0 ? n * 23 : 700 + n * 23, [["Loa", n > 0 ? Math.min(n, 19) * 2 : 50]])).filter((c) => c.d >= "2026-11-23" && c.d <= D(23));
  const at = (span) => run({ cards }, min, span);
  assert.deepEqual([7, 10, 15, "m"].map((s) => { const q = at(s); return [q.days.length, q.days[0], q.rev.cells.length, q.items[0].cells.length]; }), [[7, D(17), 7, 7], [10, D(14), 10, 10], [15, D(9), 15, 15], [23, D(1), 23, 23]]);
  const a = at(7), m = at("m"); assert.deepEqual([a.rev.ok, a.rev.n, a.rev.pre.ok, a.rev.pre.n, a.rev.sum], [7, 7, 7, 7, 161]); assert.deepEqual([a.items[0].gain, a.items[0].was, a.items[0].dry], [6, 14, 4]); assert.deepEqual([m.rev.pre, m.items[0].was, m.items[0].gain], [null, null, 38], "từ đầu tháng thì không có kỳ trước");
  assert.deepEqual([at(15).items[0].dry, at("m").items[0].flag], [4, a.items[0].flag], "đổi số ngày xem không đổi cảnh báo");
  assert.deepEqual([after(a.items[0], D(18)), after(a.items[0], D(20)), after(a.items[0], D(24))], ["ok", "no", "wait"]); const n = nudgeItem(a.items[0]); assert.equal(n.title, "Loa: 4 ngày chưa ra số"); assert.match(n.body, /Lũy kế 38%, dự kiến 51%, chưa cam kết lần nào\.\nCần thêm 7,8% target mỗi ngày/);
  const j = streaks({ today: "2026-12-01", from: "2026-10-31", alias: {}, items: [], staff: [{ id: "1", name: "A", dept: "TGDĐ" }], off: [], commits: [], cards: [card(-1, 10), card(0, 40)] }, min, "m")[0]; assert.deepEqual([j.days.length, j.days[0]], [30, "2026-11-01"], "ngày 1: xem trọn tháng trước"); }
console.log("✓ streak_test");
