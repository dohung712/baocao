// D167: chạy bằng node --experimental-strip-types. Dữ liệu giả
import assert from "node:assert/strict";
import { copied, counts, diff, files, locate, moveText, notes, pass, regionText, workText } from "../functions/_shared/mediaday.ts";
import { flags, folderId, rsCheck, sheetId, span, speed, state } from "../../v2/js/lib-media.js";
const cfg = { mxh_hm: "16:00", live_hm: "18:00", rs_hm: "18:00", rs_run_hm: "17:00", rs_people: 4 };
const day = (kind, channel, n, min, staff = "a") => ({ kind, channel, n, min, staff, name: "Nguyễn Văn Bé", shots: Array.from({ length: n }, (_, i) => ({ p: `v2:tt/d/${kind}-${channel}/1_abcd${i}${i}${i}${i}.jpg` })) });
const run = (staff, done, channel = "tgdd") => ({ staff, name: "Trần " + staff, channel, done, photos: done ? [`v2:tt/d/rs/1_x${staff}aaaa.jpg`, `v2:tt/d/rs/2_x${staff}bbbb.jpg`] : [`v2:tt/d/rs/1_x${staff}aaaa.jpg`] });
const F = (o = {}) => ({ d: "2026-12-30", cfg, region: null, days: [day("mxh", "tz", 3, 3), day("mxh", "tgdd", 3, 3), day("live", "tz", 2, 2), day("live", "tgdd", 2, 2)], rs: ["1", "2", "3", "4"].map((x) => run(x, true)), ...o });
const keys = (f, hm) => notes(f, hm).map((x) => x.key);
// đủ thì im lặng cả ngày
for (const hm of ["15:00", "15:45", "16:00", "17:00", "17:15", "18:00"]) assert.deepEqual(keys(F(), hm), [], hm);
const thieu = F({ days: [day("mxh", "tz", 1, 3), day("mxh", "tgdd", 3, 3), day("live", "tz", 0, 2), day("live", "tgdd", 2, 2)], rs: [run("1", true), run("1", true), run("2", false)] });
assert.deepEqual(keys(thieu, "14:55"), []); assert.deepEqual(keys(thieu, "15:00"), ["mxh60"]); assert.deepEqual(keys(thieu, "15:45"), ["mxh15"]);
assert.deepEqual(keys(thieu, "15:55"), ["mxh15"]); assert.deepEqual(keys(thieu, "16:00"), ["mxhqua", "mxh"]); assert.deepEqual(keys(thieu, "16:25"), ["mxhqua", "mxh"]); assert.deepEqual(keys(thieu, "16:30"), []);
assert.deepEqual(keys(thieu, "17:00"), ["rsrun"]); assert.deepEqual(keys(thieu, "17:15"), ["live45", "rsrun"]); assert.deepEqual(keys(thieu, "18:00"), ["livequa", "end"]);
const t16 = notes(thieu, "16:00")[1]; assert.equal(t16.to, "ql"); assert.match(t16.text, /Topzone: 1\/3 \(Văn Bé\)/); assert.match(t16.text, /Roadshow: 2\/4/); assert.doesNotMatch(t16.text, /TGDĐ/);
assert.match(notes(thieu, "18:00")[1].text, /1\/4 bạn đã báo cáo\n• Chạy rồi chưa báo cáo: Trần 2\n• Livestream Topzone: 0\/2/);
assert.equal(notes(thieu, "15:00")[0].push[0].title, "Bài MXH Topzone: còn thiếu 2 ảnh");
assert.match(notes(thieu, "16:00")[0].push[0].body, /Đã quá hạn 16:00/);
// người phụ trách nghỉ: nhắc quản lý từ 9h, không nhắc người nghỉ
const nghi = F({ days: [{ ...day("mxh", "tz", 0, 3), off: true }, day("mxh", "tgdd", 3, 3), day("live", "tz", 2, 2), day("live", "tgdd", 2, 2)] });
assert.deepEqual(keys(nghi, "09:00"), ["off"]); assert.match(notes(nghi, "09:00")[0].text, /MXH Topzone: Văn Bé nghỉ hôm nay/); assert.deepEqual(keys(nghi, "15:00"), []); assert.deepEqual(keys(F(), "09:00"), []);
const owe = F({ rs: [run("1", true)], owe: [{ staff: "z", name: "Lê Văn Tí" }] }), e18 = notes(owe, "18:00"); assert.deepEqual(e18.map((x) => x.key), ["rsdoi", "end"]); assert.equal(e18[0].push[0].staff, "z"); assert.match(e18[1].text, /phải chọn lịch chạy bù: Văn Tí/);
assert.equal(workText([{ name: "Lê Văn Tí", dept: "TGDĐ", kind: "clean", title: "Trực vệ sinh", old: "2027-01-05T15:00:00Z", days: ["2027-01-08", "2027-01-10"], star: 200, late: false, reason: "bận việc nhà" }, { name: "Trần Na", dept: "Topzone", kind: "tiktok", title: "Báo cáo TikTok", old: "2027-01-05T15:00:00Z", new: "2027-01-06T14:30:00Z", days: [], star: 50, late: true, reason: "đông khách" }]),
  "🔁 Dời lịch công việc\n• Lê Văn Tí (TGDĐ): trực vệ sinh ngày 05/01, trực bù 08/01 và 10/01, trừ 200 sao. Lý do: bận việc nhà\n• Trần Na (Topzone): Báo cáo TikTok hạn 22:00 05/01, dời tới 21:30 06/01, xin sau hạn, trừ 50 sao. Lý do: đông khách");
