// D150 Tin Telegram Đánh giá Google: node --experimental-strip-types --no-warnings supabase/tests/greview_tg_test.mjs  (tên trong bài thử là tên giả)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ASK_MAX, askMsg, greviewMsg, grWait, isAsk, matchedIds, nearName, ownName, privateChats, sameName } from "../functions/_shared/greview-tg.ts";
for (const [c, a, want] of [["Mai Hoa", "mai hoa", true], ["Khách tên mai hoa đánh giá 5 sao", "Mài Hòa", true], ["Camquyt", "Cam Quýt", true], ["Mẫu Bưởi", "Bưởi Mẫu", true], ["Cam Quýt", "Cam Quýt Lê", true],
  ["Bưởi", "Bưởi Mẫu", false], ["Ổi Quýt", "Cam Quýt", false], ["Khách", "An", false], ["", "An", false], ["An", "An", true]]) assert.equal(sameName(c, a), want, `${c} / ${a}`);
for (const [c, s, want] of [["lanlan", "Nguyễn Thị Lan", true], ["Lan Nguyễn", "Nguyễn Thị Lan", true], ["Nguyễn Lan Anh", "Nguyễn Thị Lan", false], ["Nguyễn Thị", "Nguyễn Thị Lan", false], ["Hoa", "Nguyễn Thị Lan", false]]) assert.equal(ownName(c, s), want, `${c} / ${s}`);
const at = "2026-12-24T03:00:00Z", base = { on: true, date: "2026-12-24", from: "2026-12-23T14:40:00Z", stat: { goal: 1000, total: 58, need: 10.5 }, map: { d: "2026-12-24", at, total: 58, rating: 4.3, prev: 52, prevd: "2026-12-23" }, hits: 3, wait: 2, recent: ["Minh Tú"],
  claims: [{ staff: "Nguyễn Thị Lan", name: "Khách tên mai hoa", st: "new" }, { staff: "Nguyễn Thị Lan", name: "lanlan", st: "new" }, { staff: "Lê <Bình>", name: "Chưa Có", st: "new" }, { staff: "Lê <Bình>", name: "Minh Tu", st: "new" }, { staff: "Lê <Bình>", name: "Ok", st: "ok" }],
  revs: [{ author: "Khó Tính", stars: 2, body: "Chờ <lâu>", posted: "2026-12-24" }, { author: "Mai Hoa", stars: 5, body: "Tốt ".repeat(200), posted: "2026-12-23" }, { author: "Không Lời", stars: 5, body: "", posted: "2026-12-23" }] };
const url = "https://x.test/", t = greviewMsg(base, "2026-12-24", url);
for (const s of ["T5 24/12", "Tính từ 21:40 23/12", "Trên map: 58 đánh giá</b> · 4,3 sao", "Tăng <b>6</b> so với 23/12", "còn 942, cần 10,5", "Nhân viên báo: 5 khách</b> · khách mở mã 3 lượt", "<b>Lê &lt;Bình&gt;</b>: 3", "Khách tên mai hoa · ✅ có trên map", "lanlan · ⚠️ trùng tên nhân viên", "Chưa Có · ⏳", "Minh Tu · ✅ có trên map", "Ok · ✅ đã duyệt",
  "🔴 <b>Khó Tính</b> · 2 sao", "Chờ &lt;lâu&gt;", "Mai Hoa</b> · 5 sao · 23/12 · Nguyễn Thị Lan báo", "(chỉ chấm sao, không viết)", "Còn 3 đánh giá mới chưa đọc được", "chờ bạn duyệt: <b>2</b>"]) assert.ok(t.includes(s), `thiếu: ${s}\n${t}`);
