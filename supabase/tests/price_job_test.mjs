// D170: lịch nhắc và tin báo cáo tuần của việc lấy giá (tên giả)
import assert from "node:assert/strict";
import { isPrice, priceDue, priceWeekText } from "../functions/_shared/pricejob.ts";
import { parseSheet2 } from "../functions/_shared/rtask2.ts";
const due = Date.parse("2027-01-04T09:00:00+07:00"), at = (hm, d = "04") => Date.parse(`2027-01-${d}T${hm}:00+07:00`);
// chạy thử mỗi 5 phút như lịch thật, đếm các lần nhắc
const run = (from, to, today = true, last = null) => { const o = []; for (let t = from; t <= to; t += 3e5) if (priceDue(t, due, last, today)) { o.push(new Date(t + 7 * 36e5).toISOString().slice(11, 16)); last = t + 4000; } return o; };
assert.deepEqual(run(at("07:30"), at("10:02")), ["08:00", "08:30", "08:45", "09:00", "09:15", "09:30", "09:45", "10:00"]);
assert.deepEqual(run(at("08:35"), at("08:50")), ["08:35", "08:45"]);
assert.deepEqual(run(at("07:30", "05"), at("10:00", "05"), false, at("22:00")), ["07:30", "08:00", "09:00", "10:00"]);
assert.ok(isPrice({ template_id: 1, title: "Lấy giá Apple" }) && !isPrice({ template_id: 1, title: "Báo cáo TikTok" }) && !isPrice({ title: "Lấy giá Apple" }));
const t = priceWeekText([{ name: "An", days: 6, ok: 6, late: [], miss: [] }, { name: "Bình", days: 5, ok: 3, late: [{ d: "2027-01-05", min: 75 }], miss: ["2027-01-06"] }], "2027-01-04", "2027-01-10");
assert.equal(t, "📋 Lấy giá trước 9h, tuần 04/01 đến 10/01\n1 bạn có báo cáo trễ:\n• Bình: trễ 1/5 ngày (05/01 trễ 1 giờ 15 phút); chưa báo cáo 1 ngày (06/01)\nĐúng giờ cả tuần: An");
assert.match(priceWeekText([{ name: "An", days: 6, late: [], miss: [] }], "2027-01-04", "2027-01-10"), /không ai trễ/);
assert.equal(priceWeekText([], "2027-01-04", "2027-01-10"), "");
const H = ["STT", "Tên việc", "Báo cáo gì (NV thấy chữ đỏ)", "Siêu thị", "Ai nhận", "Mã NV (khi chọn Người cụ thể)", "Lặp lại", "Thứ / ngày", "Ca áp dụng", "Giờ hạn", "Không có ca thì hạn", "Mở nộp", "Giờ mở nộp", "Quá hạn", "Trừ sao khi trễ", "Cách xác nhận", "Chi tiết xác nhận", "Giờ diễn ra", "Nhóm việc", "Báo Telegram", "Ngày không giao", "Đang dùng", "Tool hiểu (tool tự ghi)", "Gộp vào"];
const row = (who, t = "Lấy giá Apple trước 9h") => ["25", t, "Gửi giá", "Tất cả", who, "a1, a2", "Hằng ngày", "", "", "09:00", "", "Ngay khi giao", "", "Vẫn nộp, ghi trễ", "0", "Ảnh chụp màn hình", "1 ảnh", "", "Lấy giá", "Không", "", "TRUE", "", "Riêng"];
const [a, b] = parseSheet2([H, row("Người cụ thể (hôm có ca)"), row("Người cụ thể", "Lấy giá Laptop trước 9h")]).rows.map((x) => x.rule);
assert.ok(a.who === "staff" && a.need_shift && a.staff_ids.length === 2 && a.photo_min === 1 && a.screenshot && !a.combo && a.times[0].hm === "09:00" && !b.need_shift);
console.log("✅ price_job");
