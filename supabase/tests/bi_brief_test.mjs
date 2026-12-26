// Kiểm thử bản tin nhanh số BI (v2/js/bi-brief.js) — dùng số thật dạng triệu đồng của ngày 09/12 (TGDĐ 895 / 2.970, Topzone 2.929 / 7.897).
//   node supabase/tests/bi_brief_test.mjs
import assert from "node:assert/strict";
import { briefParts, tr, cnt, pc, ageMinutes, ageText } from "../../v2/js/bi-brief.js";

// giống plan() trong v2/js/bi.js
function plan(actual, target, el, tot, forecast = null) {
  const left = el && tot ? Math.max(0, tot - el) : null, gap = target ? Math.max(0, target - actual) : null, pace = el ? actual / el : null;
  const fc = forecast ?? (pace !== null && tot ? pace * tot : null);
  return { actual, target, el, tot, left, gap, pace, fc, pct: target ? (actual * 100) / target : null, fcPct: target && fc !== null ? (fc * 100) / target : null, perDay: gap !== null ? (left ? gap / left : gap) : null };
}
const NOW = Date.parse("2026-12-10T03:42:00Z");   // 10:42 giờ VN
const rev = { TGD: plan(895, 2970, 9, 31, 2935), AAR: plan(2929, 7897, 9, 31, 9603) };
const total = plan(895 + 2929, 2970 + 7897, 9, 31, 2935 + 9603);
const row = (name, actual, target, rate, fc, type = "DOANH THU") => ({ branch: "TỔNG", name, type, actual, target, rate_month: rate, forecast: fc });
const contestRows = [
  row("Trả chậm Homecredit", 392.62, 2036.46, 19.3, 66.4), row("Laptop", 133.25, 683.47, 19.5, 67.2),
  row("Avapos (SIM/VAS)", 4.44, 20.25, 21.9, 75.5), row("Điện thoại OPPO", 23.99, 161.98, 14.8, 51), row("Phụ kiện", 90, 100, 90, 120),
  row("SIM số đẹp", 18, 30, 60, 95, "SỐ LƯỢNG"), { ...row("Laptop", 1, 5, 20, 60), branch: "TGD" },
];
const base = { total, rev, through: "2026-12-09", days: { el: 9, tot: 31, left: 22 }, contestRows, contest: { TGD: { data_through: "2026-12-09" }, AAR: { data_through: "2026-12-09" } },
  revAt: "2026-12-10T03:40:00+00:00", contestAt: "2026-12-10T03:41:00+00:00", cardAt: null, held: [], errors: [], day: null };

// 1) định dạng tiền / số / %
assert.equal(tr(895), "895 tr"); assert.equal(tr(52), "52 tr"); assert.equal(tr(4.44), "4,4 tr"); assert.equal(tr(2929), "2,93 tỷ");
assert.equal(tr(1000), "1,00 tỷ"); assert.equal(tr(10867), "10,87 tỷ"); assert.equal(tr(0), "0 tr"); assert.equal(tr(-120), "-120 tr"); assert.equal(tr(null), "—"); assert.equal(tr("abc"), "—");
assert.equal(cnt(18), "18"); assert.equal(cnt(7.46), "7,5"); assert.equal(cnt(250.4), "250"); assert.equal(pc(98.8), "99%"); assert.equal(pc(null), "—");
assert.equal(ageMinutes("2026-12-10T03:40:00Z", NOW), 2); assert.equal(ageMinutes(null, NOW), null); assert.equal(ageText(0), "vừa xong"); assert.equal(ageText(45), "45 phút trước"); assert.equal(ageText(135), "2 giờ 15 phút trước"); assert.equal(ageText(120), "2 giờ trước");

// 2) buổi sáng: số tháng + thi đua, chưa có ảnh trong ngày
let b = briefParts(base, NOW, { goal: 120 });
console.log(b.text);
assert.equal(b.empty, false); assert.deepEqual(b.has, { day: false, month: true, contest: true });
assert.match(b.lines[0], /^📊 SỐ LIỆU BI 10\/12 10:42 · tool đọc ảnh lúc 10:41$/);   // mốc = ảnh đọc gần nhất (thi đua 10:41)
assert.ok(b.lines.some((l) => l.startsWith('⏱️ Trong ngày: chưa có ảnh "Doanh thu theo ngày"')));
assert.ok(b.lines.includes("💰 Lũy kế tháng (tới hết 09/12, ngày 9/31): 3,82 tỷ / 10,87 tỷ = 35% · dự kiến 115%"));
assert.ok(b.lines.some((x) => /^   Để về 120%: còn thiếu 9,2\d? tỷ → cần 419 tr\/ngày \(còn 22 ngày\) · đang bán 425 tr\/ngày$/.test(x)), b.lines.join("\n"));
assert.ok(!b.text.includes("320 tr/ngày") && !b.text.includes("7,04 tỷ"), "D162: có đích riêng thì không nói số theo 100%");
assert.ok(briefParts(base, NOW, { goal: 100 }).lines.includes("   Còn thiếu 7,04 tỷ → cần 320 tr/ngày (còn 22 ngày) · đang bán 425 tr/ngày"));
assert.ok(b.lines.includes("   TGDĐ 895 tr / 2,97 tỷ (30% · dự kiến 99%) · Topzone 2,93 tỷ / 7,90 tỷ (37% · dự kiến 122%)"));
assert.ok(b.lines.includes("🏁 Thi đua toàn siêu thị (tới hết 09/12): 1/6 môn dự kiến ≥ 100%"));   // chưa môn nào đạt thật → không in "đã đạt 0"
const near = b.lines.find((l) => l.includes("Gần đạt, nên đẩy"));
assert.ok(near.includes("SIM số đẹp (dự kiến 95%, còn 12)") && !near.includes("SIM số đẹp (dự kiến 95%, còn 12 tr"), near);   // môn SỐ LƯỢNG không có "tr"
assert.ok(near.indexOf("SIM số đẹp") < near.indexOf("Avapos") && !near.includes("Laptop"), "xếp theo dự kiến giảm dần, môn dưới 70% không vào mục gần đạt: " + near);
assert.ok(near.includes("Avapos (SIM/VAS) (dự kiến 76%, còn 15,8 tr)"), near);
assert.ok(!near.includes("(dự kiến 60%"), "dòng của riêng 1 siêu thị (branch TGD) không lẫn vào bản tin tổng");
assert.ok(b.lines.some((l) => l.startsWith("   ⚠️ Yếu nhất: Điện thoại OPPO (dự kiến 51%)")), b.lines.join("\n"));
assert.equal(b.stale, false); assert.equal(b.ageMin, 1);