assert.ok(!/undefined|null|NaN/.test(t) && t.length < 3900);
const old = greviewMsg({ ...base, map: { ...base.map, d: "2026-12-23", total: 52 }, claims: [], revs: [], wait: 0 }, "2026-12-24", url);
assert.ok(old.includes("hôm nay chưa đọc được") && old.includes("52 đánh giá, ngày 23/12") && old.includes("Nhân viên báo: 0 khách") && !/chưa đọc được tên/.test(old));
assert.ok(greviewMsg({ ...base, map: { ...base.map, total: 50 } }, "2026-12-24", url).includes("Giảm <b>2</b> (Google gỡ bớt)")); assert.ok(greviewMsg({ ...base, map: { ...base.map, prev: null, prevd: null } }, "2026-12-24", url).includes("Chưa có số ngày trước"));
assert.ok(greviewMsg({ ...base, map: null, stat: { goal: 1000, total: null } }, "2026-12-24", url).includes("Chưa có số nào")); assert.equal(greviewMsg({ on: false }, "2026-12-24", url), null);
assert.deepEqual(privateChats({ NOTIFY_CHAT_IDS: ["123", "-456", -100789, 55] }), ["123", "55"]); assert.deepEqual(privateChats({}), []);
const stale = { on: true, map: { d: "2026-12-23" } }; assert.equal(grWait(stale, "2026-12-24", "21:45", "21:40"), true); assert.equal(grWait(stale, "2026-12-24", "22:15", "21:40"), false); assert.equal(grWait(base, "2026-12-24", "21:40", "21:40"), false); assert.equal(grWait({ on: false }, "2026-12-24", "21:40", "21:40"), false);
// mọi đường gửi của mục này trong notify đều phải qua cfgOf (không lọt vào nhóm)
const src = readFileSync(new URL("../functions/notify/index.ts", import.meta.url), "utf8"); assert.ok(src.includes("sendAll(m.text, cfgOf(it.id, cfg))") && src.includes("sendAll(msg.text, cfgOf(kind, cfg))"));
// D156 nút duyệt
assert.ok(nearName("Chị Hương", "Tử Đinh Hương") && nearName("anh Bình", "Bình Mẫu") && !nearName("Chị", "Chị Mẫu") && !nearName("Chị Mai", "Mẫu Bưởi"));
for (const [x, w] of [["/duyet", true], ["Duyệt đánh giá", true], ["duyệt", true], ["duyệt khách đánh giá google", true], ["duyệt ca của Lan", false], ["giao Lan duyệt kho", false]]) assert.equal(isAsk(x), w, x);
const R = (author, body = "") => ({ author, stars: 5, body, posted: "2026-12-24" }), C = (id, name, staff = "Lê <Bình>") => ({ id, name, staff, d: "2026-12-24" });
const ask = { wait: [C(1, "Mai Hoa"), C(2, "Quýt Cam"), C(3, "Chị Hương"), C(4, "Không Có"), C(5, "Ổi Mẫu"), C(6, "ổi mẫu", "Trần Dừa"), C(7, "lanlan", "Nguyễn Thị Lan"), C(8, "Bưởi Mẫu")], done: ["buoi mau"], revs: [R("Mai Hoa", "Rất <tốt>"), R("Cam Quýt"), R("Tử Đinh Hương"), R("Ổi Mẫu"), R("Lan Lan"), R("Bưởi Mẫu")] };
const k = askMsg(ask); assert.deepEqual(matchedIds(k.kb), [1, 2], "chỉ gom khách khớp chắc: trùng 2 lần báo, trùng tên nhân viên, đã duyệt rồi thì phải bấm lẻ"); assert.equal(k.kb.inline_keyboard[0][0].text, "✅ Duyệt cả 2 khách khớp tên"); assert.equal(k.kb.inline_keyboard.length, 9);
for (const x of ["chờ duyệt: 8", "Rất &lt;tốt&gt;", "Lê &lt;Bình&gt; báo 24/12", "❓ Gần giống: Tử Đinh Hương", "⏳ Chưa thấy tên", "Trùng tên nhân viên", "2 lần báo"]) assert.ok(k.text.includes(x), `thiếu ${x}\n${k.text}`);
assert.equal(askMsg({ wait: [] }), null); assert.match(askMsg({ wait: [] }, { text: "Vừa duyệt", undo: 9 }).text, /Hết khách chờ/); assert.equal(askMsg({ wait: [] }, { text: "x", undo: 9 }).kb.inline_keyboard[0][0].callback_data, "gru:9"); assert.deepEqual(matchedIds(undefined), []);
const many = askMsg({ wait: Array.from({ length: 40 }, (_, i) => C(i + 1, "Tên Rất Là Dài ".repeat(5) + i)), revs: [] }); assert.ok(many.text.length < 4000 && many.text.includes("Còn 25 khách") && many.kb.inline_keyboard.length === ASK_MAX); assert.ok(many.kb.inline_keyboard.flat().every((b) => b.callback_data.length <= 64));
const bot = readFileSync(new URL("../functions/tgbot/index.ts", import.meta.url), "utf8"); assert.ok(bot.indexOf("Không có quyền") < bot.indexOf("greview_check_tg") && bot.indexOf("người lạ: im lặng") < bot.indexOf("isAsk(text)"), "kiểm quyền trước khi duyệt");
console.log(k.text + "\n\n" + t + "\n\nOK greview_tg_test");
