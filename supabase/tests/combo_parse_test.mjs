// D122: cột "Gộp vào" trong trang tính việc lặp lại → rule.combo
import { execSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "cbp-")), out = join(dir, "rt.mjs");
const src = new URL("../functions/_shared/rtask2.ts", import.meta.url).pathname;
execSync(`npx -y esbuild@0.24.0 ${src} --bundle --format=esm --platform=neutral --log-level=error --outfile=${out}`);
const { parseSheet2 } = await import(out);
const H = ["STT", "Tên việc", "Báo cáo gì", "Siêu thị", "Ai nhận", "Mã NV", "Lặp lại", "Thứ / ngày", "Ca áp dụng", "Giờ hạn", "Không có ca thì hạn", "Mở nộp", "Giờ mở nộp", "Quá hạn", "Trừ sao khi trễ", "Cách xác nhận", "Chi tiết xác nhận", "Giờ diễn ra", "Nhóm việc", "Báo Telegram", "Ngày không giao", "Đang dùng", "Tool hiểu (tool tự ghi)", "Gộp vào"];
const row = (t, gop) => ["1", t, "x", "Topzone", "Cả ca: 1 người làm là xong", "", "Hằng ngày", "", "", "21:15", "", "Ngay khi giao", "", "Vẫn nộp, ghi trễ", "0", "Ảnh", "1 ảnh", "", "Hàng hóa", "Ngày", "", "TRUE", "", gop];
const r = parseSheet2([H, row("A", "Cuối ca (khi có)"), row("B", "Đầu ca + Cuối ca (tick)"), row("C", "Bỏ"), row("D", "Riêng"), row("E", ""), row("F", "Truyền thông"), row("G", "Vệ sinh tuần"), row("H", "lung tung")]);
const by = Object.fromEntries(r.rows.map((x) => [x.title, x.rule.combo]));
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error("FAIL", m, JSON.stringify(a)); process.exit(1); } };
eq(by.A, [{ k: "cuoi", m: "yn" }], "khi có");
eq(by.B, [{ k: "dau", m: "tick" }, { k: "cuoi", m: "tick" }], "đầu + cuối tick");
eq(by.C, [{ k: "off" }], "bỏ");
eq(by.D, undefined, "riêng"); eq(by.E, undefined, "trống");
eq(by.F, [{ k: "tt" }], "truyền thông"); eq(by.G, [{ k: "vs" }], "vệ sinh");
eq(by.H, undefined, "không hiểu");
const u = r.understood.find((x) => x.text.includes("lung tung"));
if (!u) { console.error("FAIL thiếu cảnh báo không hiểu"); process.exit(1); }
if (!r.understood.find((x) => x.text.startsWith("🧩 gộp vào 🌙 Cuối ca (Không phát sinh"))) { console.error("FAIL chữ Tool hiểu"); process.exit(1); }
console.log("combo_parse_test OK");
