// D137 Đánh giá Google: ảnh sáng thứ 6 + đọc danh sách khách dán từ Excel. node --experimental-strip-types --no-warnings supabase/tests/greview_test.mjs
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
globalThis.Deno = { env: { get: (k) => (k === "SUPABASE_URL" ? "http://db.test" : "khoa-thu") } };
const g = { stat: { goal: 1000, to: "2027-03-23", left: 91, total: 64, rating: 4.4, low: 1, at: "2026-12-24", today: true, gain: 12, prev: "2026-12-23", pace: 12, need: 10.3, fc: 1156 },
  yest: [{ id: "1", name: "Nguyễn Văn An", hits: 8, ok: 3 }, { id: "2", name: "Trần Thị <Bình>", hits: 6, ok: 0 }, { id: "3", name: "Lê Cường", hits: 0, ok: 0 }, { id: "4", name: "Võ Lan", hits: 0, ok: 0, off: true }], week: [{ id: "1", ok: 27 }] };
let gr = g, heads = [];
globalThis.fetch = async (url) => {
  const p = String(url).replace("http://db.test/rest/v1/", "");
  if (p === "rpc/greview_export") return gr ? new Response(JSON.stringify(gr)) : new Response('{"message":"hỏng"}', { status: 500 });
  return new Response(JSON.stringify(p.startsWith("bi_files?select=id,kind") ? heads : p.startsWith("bi_files?select=id,data") ? heads.map((h) => ({ id: h.id, data: h.data })) : []));
};
const { exportImages } = await import("../functions/_shared/exports.ts"), { vnParts, addDays } = await import("../functions/_shared/common.ts"), { picsCaption } = await import("../functions/_shared/pics-tg.ts");
heads = [{ id: 1, kind: "store_revenue", channel: "TGD", staff_id: null, data_through: addDays(vnParts().date, -1), view: "month", n: null, hold: null, data: { revenue: { dt_qd: 1800, target: 3000 } } }];
let r = await exportImages({ GREVIEW: { on: true } }, true, true); const f = r.files[5];
assert.equal(r.files.length, 6); assert.equal(f.name, vnParts().date + " 6 Đánh giá Google"); assert.match(f.name, /^\d{4}-\d{2}-\d{2} \d [\p{L}\d_ ]{3,60}$/u, "tên hợp với xuat_anh.py");
assert.ok(!/NaN|undefined|null|<Bình>/.test(f.svg)); for (const t of ["64", "10,3", "1156", "Khách mở mã", "Đã duyệt", ">27<", "Nghỉ", "1 đánh giá 1–3 sao mới"]) assert.ok(f.svg.includes(t), "ảnh có " + t);
if (process.env.OUT) writeFileSync(process.env.OUT, f.svg);
gr = { stat: { goal: 1000, to: "2027-03-23", total: null }, yest: [], week: [] }; r = await exportImages({ GREVIEW: { on: true } }, true, true); assert.match(r.files[5].svg, /chưa nhập số/);
gr = { ...g, stat: { ...g.stat, gain: null, prev: null, pace: null, fc: null, low: 0 } }; r = await exportImages({ GREVIEW: { on: true } }, true, true); assert.ok(!/NaN|undefined|null/.test(r.files[5].svg), "ngày đầu chưa có nhịp");
gr = null; r = await exportImages({ GREVIEW: { on: true } }, true, true); assert.equal(r.files.length, 5, "lỗi phần này vẫn đủ 5 ảnh BI"); r = await exportImages({ GREVIEW: { on: false } }, true, true); assert.equal(r.files.length, 5);
assert.match(picsCaption("2026-12-24", [], [], false, 6), /<b>6 ảnh sáng/);

// hàm đọc danh sách: lấy phần thuần tính toán của greview.js (file gốc cần trình duyệt)
const src = readFileSync(new URL("../../v2/js/greview.js", import.meta.url), "utf8").replace(/^import .*$/gm, "").replace(/import\.meta\.url/g, '"http://x/v2/js/greview.js"');
const { qrSvg } = await import("../../v2/js/qr.js"); assert.match(qrSvg("https://a.vn/?a7f2c-s"), /^<svg/); assert.throws(() => qrSvg("x".repeat(75)), /quá dài/);
const m = await import("data:text/javascript;charset=utf-8," + encodeURIComponent("const esc=String,fmt=String,S={};" + src));
assert.deepEqual(["0901 234 567", "901234567", "+84 901.234.567", "84901234567", "0236 3123456", "12", "20/12/2026"].map(m.phoneOf), ["0901234567", "0901234567", "0901234567", "0901234567", "", "", ""]);
assert.deepEqual(["1/12/2026", "2026-12-05 10:22", "31/02/2026", "abc"].map(m.dateOf), ["2026-12-01", "2026-12-05", "", ""]);
const c = m.parseCusts("Tên\tSĐT\tSản phẩm\tNgày\nNguyễn A\t901234567\tiPhone 17\t1/12/2026\nĐơn 12345678\tTrần B\t0912345678\tMacBook Air\t\nTrùng\t0901234567\n\nLê C\t0123");
assert.deepEqual(c.rows, [{ phone: "0901234567", name: "Nguyễn A", item: "iPhone 17", bought: "2026-12-01" }, { phone: "0912345678", name: "Trần B", item: "MacBook Air", bought: "" }]); assert.equal(c.bad.length, 2);
assert.equal(m.linkOf("a7f2c", "z"), "http://x/g/?a7f2c-z");
const msg = m.zaloMsg("https://a.vn/g/?a7f2c-o", { name: "An", item: "iPhone 17 Pro Max 256GB" }, "Hiếu"); assert.ok(msg.length < 500, "dưới mức chép tối đa của NV: " + msg.length); assert.match(msg, /g\/\?a7f2c-o/); assert.doesNotMatch(msg, /5 sao|quà|giảm giá|voucher/i);
console.log("greview_test: đạt");