assert.equal(moveText([{ name: "Lê Văn Tí", dept: "TGDĐ", for: "2026-12-30", d: "2026-12-31", time: "15:30", n: 1 }, { name: "Trần Na", dept: "Topzone", for: "2026-12-29", d: "2026-12-31", time: "06:30", n: 2 }]), "🔁 Dời lịch roadshow\n• Lê Văn Tí (TGDĐ): ngày 30/12 chưa chạy, hẹn chạy bù 15:30 ngày 31/12\n• Trần Na (Topzone): ngày 29/12 chưa chạy, hẹn chạy bù 06:30 ngày 31/12, dời lần 2");
// Vùng: gộp TGDĐ và Topzone, chưa có số thì để trống
assert.deepEqual(counts(F({ rs: [run("1", true), run("2", true, "tz"), run("3", false)] })), { rs: 2, mxh: 6, live: 4 });
assert.deepEqual(counts(F({ days: [], rs: [] })), { rs: null, mxh: null, live: null });
const fl = files(F({ rs: [run("1", true), run("2", true, "tz")] }), "999"); assert.equal(fl.length, 4 + 6 + 4); assert.equal(fl[0].name, "2026-12-30 999 TGDĐ Roadshow 1 trước khi chạy aaaa.jpg"); assert.equal(fl[2].name, "2026-12-30 999 Topzone Roadshow 1 trước khi chạy aaaa.jpg"); assert.equal(new Set(fl.map((x) => x.key)).size, fl.length); assert.equal(new Set(fl.map((x) => x.name)).size, fl.length);
const HEAD = ["", "Ngày", "Kênh", "Mã siêu thị", "Tên siêu thị", "Standee", "Phướn", "Roadshow độc lập\n(lần/ngày)", "MXH\n(bài/ngày)", "Livestream\n(lần/ngày)", "Folder", "Ghi chú", "Tình trạng báo cáo", "Chỉ tiêu Roadshow", "Chỉ tiêu MXH", "Chỉ tiêu Live", "Roadshow đạt", "MXH đạt", "MXH có phí (đồng)"];
const sheet = [[], ["", "Báo cáo ngày"], ["", "", "", "", "Lọc cột Ngày để nhập đúng ngày và siêu thị."], HEAD, ["", "30/12/2026", "TGDĐ", "99", "A", "", "", "7", "7", "7"], ["", "30/12/2026", "TGDĐ", "999", "B", "Hoàn Tất", "Hoàn Tất", "", "", ""], ["", "31/12/2026", "TGDĐ", "999", "B", "", "", "1", "", ""]];
const hit = locate(sheet, "2026-12-30", "999"); assert.equal(hit.row, 6); assert.deepEqual(hit.head.at, { rs: 7, mxh: 8, live: 9 }); assert.deepEqual(hit.cells, { rs: "", mxh: "", live: "" });
assert.equal(locate(sheet, "2026-12-29", "999").row, 0); assert.equal(locate([["x"]], "2026-12-30", "999"), null); assert.equal(locate([...sheet, sheet[5]], "2026-12-30", "999").row, 0);
assert.equal(locate([HEAD, sheet[5]], "2026-12-30", "999", 480 - 1).row, 481);   // đọc tiếp từ dòng 481
assert.deepEqual(diff({ rs: "", mxh: "3", live: "5" }, { rs: 3, mxh: 3, live: 2 }, {}), { write: { rs: 3 }, clash: [{ k: "live", has: "5", want: 2 }], ok: { mxh: 3 } });
assert.deepEqual(diff({ rs: "3", mxh: "", live: "" }, { rs: 4, mxh: null, live: null }, { rs: 3 }), { write: { rs: 4 }, clash: [], ok: {} });
assert.deepEqual(diff({ rs: "0", mxh: "", live: "" }, { rs: 4, mxh: null, live: null }, {}).clash.length, 1);
assert.deepEqual(["17:59", "18:00", "18:19", "18:20", "21:59", "22:00", "22:15", "22:20"].map(pass), [0, 1, 1, 0, 0, 2, 2, 0]);
assert.deepEqual([copied("abc"), copied("tam:abc"), copied(undefined)], [true, false, false]);
let r = regionText(F(), "999", counts(F()), { clash: [], filesDone: 13, filesAll: 13, err: "" }); assert.ok(r.good); assert.match(r.text, /Roadshow 4 · MXH 6 \(TGDĐ 3, Topzone 3\) · Livestream 4 \(TGDĐ 2, Topzone 2\)\nẢnh đã chép: 13\/13/);
r = regionText(F(), "999", { rs: 2, mxh: null, live: 2 }, { clash: [{ k: "live", has: "5", want: 2 }], filesDone: 0, filesAll: 4, err: "" }); assert.ok(!r.good); assert.match(r.text, /Chưa có số: MXH/); assert.match(r.text, /Livestream: bảng đang ghi 5, tool đếm 2/); assert.doesNotMatch(r.text, /Livestream 2/);
// màn hình
const T = Date.parse("2026-12-30T16:00:00+07:00"), x = { kind: "mxh", n: 1, min: 3, due: new Date(T).toISOString() };
assert.deepEqual([state(x, T - 1).k, state(x, T).k, state({ ...x, n: 3 }, T).k, state({ ...x, kind: "live" }, T).k], ["open", "late", "ok", "late"]);
const ru = { rs_km: 5, rs_min: 30, rs_max: 20, rs_run_hm: "17:00", rs_hm: "18:00" };
assert.equal(rsCheck({ km: 8, min: 35, real: 40 }, ru), ""); assert.match(rsCheck({ km: 4, min: 35, real: 40 }, ru), /5 km/); assert.match(rsCheck({ km: 10, min: 30, real: 40 }, ru), /20 km\/h/); assert.match(rsCheck({ km: 6, min: 45, real: 40 }, ru), /40 phút trước/);
assert.equal(speed(8, 30), 16); assert.equal(span(65 * 6e4), "1 giờ 5 phút");
assert.equal(flags({ start_at: "2026-12-30T10:05:00Z", shots: [{ k: "before", lat: 16, acc: 500, old: true }, { k: "route" }] }, ru).length, 4);
const ID = "a".repeat(30); assert.equal(sheetId(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`), ID); assert.equal(folderId(`https://drive.google.com/drive/folders/${ID}?usp=sharing`), ID); assert.equal(folderId("abc"), "");
console.log("media_test: đạt");
