// D128 trang Sức khỏe: node supabase/tests/health_test.mjs
import { cardItems, person, rank, split } from "../../v2/js/lib-health.js";
let n = 0; const bad = [];
const eq = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: ra ${JSON.stringify(got)}, đúng phải ${JSON.stringify(want)}`); };

// Môn trên thẻ
eq("môn chưa có số tính 0%", cardItems([{ name: "A", pct: 50 }], ["B"], 2), [{ name: "A", pct: 50 }, { name: "B", pct: 0 }]);
eq("đọc dư môn: chỉ lấy đủ số môn của thẻ", cardItems([{ name: "A", pct: 5 }, { name: "B", pct: 6 }], ["X", "Y", "Z"], 2).length, 2);
eq("thẻ không ghi tổng số môn", cardItems([{ name: "A", pct: 5 }], ["X", "Y"], null).length, 3);
eq("không đếm trùng", cardItems([{ name: "Laptop", pct: 5 }], ["laptop", "B", "B"], null).length, 2);

// 1 bạn: ngày 18/31, đạt 60% = dự kiến 103%
const P = (id, sold, progs, o = {}) => person({ staff_id: id, name: id, dept: "TGDĐ", through: "2026-12-18", el: 18, tot: 31, s: { revenue_qd: sold, revenue_target: 1000, contest_total: progs.length, ...o }, programs: progs.map(([name, pct]) => ({ name, pct })), nodata: [] }, "2026-12-19");
const a = P("a", 600, [["M1", 60], ["M2", 58], ["M3", 243], ["Topzone", 90]]);
eq("dự kiến doanh thu", Math.round(a.fc * 10) / 10, 103.3);
eq("đếm môn dự kiến từ 100%, bỏ dòng tổng siêu thị", [a.ok, a.total], [2, 3]);
eq("môn gần 100% nhất", a.near.name, "M2");
eq("chưa có target doanh thu", P("x", 10, [], { revenue_target: null }).fc, null);

// Xếp hạng
const b = P("b", 900, [["M1", 10], ["M2", 10]]), c = P("c", 100, [["M1", 61], ["M2", 59]]), d = P("d", 300, [["M1", 61], ["M2", 20]]), e = P("e", 0, []);
const L = [a, b, c, d, e];
eq("hạng doanh thu", rank(L, "rev").map((x) => x.id), ["b", "a", "d", "c", "e"]);
eq("hạng thi đua: theo tỷ lệ, bạn chưa có môn không xếp", rank(L, "con").map((x) => x.id), ["c", "a", "d", "b"]);
eq("bằng tỷ lệ thì ai gần đủ hơn đứng trên", rank([d, P("f", 1, [["M1", 61], ["M2", 50]])], "con").map((x) => x.id), ["f", "d"]);
const s = split(rank(L, "rev"));
eq("5 bạn: 2 trên, 1 giữa, 2 dưới", [s.top.map((x) => x.pos), s.mid.map((x) => x.pos), s.low.map((x) => x.pos)], [[1, 2], [3], [4, 5]]);
eq("9 bạn: 3 trên, 3 dưới", [split(Array.from({ length: 9 }, () => ({}))).top.length, split(Array.from({ length: 9 }, () => ({}))).low.length], [3, 3]);
eq("1 bạn: không chia", split([a]).mid.length, 1);

if (bad.length) { console.log("✗ " + bad.join("\n✗ ")); throw new Error("health_test hỏng " + bad.length); }
console.log(`✓ ${n}/${n} đúng`);
