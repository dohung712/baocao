// D135 5 ảnh sáng qua Telegram: node --experimental-strip-types --no-warnings supabase/tests/pics_test.mjs
//   Telegram, kho dữ liệu và lượt vẽ ảnh đều giả: không gửi gì ra ngoài
import assert from "node:assert/strict";
globalThis.Deno = { env: { get: (k) => (k === "SUPABASE_URL" ? "http://db.test" : "khoa-thu") } };
let streak = [], says = [], sayOk = true, heads = [], logs = [], seq = 0, draws = [], albums = [], fail = new Set(), drawOk = true;
const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init = {}) => {
  url = decodeURIComponent(String(url)); const m = init.method || "GET";
  if (url.endsWith("/functions/v1/notify")) { const b = JSON.parse(init.body); assert.equal(init.headers["x-cron-secret"], "bi-mat"); assert.equal(b.mode, "draw"); draws.push(b.svg); return drawOk ? new Response(new Uint8Array([1, 2, 3, draws.length]), { headers: { "content-type": "image/png" } }) : J({ message: "hết giờ xử lý" }, 546); }
  if (url.startsWith("https://api.telegram.org/")) {
    if (url.endsWith("/botTOKEN/sendMessage")) { const b = JSON.parse(init.body); says.push(b); return J(sayOk ? { ok: true, result: {} } : { ok: false, description: "bad text" }); }
    assert.ok(url.endsWith("/botTOKEN/sendMediaGroup")); const chat = init.body.get("chat_id"); if (fail.has(chat)) return J({ ok: false, description: "chat not found" });
    const media = JSON.parse(init.body.get("media")), up = media.filter((x) => x.media.startsWith("attach://")); for (const x of up) assert.ok(init.body.get(x.media.slice(9)) instanceof Blob, "có tệp kèm theo");
    albums.push({ chat, media, up: up.length }); return J({ ok: true, result: media.map((_, i) => ({ photo: [{ file_id: "nho" + i }, { file_id: "to" + i }] })) });
  }
  const path = url.replace("http://db.test/rest/v1/", "");
  if (path === "rpc/_streak_data") return streak === null ? J({ message: "hỏng" }, 500) : J(streak);
  if (path.startsWith("notify_log")) {
    const q = Object.fromEntries([...path.matchAll(/[?&](\w+)=(?:eq|like)\.([^&]*)/g)].map((x) => [x[1], x[2]]));
    if (m === "POST") { const r = { id: ++seq, ...JSON.parse(init.body) }; if (r.ok && logs.some((l) => l.ok && l.kind === r.kind && l.period === r.period)) return J({ message: 'duplicate key value violates unique constraint "notify_log_once"' }, 409); logs.push(r); return J([r], 201); }
    if (m === "PATCH") { Object.assign(logs.find((l) => l.id === Number(q.id)), JSON.parse(init.body)); return new Response(null, { status: 204 }); }
    if (m === "DELETE") { logs = logs.filter((l) => l.id !== Number(q.id)); return new Response(null, { status: 204 }); }
    return J(logs.filter((l) => l.kind === q.kind && (!q.ok || String(l.ok) === q.ok) && l.period.startsWith(q.period.replace("*", ""))));
  }
  if (path.startsWith("bi_files?select=id,kind")) return J([...heads].sort((a, b) => (a.data_through < b.data_through ? 1 : -1)));
  if (path.startsWith("bi_files?select=id,data")) return J(heads.map((h) => ({ id: h.id, data: h.data })));
  return J(path.startsWith("staff?") ? [{ id: "1", name: "Nguyễn Văn An", dept: "TGDĐ" }, { id: "2", name: "Trần Thị <Bình>", dept: "Topzone" }] : []);
};
const { picsDue, picsRun, picsJob, picsCaption, PICS, EXTRA, MAX_ERR } = await import("../functions/_shared/pics-tg.ts"), { vnParts, addDays } = await import("../functions/_shared/common.ts");
const date = vnParts().date, y = addDays(date, -1), y2 = addDays(date, -2), at = (hm) => ({ date, hm }), to = { token: "TOKEN", chats: ["10", "-20"], secret: "bi-mat" }; let id = 0;
const programs = [["Laptop", 20, 60], ["Loa", 110, 100]].map(([name, actual, target]) => ({ name, unit: "DT", actual, target, forecast: (actual * 130) / target }));
const f = (kind, channel, data, d = y, o = {}) => ({ id: ++id, kind, channel, staff_id: null, data_through: d, view: "month", n: data.programs?.[0]?.name || null, hold: null, data, ...o });
const card = (staff_id, d = y) => f("staff_card", null, { staff: { revenue_qd: 200, revenue_target: 300, contest_total: 1 }, programs: [{ name: "Laptop", pct: 70 }] }, d, { staff_id });
const set = (rev2 = y, c2 = y) => [f("store_revenue", "TGD", { revenue: { dt_qd: 1800, target: 3000 } }), f("store_revenue", "AAR", { revenue: { dt_qd: 5000, target: 7000 } }, rev2), f("store_contest", "TGD", { programs }), f("store_contest", "AAR", { programs }), card("1"), card("2", c2)];
const reset = () => { logs = []; draws = []; albums = []; fail = new Set(); drawOk = true; };
const sameMonth = y2.slice(0, 7) === y.slice(0, 7);   // ngày 2 hằng tháng: thẻ hôm kia thuộc tháng trước, exports.ts bỏ qua