// thứ tự kênh cố định dù ảnh Topzone vừa đọc xong sau cùng
b = briefParts({ ...base, rev: { AAR: rev.AAR, TGD: rev.TGD } }, NOW);
assert.ok(b.lines.includes("   TGDĐ 895 tr / 2,97 tỷ (30% · dự kiến 99%) · Topzone 2,93 tỷ / 7,90 tỷ (37% · dự kiến 122%)"), b.lines.join("\n"));
// 3) có ảnh trong ngày (1 + 2 siêu thị) → tổng 2 siêu thị
const day = { date: "2026-12-10", stores: { TGD: { channel: "TGD", dt_qd: 245, target_day: 510, at: "2026-12-10T03:30:00+00:00" }, AAR: { channel: "AAR", dt_qd: 700, target_day: 1050, at: "2026-12-10T03:31:00+00:00" } } };
b = briefParts({ ...base, day }, NOW);
assert.ok(b.lines.includes("⏱️ Trong ngày 10/12 (BI chụp 10:31): TGDĐ 245 tr / 510 tr (48%) · Topzone 700 tr / 1,05 tỷ (67%) · Tổng 945 tr / 1,56 tỷ (61%)"), b.lines.join("\n"));
assert.deepEqual(b.has, { day: true, month: true, contest: true });
b = briefParts({ ...base, day: { date: "2026-12-10", stores: { AAR: day.stores.AAR } } }, NOW);
assert.ok(b.lines.some((l) => l.startsWith("⏱️ Trong ngày 10/12") && l.includes("Topzone 700 tr / 1,05 tỷ (67%)") && !l.includes("Tổng")), "chỉ 1 siêu thị thì không có dòng Tổng");
b = briefParts({ ...base, day: { ...day, date: "2026-12-09" } }, NOW);   // ảnh trong ngày của HÔM QUA không được coi là hôm nay
assert.equal(b.has.day, false);

// 4) ảnh trong ngày mới hơn ảnh tháng → mốc cập nhật lấy theo ảnh trong ngày; ảnh chỉ có số trong ngày (chưa có số tháng)
b = briefParts({ ...base, revAt: "2026-12-10T00:00:00Z", contestAt: "2026-12-10T00:00:00Z", day }, NOW);
assert.match(b.lines[0], /tool đọc ảnh lúc 10:31$/);
b = briefParts({ day, contestRows: [], rev: {}, total: null, held: [] }, NOW);
assert.equal(b.empty, false); assert.ok(b.lines[1].startsWith("⏱️ Trong ngày 10/12")); assert.ok(b.lines.includes("🏁 Thi đua: chưa có ảnh BC Thi đua"));

// 5) chưa có số nào / số cũ / ảnh nghi sai
b = briefParts(null, NOW); assert.equal(b.empty, true); assert.match(b.text, /Chưa có số BI/);
b = briefParts({ total: null, rev: {}, contestRows: [], day: null }, NOW); assert.equal(b.empty, true);
b = briefParts({ ...base, revAt: "2026-12-10T00:00:00Z", contestAt: "2026-12-10T00:10:00Z" }, NOW);   // 07:10 → 10:42 = 3h32: quá 3 giờ trong giờ bán
assert.equal(b.stale, true, "quá 3 giờ trong giờ bán hàng = số cũ");
b = briefParts({ ...base, revAt: "2026-12-10T00:00:00Z", contestAt: "2026-12-10T00:10:00Z" }, Date.parse("2026-12-10T16:00:00Z"));   // 23:00 → ngoài giờ bán, không cảnh báo
assert.equal(b.stale, false);
b = briefParts({ ...base, held: [{ id: 1 }, { id: 2 }] }, NOW); assert.ok(b.lines.some((l) => l.startsWith("🔎 2 ảnh số nghi sai")));
// đã đạt chỉ tiêu tháng
const done = plan(11000, 10867, 9, 31, 30000); b = briefParts({ ...base, total: done }, NOW);
assert.ok(b.lines.includes("   ✅ Đã đạt chỉ tiêu tháng"));
b = briefParts({ ...base, contestRows: [...contestRows, row("Tai nghe", 120, 100, 120, 150)] }, NOW);
assert.ok(b.lines.includes("🏁 Thi đua toàn siêu thị (tới hết 09/12): 2/7 môn dự kiến ≥ 100% · đã đạt 1"));
// dữ liệu thiếu không làm vỡ bản tin
b = briefParts({ total: plan(100, null, null, null), rev: {}, contestRows: [{ branch: "TỔNG", name: "X", type: "DOANH THU", actual: 1, target: 2 }], day: null }, NOW);
assert.equal(b.empty, false); assert.ok(b.lines.some((l) => l.startsWith("💰 Lũy kế tháng: 100 tr")), b.lines.join("\n"));
console.log("\n✅ bi_brief_test: tất cả đạt");
