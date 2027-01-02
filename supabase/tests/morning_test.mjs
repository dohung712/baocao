// D127 ảnh BI đọc sẵn + bản tin Gmail sáng: node --experimental-strip-types --no-warnings supabase/tests/morning_test.mjs
import { parseSide, pool, retryWait, waitSide } from "../functions/_shared/biside.ts";
// D133 đọc song song
{
  let on = 0, top = 0; const seen = [], must = (ok, m) => { if (!ok) throw new Error("D133: " + m); };
  const job = async (x) => { on++; top = Math.max(top, on); await new Promise((r) => setTimeout(r, 2)); on--; seen.push(x); };
  must((await pool([1, 2, 3, 4, 5, 6, 7, 8, 9], 4, job)) === 9 && top === 4 && new Set(seen).size === 9, "9 ảnh, 4 ảnh cùng lúc, không trùng không sót");
  let stop = false; const few = await pool([1, 2, 3, 4, 5, 6], 2, async () => { await 0; stop = true; }, () => !stop); must(few === 2, "dừng thì không bắt đầu ảnh mới");
  must((await pool([], 4, job)) === 0, "danh sách rỗng");
  must(retryWait({ busy: 1, slow: true }) === 240000 && retryWait({ busy: 7, slow: true }) === 1200000 && retryWait({ busy: 1 }) === 1200000 && retryWait({ tries: 2 }) === 480000 && retryWait(null) === 240000, "giờ đọc lại");
}
import { goalRev, lowStaff, mailDue, mailOf, monNeed, storeNeed } from "../functions/_shared/morning-lib.ts";
let n = 0; const bad = [];
const eq = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: ra ${JSON.stringify(got)}, đúng phải ${JSON.stringify(want)}`); };
const r1 = (v) => Math.round(v * 10) / 10;

// File số của Antigravity
const K = ["kind", "programs", "staff", "month"], now = Date.parse("2026-12-20T01:00:00Z");
eq("đọc file số, bỏ trường lạ và null", parseSide('{"kind":"store_contest","programs":[{"name":"A"},{"name":" "},null],"month":null,"_check":{"accepted":true}}', K), { kind: "store_contest", programs: [{ name: "A" }] });
eq("sai loại", parseSide('{"kind":"other"}', K), null);
eq("không phải JSON", parseSide("xin lỗi", K), null);
eq("programs không phải danh sách", parseSide('{"kind":"staff_card","programs":"x"}', K), null);
eq("[AG] chưa có file số, mới lên 2 phút → chờ", waitSide("a [AG].png", "2026-12-20T00:58:00Z", false, now), true);
eq("[AG] chờ quá 10 phút → Gemini đọc", waitSide("a [AG].png", "2026-12-20T00:49:00Z", false, now), false);
eq("[AG] đã có file số", waitSide("a [AG].png", "2026-12-20T00:58:00Z", true, now), false);
eq("ảnh thường", waitSide("a.png", "2026-12-20T00:58:00Z", false, now), false);

// Giờ gửi
eq("đủ ảnh lúc 07:40", mailDue("07:40", true), true);
eq("thiếu ảnh lúc 09:25 → chờ", mailDue("09:25", false), false);
eq("thiếu ảnh lúc 09:30 → gửi", mailDue("09:30", false), true);
eq("quá trưa → thôi", mailDue("12:00", true), false);
eq("trước 6h", mailDue("05:55", true), false);

// Đích và số cần bán
const G = { pct: 130, rev: null, items: {}, months: { "2026-12": { pct: 115 } } };
eq("đích 12/2026", goalRev(G, "2026-12"), 115); eq("đích 01/2027", goalRev(G, "2027-01"), 130); eq("chưa đặt", goalRev(null, "2026-12"), 120);
const D = { days_elapsed: 18, days_total: 31, revenue: { dt_qd: 1800, target: 3000 } }, need = storeNeed(D, 115);
eq("(3450 − 1800) / 13", r1(need.need), 126.9); eq("dự kiến", r1(need.fc), 103.3); eq("dự kiến theo số BI", r1(storeNeed({ ...D, revenue: { ...D.revenue, forecast: 3300 } }, 115).fc), 110); eq("thiếu target", storeNeed({ ...D, revenue: { dt_qd: 1 } }, 115), null);

// Môn: 18/31 ngày, hết hôm nay cần 19/31 = 61,3%
const P = [{ name: "Giữ A", unit: "DT", target: 100, actual: 60, forecast: 103.3 }, { name: "Kéo B", unit: "SL", target: 31, actual: 15, forecast: 83.3 }, { name: "Chắc C", unit: "DT", target: 10, actual: 9, forecast: 155 },
  { name: "Xa D", unit: "DT", target: 100, actual: 10, forecast: 17.2 }, { name: "Topzone", unit: "DT", target: 100, actual: 60, forecast: 103 }, { name: "Đủ E", unit: "DT", target: 10, actual: 12, forecast: 200 }];
const M = monNeed(P, "2026-12-18", "2026-12-19");
eq("Giữ", M.giu.map((x) => [x.n, x.q]), [["Giữ A", "1,3 tr"]]); eq("Kéo lên", M.keo.map((x) => [x.n, x.q]), [["Kéo B", "2"]]);
eq("ngày 1 tháng sau không tính số tháng trước", monNeed(P, "2026-12-31", "2027-01-01"), { giu: [], keo: [] });

// NV dưới min
const card = (id, sold) => ({ id, name: "NV " + id, data: { days_elapsed: 18, days_total: 31, staff: { revenue_qd: sold, revenue_target: 1000 } } });
const low = lowStaff([card("a", 400), card("b", 800), card("c", 300)], { STAFF_MIN: { "2026-12": { c: 60 } }, STORE_GOAL: G }, "2026-12");
eq("dưới min, xa min nhất đứng đầu", low.map((x) => [x.name, x.min, r1(x.need)]), [["NV a", 115, 57.7], ["NV c", 60, 23.1]]);

const m = mailOf({ today: "2026-12-19", through: "2026-12-18", stores: [{ name: "TGDĐ", need, ...M }, { name: "Topzone", need: null, giu: [], keo: [] }], low, jobs: [{ name: "<b>X", n: 2 }], missing: ["Thi đua Topzone"] }, "https://x/");
eq("tiêu đề", m.subject, "Sáng 19/12: TGDĐ cần 127 tr");
eq("nội dung", ["Thiếu ảnh BI ngày 18/12", "Thi đua Topzone", "Giữ A", "Kéo B", "NV a", "&lt;b&gt;X: 2 việc", "chưa có số doanh thu"].filter((x) => !m.html.includes(x)), []);
globalThis.__mail = m;
console.log(bad.length ? "✗ " + bad.join("\n✗ ") : `✓ ${n}/${n} đúng`);
if (bad.length && globalThis.process) process.exit(1);