// 1. Đủ số: gửi ngay, 1 album 5 ảnh, nơi thứ 2 dùng lại mã ảnh, cả ngày chỉ 1 lần
heads = set(); assert.equal(await picsDue({}, at("07:15")), date, "đủ số thì gửi ngay");
let r = await picsRun({}, to, date); assert.deepEqual([r.sent, r.missing, r.errs], [2, 0, []]);
assert.equal(draws.length, 5, "mỗi ảnh vẽ 1 lượt riêng"); assert.ok(draws.every((s) => s.startsWith("<svg") && s.includes('font-family="Be Vietnam Pro"') && !s.includes("Segoe")), "dùng phông có trên máy chủ");
assert.deepEqual(albums.map((a) => [a.chat, a.media.length, a.up]), [["10", 5, 5], ["-20", 5, 0]]); assert.deepEqual(albums[1].media.map((x) => x.media), ["to0", "to1", "to2", "to3", "to4"]);
assert.equal(albums[0].media.filter((x) => x.caption).length, 1, "1 lời nhắn cho cả album"); assert.ok(!/Chưa có số|chưa có số/.test(albums[0].media[0].caption));
assert.equal(logs[0].detail, "đủ số · gửi 2 nơi"); assert.equal(await picsDue({}, at("07:20")), null, "đã gửi thì thôi"); assert.equal(await picsDue({}, at("21:00")), null);
r = await picsRun({}, to, date); assert.ok(r.skipped && albums.length === 2, "2 lượt chạy chồng nhau không gửi trùng");
r = await picsRun({}, to, null); assert.equal(r.sent, 2, "bấm Gửi ngay vẫn gửi được"); assert.equal(logs.length, 1);

// 2. Thiếu số siêu thị: chờ tới 09:30, ghi tên phần thiếu, đủ số thì gửi thêm đúng 1 lần
reset(); heads = set(y2); assert.equal(await picsDue({}, at("09:25")), null, "chưa đủ thì chờ"); assert.equal(await picsDue({}, at("09:30")), date);
r = await picsRun({}, to, date); assert.equal(r.missing, 1); assert.match(albums[0].media[0].caption, /Chưa có số .*Doanh thu Topzone/); assert.match(logs[0].detail, /^thiếu 1 số/); assert.equal(await picsDue({}, at("10:00")), null, "vẫn thiếu thì không gửi lại");
heads = set(); assert.equal(await picsDue({}, at("10:05")), date + EXTRA); await picsRun({}, to, date + EXTRA); assert.match(albums.at(-1).media[0].caption, /gửi lại, đã đủ số/); assert.equal(await picsDue({}, at("10:10")), null, "tối đa 2 lần");

