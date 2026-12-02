import assert from "node:assert/strict";
import { digestEvent, digestHighlights } from "../../supabase/functions/super351/line-digest.mjs";

const now = Date.parse("2026-12-03T08:00:00Z");
const author = "U" + "a".repeat(32);
const event = { type: "message", timestamp: now, source: { userId: author },
  message: { id: "123", type: "text", text: "  Đã gửi báo cáo ca sáng.  " } };
assert.deepEqual(digestEvent(event, now), { id: "123", author, time: "2026-12-03T08:00:00.000Z", text: "Đã gửi báo cáo ca sáng." });
assert.equal(digestEvent({ ...event, message: { ...event.message, text: "/help" } }, now), null);
assert.equal(digestEvent({ ...event, message: { ...event.message, type: "image" } }, now), null);
assert.equal(digestEvent({ ...event, timestamp: now - 36 * 86400000 }, now), null);
assert.deepEqual(digestEvent({ type: "unsend", timestamp: now, unsend: { messageId: "123" } }, now),
  { id: "123", author: null, time: "2026-12-03T08:00:00.000Z", text: null });
const sample = [
  { day: "2026-12-03", text: "Chưa hoàn thành vì bị lỗi lúc nộp." },
  { day: "2026-12-03", text: "Đã gửi báo cáo ca sáng cho đội." },
  { day: "2026-12-03", text: "Nhớ nộp báo cáo trước 17 giờ, gọi 090 123 4567 nếu cần." },
  { day: "2026-12-02", text: "Đã gửi báo cáo ca sáng cho đội." },
];
const sections = digestHighlights(sample);
assert.deepEqual(sections.map(x => x.title), ["Vướng mắc / cần phản hồi", "Việc đã chốt / kết quả", "Việc cần làm / mốc hạn"]);
assert.equal(sections[1].items.length, 1);
assert.doesNotMatch(sections[2].items[0].text, /090/);
console.log("LINE digest event and summary checks OK");
