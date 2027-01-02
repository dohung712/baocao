// D178: "Kiểm ảnh" ở trang tính → luật chặn ảnh sai; cách hiểu câu trả lời của AI (chỉ chặn khi rõ ràng sai)
import assert from "node:assert/strict";
import { parseSheet2 } from "../functions/_shared/rtask2.ts";
import { shotPrompt, shotVerdict } from "../functions/_shared/shotrule.ts";
const H = ["Tên việc", "Báo cáo gì", "Siêu thị", "Ai nhận", "Lặp lại", "Giờ hạn", "Không có ca thì hạn", "Cách xác nhận", "Chi tiết xác nhận", "Nhóm việc", "Đang dùng", "Tool hiểu", "Gộp vào"];
const row = (t, det, how = "Ảnh chụp màn hình") => [t, "Báo cáo LINE", "Tất cả", "Cả ca: ai cũng làm", "Hằng ngày", "Hết ca -30p", "", how, det, "Truyền thông", "TRUE", "", "Riêng"];
const P = parseSheet2([H, row("A", "1 ảnh; Kiểm ảnh: màn hình nhóm LINE có 3 ảnh: a, b"), row("B", "1 ảnh"), row("C", "1 ảnh; Kiểm ảnh: x", "Ảnh")]), [a, b, c] = P.rows.map((x) => x.rule);
assert.equal(P.rows.length, 3);
assert.equal(a.verify, "màn hình nhóm LINE có 3 ảnh: a, b"); assert.equal(a.photo_min, 1); assert.equal(a.photo_max, 1);   // 1 bạn 1 ảnh
assert.ok(a.who === "all" && a.need_shift && a.kind === "each" && a.times.length === 1 && a.shift_end.minus === 30 && !a.combo);   // có ca mới giao, mỗi ngày 1 lần, thẻ riêng
assert.match(a.text, /sai ảnh thì không nộp được/);
assert.ok(!b.verify && b.photo_max === 6 && !c.verify);
const v = (o) => shotVerdict(JSON.stringify(o));
assert.deepEqual([v({ screenshot: "yes", match: "yes" }).ok, v({ screenshot: "unsure", match: "unsure" }).ok, v({ screenshot: "yes", match: "no" }).ok, v({ screenshot: "no", match: "yes" }).ok], [true, true, false, false]);
assert.match(v({ screenshot: "yes", match: "no", reason: "Chưa thấy tin của bạn" }).why, /chưa đúng báo cáo\. Chưa thấy tin của bạn/);
for (const bad of ["", "abc", "null", "[]"]) assert.ok(shotVerdict(bad).ok);   // AI hỏng không chặn nhân viên
assert.ok(shotPrompt("Live", "nhóm Triển Khai", ["x"]).includes("Ảnh đúng là: nhóm Triển Khai"));
console.log("✅ shot_gate");
