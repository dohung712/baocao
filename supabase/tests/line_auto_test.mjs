// D175 tin tự động LINE: node --experimental-strip-types --no-warnings supabase/tests/line_auto_test.mjs (tên giả, LINE và kho dữ liệu đều giả)
import assert from "node:assert/strict";
globalThis.Deno = { env: { get: (k) => (k === "SUPABASE_URL" ? "http://db.test" : "khoa-thu") } };
let cfg = { enabled: true, token: "T", group: "G" }, quota = { type: "limited", value: 500 }, used = 100, api = [], box = [], rows = [], fail = 0, puts = [];
const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init = {}) => {
  url = decodeURIComponent(String(url));
  if (url.startsWith("https://api.line.me/v2/bot/")) {
    const p = url.slice(27); assert.equal(init.headers.Authorization, "Bearer T");
    if (p === "message/quota") return J(quota); if (p === "message/quota/consumption") return J({ totalUsage: used }); if (p === "group/G/members/count") return J({ count: 15 });
    api.push({ p, b: JSON.parse(init.body), key: init.headers["X-Line-Retry-Key"] }); return fail ? J({}, fail) : J({});
  }
  if (url.includes("/storage/v1/object/sign/")) return J({ signedURL: "/ky?token=1" });
  if (url.includes("/storage/v1/object/")) { puts.push(url.split("/thidua-v2/")[1]); return J({}); }
  const path = url.replace("http://db.test/rest/v1/", "");
  if (path.startsWith("private_settings")) return J([{ value: JSON.stringify(cfg) }]);
  if (path === "rpc/line_out_claim") { const m = box.shift(); return J(m || null); }
  if (path === "rpc/line_out_done") { rows.push(JSON.parse(init.body)); return J(null); }
  if (path.startsWith("line_outbox") && init.method === "POST") { rows.push(JSON.parse(init.body)); return new Response(null, { status: 201 }); }
  if (path.startsWith("line_outbox")) return J(box.length ? [{ id: 1 }] : []);
  throw new Error("chưa giả: " + path);
};
const { lineQueue, lineFlush, lineReplyNext, canReply, lineText, lineOn, plain } = await import("../functions/_shared/line.ts");
const { dayText, weekText, lineDue, rsWeekText } = await import("../functions/_shared/linejob.ts"), { tgOn } = await import("../functions/_shared/tg-on.ts"), { picsLine } = await import("../functions/_shared/pics-tg.ts");
const reset = () => { api = []; box = []; rows = []; fail = 0; puts = []; };

// 1. Xếp tin: chờ 60 phút, không quá giờ trễ nhất, tối đa 5 mục; LINE tắt thì trả lý do
const min = (iso) => Math.round((Date.parse(iso) - Date.now()) / 60000);
assert.equal(await lineQueue("week", "p", [lineText("a")]), ""); assert.deepEqual([min(rows[0].push_at), min(rows[0].expire_at)], [60, 1440]);
await lineQueue("day", "p", Array(7).fill(lineText("a")), { until: new Date(Date.now() + 18e5).toISOString() }); assert.deepEqual([min(rows[1].push_at), rows[1].messages.length], [30, 5]);
cfg.enabled = false; assert.equal(await lineQueue("day", "p", [lineText("a")]), "LINE chưa bật"); cfg.enabled = true;

// 2. Có người nhắn: gửi kèm bằng mã đáp, không đụng hạn mức; hỏng thì trả về hàng chờ
reset(); const m = { id: 26, kind: "day", messages: [lineText("a")] }; box = [m];
assert.ok(await lineReplyNext(cfg, "MA")); assert.deepEqual([api[0].p, api[0].b.replyToken, api[0].b.to], ["message/reply", "MA", undefined]); assert.deepEqual([rows[0].p_ok, rows[0].p_via], [true, "reply"]);
assert.equal(await lineReplyNext(cfg, "MA"), false, "hết tin thì thôi"); box = [m]; fail = 400; assert.equal(await lineReplyNext(cfg, "MA"), false); assert.deepEqual([rows[1].p_ok, rows[1].p_err], [false, "LINE 400"]);
const e = { type: "message", source: { groupId: "G" }, replyToken: "x", timestamp: 1e6 };
assert.ok(canReply(e, "G", 1e6 + 9000)); for (const bad of [{ ...e, type: "join" }, { ...e, source: { groupId: "K" } }, { ...e, replyToken: "" }, { ...e, deliveryContext: { isRedelivery: true } }, { ...e, timestamp: 1e6 - 9e4 }]) assert.ok(!canReply(bad, "G", 1e6));

// 3. Hết giờ chờ: gửi bằng hạn mức kèm mã chống trùng; không đủ cho cả nhóm thì không gửi
reset(); box = [m]; assert.equal(await lineFlush(), 1); assert.deepEqual([api[0].p, api[0].b.to, api[0].key, rows[0].p_via], ["message/push", "G", "00000000-0000-4000-8000-00000000001a", "push"]);
reset(); box = [m]; used = 490; assert.equal(await lineFlush(), 0); assert.equal(api.length + rows.length, 0, "còn 10 tin mà nhóm 15 người"); quota = { type: "none" }; assert.equal(await lineFlush(), 1, "gói không giới hạn");

