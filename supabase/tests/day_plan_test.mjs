// D126 cam kết hằng ngày + 3 tin mỗi ca: node --experimental-strip-types --no-warnings supabase/tests/day_plan_test.mjs
import { planOf, gradeOf, minOf, storeNeeds, blocksOf, phaseAt, digestText, pushRule, up, money, withDry } from "../functions/_shared/dayplan-lib.ts";
let n = 0; const bad = [];
const eq = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: ra ${JSON.stringify(got)}, đúng phải ${JSON.stringify(want)}`); };

// Mức min: riêng từng người → chung tháng → đích siêu thị của tháng (D177)
eq("min riêng", minOf({ STAFF_MIN: { "2026-12": { all: 120, a: 110 } } }, "a", "2026-12"), 110);
eq("min chung", minOf({ STAFF_MIN: { "2026-12": { all: 120 } } }, "b", "2026-12"), 120);
const SG = { pct: 130, months: { "2026-12": { pct: 115 }, "2027-01": { pct: 111 } } };
eq("min mặc định = đích tháng", ["2026-12", "2027-01", "2027-02"].map((m) => minOf({ STAFF_MIN: { "2026-12": { b: 999 } }, STORE_GOAL: SG }, "b", m)), [115, 111, 130]);

// Đề xuất: dưới min → chia đều phần thiếu cho ngày còn lại · từ min trở lên → +5%
const card = (sold, progs = []) => ({ through: "2026-12-18", el: 18, tot: 31, sold, target: 1000, progs });
const low = planOf(card(400), 115), good = planOf(card(800), 115);
eq("dưới min: (1150 − 400) / 13", [low.rev_need, low.goal_pct], [57.7, 115]);
eq("đang tốt: 1150 ÷ 31, không cộng 5%", [good.rev_need, good.goal_pct], [37.1, 115]);
eq("thiếu quá nhiều: tối đa 200% target ngày", planOf(card(100), 115).rev_need, 64.6);
eq("đầu tháng chưa có thẻ BI", planOf({ through: null, el: 0, tot: 31, sold: 0, target: 620, progs: [] }, 115).rev_need, 23);
eq("không có target", planOf({ ...card(1), target: null }, 115), null);

// Môn: 2–3 môn, ưu tiên môn siêu thị đang cần; môn đủ 100% hoặc không rõ target thì bỏ
const P = [{ n: "A", p: 50, b: 100, sl: false }, { n: "B", p: 30, b: 10, sl: true }, { n: "C", p: 120, b: 5 }, { n: "D", p: 58, b: 40 }, { n: "E", p: 10, b: 9 }, { n: "F", p: 20, b: 0 }];
eq("không có môn siêu thị cần → 2 môn gần đích nhất", planOf(card(400, P), 115).items.map((x) => x.n), ["D", "A"]);
eq("môn siêu thị cần đứng trước", planOf(card(400, P), 115, new Map([["E", "keo"], ["B", "giu"]])).items.map((x) => x.n), ["B", "E"]);
eq("môn đếm cái làm tròn lên", planOf(card(400, P), 115, new Map([["B", "giu"]])).items[0].q, 1);
eq("môn tiền: (100 − 50)% × 100 / 13", planOf(card(400, P), 115, new Map([["A", "keo"]])).items[0].q, 3.9);
eq("số quá nhỏ (dưới 50 nghìn) thì bỏ", planOf(card(400, [{ n: "S", p: 61, b: 0.45 }, ...P]), 115).items.map((x) => x.n), ["D", "A"]);
eq("siêu thị: giữ / kéo / để sau / đã đủ", [...storeNeeds([{ name: "g", target: 100, actual: 60, forecast: 103.3 }, { name: "k", target: 100, actual: 45, forecast: 77.5 }, { name: "x", target: 100, actual: 10, forecast: 17 }, { name: "d", target: 100, actual: 101, forecast: 174 }], "2026-12-18")], [["g", "giu"], ["k", "keo"]]);

// D151 môn chưa ra số lâu nhất lên đầu, tối đa 4 môn, không trùng tên
{ const cd = card(400, P), pl = planOf(cd, 115), names = (x) => x.items.map((i) => i.n), moc = { ...pl, items: ["D", "A", "B", "F2"].map((n, i) => ({ n, q: 1, g: i < 3 ? "moc" : "xa" })) };
  const w = withDry(pl, cd, [{ n: "E", d: 9 }, { n: "A", d: 4 }]); eq("thêm môn trống lên đầu", names(w), ["E", "D", "A"]); eq("số = min chia đều mỗi ngày", [w.items[0].q, w.items[0].g, w.items[0].dry], [0.34, "trong", 9]);
  const o = withDry(pl, cd, [{ n: "A", d: 4 }]); eq("đã có trong danh sách: chỉ đưa lên đầu, giữ số", [names(o), o.items[0].q, o.items[0].dry], [["A", "D"], 3.9, 4]);
  eq("đủ 4 môn: thay môn không phải mục tiêu tuần", names(withDry(moc, cd, [{ n: "E", d: 9 }])), ["E", "D", "A", "B"]);
  eq("môn không có target hoặc đã đủ 100% thì lấy môn kế", names(withDry(pl, cd, [{ n: "F", d: 20 }, { n: "C", d: 12 }, { n: "lạ", d: 11 }, { n: "B", d: 3 }]))[0], "B");
  eq("không có môn trống thì như cũ", withDry(pl, cd, []), pl); eq("chưa có đề xuất", withDry(null, cd, [{ n: "A", d: 4 }]), null); }

// Chấm: số BI hôm sau trừ hôm trước
const row = { rev: 30, rev_need: 30, accepted_at: "x", pick: [{ n: "A", q: 4, b: 100 }, { n: "B", q: 1, sl: true, b: 10 }], items: [] };
const c = (through, sold, a, b) => ({ through, sold, progs: [{ n: "A", p: a }, { n: "B", p: b }] });
eq("đạt hết", gradeOf(row, c("2026-12-17", 400, 50, 30), c("2026-12-18", 431, 54, 40)).verdict, "dat");
eq("đạt 1 phần", gradeOf(row, c("2026-12-17", 400, 50, 30), c("2026-12-18", 431, 50, 40)).verdict, "gan");
eq("chưa đạt", gradeOf(row, c("2026-12-17", 400, 50, 30), c("2026-12-18", 400, 50, 30)).verdict, "chua");
eq("BI thiếu 1 ngày → chia đôi", [gradeOf(row, c("2026-12-16", 400, 50, 30), c("2026-12-18", 460, 58, 50)).got_rev, gradeOf(row, c("2026-12-16", 400, 50, 30), c("2026-12-18", 460, 58, 50)).got_days], [30, 2]);
eq("chưa nhận → có số nhưng không chấm", gradeOf({ ...row, accepted_at: null }, c("2026-12-17", 400, 50, 30), c("2026-12-18", 431, 54, 40)).verdict, null);
eq("ngày 1 của tháng", gradeOf(row, null, c("2026-12-01", 35, 4, 10)).got_rev, 35);

// 3 tin mỗi ca
const S = ["07:30-09:00", "09:00-12:00", "12:00-15:00", "15:00-18:00", "18:00-21:00", "21:00-22:00"], at = (slots, hm, r) => phaseAt(blocksOf(slots, r, S), Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3)))?.k || null;
eq("ca sáng 1-2-3", ["07:10", "07:20", "07:50", "11:20", "11:50", "14:20", "14:50"].map((t) => at([1, 2, 3], t)), [null, "shift", null, "shift2", null, "shift3", null]);
eq("ca gãy 1-2 + 5-6: giữa ca = lúc vào lại", ["07:30", "13:00", "18:00", "21:20"].map((t) => at([1, 2, 5, 6], t)), ["shift", null, "shift2", "shift3"]);
eq("nghỉ", at([], "09:00"), null);
eq("giờ ghi tay", at([], "10:00", [["10:00", "14:00"]]), "shift");
eq("tin đầu ca", digestText({ k: "shift", plan: { rev_need: 57.7, items: [{ n: "Laptop", q: 22.4 }] }, prev: { verdict: "gan", got_rev: 20, rev: 30 }, jobs: [{ title: "Cuối ca", hm: "21:30" }] }),
  { title: "Hôm nay bạn cần bán 57,7 tr", body: "Hôm trước bán 20 tr, cam kết 30 tr: chưa đạt\nĐẩy: Laptop 22,4 tr\n1 việc trong ca:\n• Cuối ca (hạn 21:30)\nBấm để nhận cam kết hôm nay, trong 30 phút đầu ca" });
eq("không có gì để nói thì không gửi", [digestText({ k: "shift" }), digestText({ k: "shift2" }), digestText({ k: "shift3", end: "22:00" })], [null, null, null]);
eq("cuối ca", digestText({ k: "shift3", end: "22:00", jobs: [{ title: "Vệ sinh", hm: "21:30" }] }).title, "Sắp hết ca 22:00: còn 1 việc");

// Tin nào đẩy ngay
eq("NV", [{ kind: "over" }, { kind: "shift" }, { kind: "event" }, { kind: "manual", tag: "ql-remind" }, { kind: "new" }, { kind: "new", now: true }, { kind: "soon" }, { kind: "nag" }, { kind: "manual", tag: "race-2026-12-19" }].map((d) => pushRule(d, true)), ["now", "now", "now", "now", "hold", "now", "drop", "drop", "hold"]);
eq("quản lý nhận như cũ", [{ kind: "new" }, { kind: "nag" }, { kind: "manual", tag: "commit-1" }].map((d) => pushRule(d, false)), ["now", "now", "now"]);
eq("làm tròn", [up(3.01), up(0.123), up(0), up(0.2, true), money(1234), money(0.28), money(38.5)], [3.1, 0.13, 0, 1, "1,23 tỷ", "280k", "38,5 tr"]);

if (bad.length) throw new Error(`${bad.length}/${n} sai:\n` + bad.join("\n"));
console.log(`✅ day_plan: ${n}/${n} đúng`);
