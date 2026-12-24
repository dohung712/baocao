// D152: node --experimental-strip-types --no-warnings supabase/tests/phone_test.mjs
import { readFileSync } from "node:fs";
import { doneDay, isDayTable, nowStamp, phoneText, sniff, stamp } from "../functions/_shared/phone-lib.ts";
let n = 0; const bad = [], eq = (t, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${t}: ra ${JSON.stringify(a)}, đúng phải ${JSON.stringify(b)}`); };
const has = (t, s, k) => { n++; if (!s.includes(k)) bad.push(`${t}: "${s}" thiếu "${k}"`); };
// bản web phải cho kết quả giống máy chủ
const src = readFileSync(new URL("../../v2/js/bi.js", import.meta.url), "utf8"), m = src.match(/export (function doneDay[\s\S]*?\n})/)?.[1].replace(/\r/g, ""), web = new Function(`${m}; return doneDay;`)();
for (const [t, a, b, w] of [["giữa ngày", "2026-12-24", "2026-12-24T05:00:00Z", "2026-12-23"], ["sáng hôm sau", "2026-12-23", "2026-12-24T00:16:00Z", "2026-12-23"], ["22:30 đã đóng cửa", "2026-12-24", "2026-12-24T15:30:00Z", "2026-12-24"], ["21:59", "2026-12-24", "2026-12-24T14:59:00Z", "2026-12-23"], ["ngày 1", "2026-12-01", "2026-12-01T05:00:00Z", "2026-12-01"], ["không giờ", "2026-12-24", null, "2026-12-24"], ["trống", null, null, null]]) { eq(t, doneDay(a, b), w); eq(t + " (web)", web(a, b), w); }
eq("giờ VN", nowStamp(new Date("2026-12-24T17:05:00Z")), "2026-12-25 00:05");
const old = [{ name: "A", target: 300 }, { name: "B", target: 60 }];
eq("target ngày", isDayTable([{ name: "a", target: 10 }, { name: "B", target: 2 }], old), true); eq("lũy kế", isDayTable(old, old), false); eq("chưa có ảnh trước", isDayTable(old, []), null);
eq("ghi giờ nhận", stamp({ kind: "store_contest" }, "2026-12-24 12:00").captured_at, "2026-12-24 12:00"); eq("giữ giờ trên ảnh", stamp({ kind: "store_revenue", captured_at: "x" }, "y").captured_at, "x"); eq("thẻ NV không ghi", stamp({ kind: "staff_card" }, "y").captured_at, undefined);
const B = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
eq("png", sniff(B("\x89PNG\r\n")), "image/png"); eq("jpg", sniff(B("\xff\xd8\xff\xe0")), "image/jpeg"); eq("heic", sniff(B("\0\0\0\x18ftypheic")), "image/heic"); eq("không phải ảnh", sniff(B("<html>")), ""); eq("rỗng", sniff(new Uint8Array()), "");
const day = { kind: "store_revenue", data: { view: "day", captured_at: "2026-12-24 12:05", stores: [{ channel: "TGD", dt_qd: 52.4, target_day: 100 }] } };
has("trong ngày", phoneText({}, day), "TGDĐ 52,4/100 tr (52%)"); has("thiếu Topzone", phoneText({}, day), "chưa có Topzone");
has("realtime", phoneText({}, { kind: "store_contest", channel: null, data: { view: "day" } }), "Realtime"); has("giữ lại", phoneText({}, { kind: "store_contest", data: { _check: { hold: true, issues: ["bị cắt"] } } }), "bị cắt");
has("thi đua", phoneText({}, { kind: "store_contest", channel: "AAR", data: { programs: [{ forecast: 120 }, { forecast: 80 }] } }), "Topzone : 1/2 môn"); has("hết lượt", phoneText({ error: "AI hết lượt miễn phí" }), "tự đọc lại"); has("ảnh lạ", phoneText({}, { kind: "other", data: {} }), "Không thấy số BI");
if (bad.length) { console.error(bad.join("\n")); process.exit(1); } console.log(`OK ${n} bài`);