// 4. 5 ảnh sáng: đủ số trước 08:30 mới xếp, bỏ ảnh thứ 6
reset(); const png = Array(6).fill(new Uint8Array([1])), at = (hm) => ({ date: "2027-01-04", hm });
assert.equal(await picsLine({}, png, at("08:30")), ""); assert.equal(puts.length, 0); assert.equal(await picsLine({ LINE_ITEMS: { pics: false } }, png, at("07:00")), "");
assert.equal(await picsLine({}, png, at("07:00")), "đã xếp LINE"); assert.deepEqual([puts.length, puts[4], rows[0].messages.length, rows[0].messages[0].type], [5, "lineshot/04-5.png", 5, "image"]);

// 5. Chữ tin ngày: người còn thiếu nhiều đứng trước, việc cả ca 1 dòng, bỏ tin chỉ đọc và người đã nghỉ
const names = new Map([["a", "Nguyễn Văn An"], ["b", "Trần Thị Bình"]]), now = "2027-01-04T15:30:00Z", j = (o) => ({ staff_id: "a", title: "Việc", status: "todo", due_at: "2027-01-04T10:00:00Z", ...o });
let t = dayText("2027-01-04", [j({ status: "done" }), j({ status: "done", late_min: 5 }), j({ staff_id: "b", title: "TikTok" }), j({ staff_id: "b", title: "Đơn giao", status: "missed" }), j({ staff_ids: ["a", "b"], title: "Kho" }), j({ info: true, title: "Tin đọc" }), j({ staff_id: "nghi", title: "Cũ" }), j({ due_at: "2027-01-04T16:00:00Z", title: "Chưa tới hạn" })], names, now);
assert.equal(t, "📋 TỔNG KẾT T2 04/01\nĐã nộp 2/7 việc, trễ 1.\nCòn thiếu:\n• Thị Bình: TikTok; Đơn giao\n• Cả ca (Văn An, Thị Bình): Kho");
assert.match(dayText("2027-01-04", [j({ status: "done" })], names, now), /Đã nộp 1\/1 việc\.\nKhông ai còn thiếu việc\./);

// 6. Tin tuần: 1 tin 3 phần, không có gì thì để trống
const wk = { from: "2026-12-28", to: "2027-01-03", stars: [{ name: "Nguyễn Văn An", star: 1200 }, { name: "Trần Thị Bình", star: -50 }], ok: 6, all: 10, items: [{ name: "Loa", pct: 20 }], jobs: [j({ status: "done" }), j({ status: "done" }), j({ staff_id: "b" }), j({ staff_id: "b", status: "done", late_min: 9 })], names, price: "📋 Lấy giá: ổn" };
t = weekText(wk); assert.equal(t, "📅 TỔNG KẾT TUẦN 28/12 đến 03/01\n\n🏆 Thi đua: về số 60% lượt môn\nNhiều sao nhất: 1. Văn An +1.200 · 2. Thị Bình -50\nMôn yếu nhất: Loa 20%\n\n📋 Công việc: 4 việc, đúng hạn 50%, trễ 1, chưa nộp 1\nĐúng hạn cả tuần: Văn An\nTrễ hoặc thiếu nhiều nhất: Thị Bình 2/2\n\n📋 Lấy giá: ổn");
assert.equal(weekText({ ...wk, all: 0, jobs: [], price: "" }), "");

// 7. Lịch và công tắc
assert.ok(lineDue("week", { hm: "08:00", dow: 1 }) && !lineDue("week", { hm: "07:55", dow: 1 }) && !lineDue("week", { hm: "08:00", dow: 2 }) && lineDue("busydl", { hm: "20:05", dow: 3 }) && !lineDue("busydl", { hm: "20:05", dow: 4 }));
// D185: thứ 7, chỉ gửi khi máy chủ đã mở tuần sau
const rw = { from: "2027-01-11", to: "2027-01-17", due_hm: "22:00", per_day: 3, min: 2, max: 3, hours: 8 }, rt = rsWeekText(rw, "2027-01-09", "https://x.vn/v2/");
assert.ok(rt.includes("TUẦN 11/01 ĐẾN 17/01") && rt.includes("trước 22:00 tối nay (09/01)") && rt.endsWith("https://x.vn/v2/?openExternalBrowser=1#media"));
assert.equal(rsWeekText({ ...rw, from: "2027-01-04" }, "2027-01-09", ""), ""); assert.equal(rsWeekText(null, "2027-01-09", ""), "");
assert.ok(lineDue("rsweek", { hm: "08:00", dow: 6 }) && !lineDue("rsweek", { hm: "07:55", dow: 6 }) && !lineDue("rsweek", { hm: "08:00", dow: 0 }));
assert.ok(lineOn({}, "day") && !lineOn({ LINE_ITEMS: { day: false } }, "day")); assert.ok(!tgOn({}, "race") && tgOn({}, "mplan") && tgOn({ NOTIFY_ITEMS: [{ id: "race", on: true }] }, "race") && !tgOn({ NOTIFY_ITEMS: [{ id: "mplan", on: false }] }, "mplan"));
assert.equal(plain("<b>A &amp; B</b> &lt;c&gt;"), "A & B <c>");
console.log("✅ line_auto");
