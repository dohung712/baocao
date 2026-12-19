// D131 Ảnh cam kết đầu ca (PNG) để dán lên nhóm LINE: tên, siêu thị, ca, doanh thu, môn thi đua cam kết.
import { esc, modal, toast, dow, dmy, vnToday } from "./ui.js";
import { sb, S, setting, staffById } from "./store.js";
import { slotText } from "./lib-shift.js";
import { shareOrDownload } from "./report-image.js";
import { hm } from "./hn.js";

const FONT = '"Be Vietnam Pro", "Segoe UI", Roboto, Arial, sans-serif', W = 1080, PAD = 56;
const X = { blue: "#2a83e9", ink: "#16202e", muted: "#5c6879", line: "#dfe5ec", red: "#d3261c" };
export const val = (v, sl) => { const x = Number(v) || 0, c = (s) => String(s).replace(".", ","); return sl ? String(Math.round(x)) : x >= 1000 ? c(Math.round(x / 10) / 100) + " tỷ" : x > 0 && x < 1 ? Math.round(x * 1000) + "k" : c(Math.round(x * 10) / 10) + " tr"; };
// Xuống dòng theo bề rộng, giữ ngắt dòng người dùng gõ
export function lines(ctx, text, max) {
  const out = [];
  for (const p of String(text || "").split(/\n+/).map((s) => s.trim()).filter(Boolean)) { let cur = ""; for (const w of p.split(/\s+/)) { const t = cur ? cur + " " + w : w; if (cur && ctx.measureText(t).width > max) { out.push(cur); cur = w; } else cur = t; } out.push(cur); }
  return out;
}

// d = { name, id, store, date, shift, rev, items: [{ n, q, sl }], at, late }
export async function commitPng(d) {
  try { await document.fonts?.ready; } catch { /* bỏ qua */ }
  const probe = document.createElement("canvas").getContext("2d"); probe.font = "700 38px " + FONT;
  const rows = d.items.map((it) => ({ ...it, l: lines(probe, it.n, W - PAD * 2 - 270) })), rh = (r) => 48 + r.l.length * 46;
  const H = 250 + 260 + (rows.length ? 96 + rows.reduce((a, r) => a + rh(r), 0) : 0) + 110;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const g = cv.getContext("2d");
  const t = (s, x, y, font, color, align = "left") => { g.font = font + " " + FONT; g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); };
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.fillStyle = X.blue; g.fillRect(0, 0, W, 250);
  t("Cam kết đầu ca", PAD, 74, "700 34px", "#fff"); t(`${dow(d.date)} ${dmy(d.date)}`, W - PAD, 74, "700 34px", "#fff", "right");
  let fs = 66; do { g.font = `800 ${fs}px ${FONT}`; fs -= 2; } while (g.measureText(d.name).width > W - PAD * 2 && fs > 36);
  t(d.name, PAD, 154, `800 ${fs + 2}px`, "#fff"); t([d.store, d.shift].filter(Boolean).join(", "), PAD, 210, "600 32px", "#fff");
  let y = 250;
  t("Doanh thu hôm nay", PAD, y + 70, "600 36px", X.muted); t(val(d.rev), PAD, y + 196, "800 124px", X.ink); y += 260;
  if (rows.length) {
    g.fillStyle = X.line; g.fillRect(PAD, y, W - PAD * 2, 2); t("Môn thi đua cam kết", PAD, y + 66, "600 36px", X.muted); y += 96;
    for (const r of rows) { const h = rh(r); r.l.forEach((s, i) => t(s, PAD, y + 50 + i * 46, "700 38px", X.ink)); t(val(r.q, r.sl) + (r.sl ? " cái" : ""), W - PAD, y + 52, "800 48px", X.blue, "right"); g.fillStyle = X.line; g.fillRect(PAD, y + h - 12, W - PAD * 2, 2); y += h; }
  }
  t(`Nhận lúc ${hm(d.at)}${d.late ? ", trễ giờ" : ""}`, PAD, y + 66, "600 30px", d.late ? X.red : X.muted); t(`Mã ${d.id}`, W - PAD, y + 66, "600 30px", X.muted, "right");
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("Không tạo được ảnh"))), "image/png"));
}

// Chép ảnh để dán vào LINE; máy không cho chép thì mở bảng chia sẻ / tải về
export async function copyPng(blob, name) {
  if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
    try { await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]); toast("Đã chép ảnh, mở nhóm LINE rồi dán", 4000); return true; } catch { /* thử cách khác */ }
  }
  return (await shareOrDownload(blob, name)) !== "cancel";
}

// r = dòng day_commits đã nhận
export async function openCommitImage(r) {
  const s = staffById(r.staff_id) || {}, { data } = await sb.from("shifts").select("slots,ranges").eq("staff_id", r.staff_id).eq("d", r.d).maybeSingle();
  const shift = data?.slots?.length || data?.ranges?.length ? slotText(data.slots, setting("SHIFT_SLOTS", []) || [], data.ranges).replace(/ · /g, ", ") : "";
  let blob; try { blob = await commitPng({ name: s.name || r.staff_id, id: r.staff_id, store: s.dept || "", date: r.d || vnToday(), shift, rev: r.rev, items: r.pick || [], at: r.accepted_at, late: !!r.late_at }); }
  catch (e) { return toast(e.message, 4000); }
  const name = `cam-ket_${r.staff_id}_${r.d}.png`, url = URL.createObjectURL(blob);
  await modal(`<h3>Gửi ảnh này lên nhóm LINE</h3><p class="small muted">Báo cáo mục tiêu đầu ca: doanh thu và môn thi đua bạn cam kết.</p><img class="dc-img" src="${url}" alt="Ảnh cam kết của ${esc(s.name || "")}">
    <div class="modal-actions wrap"><button type="button" class="btn" data-v="ok">Xong</button><button type="button" class="btn" id="dcShare">Chia sẻ</button><button type="button" class="btn primary" id="dcCopy">Sao chép ảnh</button></div>`,
    { onOpen: (b) => { b.querySelector("#dcCopy").onclick = () => copyPng(blob, name); b.querySelector("#dcShare").onclick = () => shareOrDownload(blob, name); } });
  URL.revokeObjectURL(url);
}