// 3. Chỉ thiếu thẻ nhân viên: 09:30 gửi, ghi tên, không gửi lại
if (sameMonth) {
  reset(); heads = set(y, y2); assert.equal(await picsDue({}, at("08:00")), null); assert.equal(await picsDue({}, at("09:30")), date); await picsRun({}, to, date);
  assert.match(albums[0].media[0].caption, /Thẻ nhân viên chưa có số .*Thị &lt;Bình&gt;/, "tên được mã hoá an toàn"); heads = set(); assert.equal(await picsDue({}, at("10:00")), null);
}
// 4. 1 nơi lỗi: nơi kia vẫn nhận, không gửi lại. Cả 2 lỗi: bỏ giữ chỗ, thử lại, lần 3 nhắn 1 tin rồi thôi
reset(); heads = set(); fail = new Set(["10"]); r = await picsRun({}, to, date); assert.deepEqual([r.sent, r.errs.length, albums[0].up], [1, 1, 5]); assert.match(logs[0].detail, /gửi 1 nơi · lỗi: Telegram: chat not found/); assert.equal(await picsDue({}, at("08:00")), null);
reset(); fail = new Set(["10", "-20"]); const told = []; const tell = async (t) => told.push(t);
for (let i = 1; i <= MAX_ERR; i++) { assert.equal(await picsDue({}, at("08:00")), date, "lần " + i + " còn thử"); const e = await picsJob({}, to, date, tell); assert.match(e.err, /chat not found/); }
assert.equal(told.length, 1); assert.equal(await picsDue({}, at("08:20")), null, "hỏng 3 lần thì thôi"); assert.ok(logs.every((l) => l.kind === PICS + "-error" && !l.ok));
reset(); drawOk = false; const e = await picsJob({}, to, date, tell); assert.match(e.err, /Vẽ ảnh lỗi 546/); assert.equal(albums.length, 0); assert.equal(logs.length, 1);
// 5. Vẽ thử không gửi, không ghi · chưa có số nào · quá giờ
reset(); r = await picsRun({}, to, null, true); assert.deepEqual([r.drawn.length, albums.length, logs.length], [5, 0, 0]);
assert.equal(await picsDue({}, at("22:00")), null); heads = []; assert.equal(await picsDue({}, at("09:30")), null, "chưa có số nào"); assert.ok(picsCaption(date, Array(200).fill("Doanh thu Topzone"), []).length <= 1000);
// 6. D149: rớt mạng lúc gọi Telegram, câu báo lỗi có nguyên địa chỉ kèm mã bot → phải che trước khi ghi nhật ký
const { hideKey, tgFetch } = await import("../functions/_shared/common.ts"), KEY = "bot123456789:" + "Ab_-".repeat(9), net = globalThis.fetch;
globalThis.fetch = async (url, init) => { if (String(url).includes("api.telegram.org")) throw new TypeError(`error sending request for url (${url})`); return net(url, init); };
await assert.rejects(tgFetch(`https://api.telegram.org/${KEY}/sendPhoto`), (x) => x.message.includes("api.telegram.org/bot***/sendPhoto") && !x.message.includes("Ab_"));
reset(); heads = set(); const e6 = await picsJob({}, { ...to, token: KEY.slice(3) }, date, tell); assert.match(e6.err, /bot\*\*\*/); assert.ok(logs.length === 1 && !JSON.stringify(logs).includes("Ab_")); assert.equal(hideKey(null), ""); assert.equal(hideKey("robot 12 việc"), "robot 12 việc"); globalThis.fetch = net;
// 7. D151: sau album là tin danh sách môn chưa ra số; lượt bổ sung không gửi lại; phần này hỏng thì album vẫn tính là đã gửi
globalThis.fetch = net; const sc = (d, p) => ({ s: "1", d, r: 1, t: 620, n: 1, p: [["Loa", p]], z: [] });
streak = { today: date, from: addDays(date, -31), alias: {}, items: [], staff: [{ id: "1", name: "Nguyễn Văn An", dept: "TGDĐ" }], off: [], commits: [], cards: [6, 5, 4, 3, 2, 1].map((i) => sc(addDays(date, -i), i === 6 ? 1 : 1)) };
reset(); heads = set(); says = []; r = await picsRun({}, to, date); assert.deepEqual([r.sent, says.length, says.map((s) => s.chat_id)], [2, 2, ["10", "-20"]]); assert.match(says[0].text, /Môn chưa ra số từ 3 ngày[\s\S]*Văn An<\/b>: Loa \d+\+? ngày/); assert.equal(says[0].parse_mode, "HTML");
says = []; await picsRun({}, to, date + EXTRA); assert.equal(says.length, 0, "lượt bổ sung không gửi lại danh sách");
reset(); sayOk = false; r = await picsRun({}, to, date); assert.deepEqual([r.sent, r.errs.length], [2, 2]); assert.equal(await picsDue({}, at("08:00")), null, "không gửi lại album chỉ vì tin chữ hỏng");
reset(); sayOk = true; streak = null; says = []; r = await picsRun({}, to, date); assert.deepEqual([r.sent, says.length, r.errs.length], [2, 0, 0], "không lấy được số chuỗi thì chỉ gửi ảnh");
console.log("pics_test: đạt");
