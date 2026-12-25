// D157 Ảnh báo cáo cuối ngày (PNG) gửi LINE: 8 ô tổng quan ở trên, chi tiết ở dưới. Môn từ 3 ngày chưa về số nằm khung đỏ kèm giải trình.
// Màu theo luật chung: xanh #2a83e9 tốt · vàng #ffc53d trung bình · đỏ #d3261c cảnh báo.
import { fmt, toast } from "./ui.js";
import { lines as paras, val as cVal } from "./commit-image.js";
import { tiles, groups, stars, starNote, whyOf, sao, tien, band, RED_DAYS } from "./lib-day.js";

const FONT = '"Be Vietnam Pro", "Segoe UI", Roboto, Arial, sans-serif', W = 1080, PAD = 36, IN = 28, CW = W - PAD * 2, TW = CW - IN * 2;
const C = { ink: "#15211c", muted: "#5f6b66", line: "#e2e7e4", bg: "#f1f4f3", white: "#fff", g: "#2a83e9", y: "#ffc53d", r: "#d3261c", redBg: "#fdeeec", navy: "#12233d" };
const f = (w, s) => `${w} ${s}px ${FONT}`;

function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function put(c, s, x, y, font, color = C.ink, align = "left") { c.font = font; c.fillStyle = color; c.textAlign = align; c.fillText(s, x, y); c.textAlign = "left"; }
function cut(c, s, max) { let t = String(s ?? ""); if (c.measureText(t).width <= max) return t; while (t && c.measureText(t + "…").width > max) t = t.slice(0, -1); return t.trimEnd() + "…"; }
const wrap = (c, s, font, max) => { c.font = font; return paras(c, String(s), max); };

// Mỗi khối = { h, draw(ctx, y) } → biết chiều cao trước khi vẽ
function card(title, right, rows, bg = C.white) {
  const top = title ? 62 : 18, h = top + rows.reduce((a, r) => a + r.h, 0) + 18;
  return { h: h + 18, draw(c, y) {
    c.fillStyle = bg; rr(c, PAD, y, CW, h, 20); c.fill();
    if (title) { put(c, title, PAD + IN, y + 44, f(800, 26), bg === C.redBg ? C.r : C.ink); if (right) put(c, right, W - PAD - IN, y + 44, f(700, 22), C.muted, "right"); }
    let ry = y + top; for (const r of rows) { r.draw(c, ry); ry += r.h; }
  } };
}
const text = (c, s, o = {}) => { const font = o.font || f(500, 24), lh = o.lh || 34, l = wrap(c, s, font, TW); return { h: l.length * lh + (o.gap ?? 8), draw: (x, y) => l.forEach((t, i) => put(x, t, PAD + IN, y + 25 + i * lh, font, o.color)) }; };
const pair = (l, r, color) => ({ h: 44, draw: (c, y) => { put(c, r, W - PAD - IN, y + 29, f(800, 24), color || C.ink, "right"); const w = c.measureText(r).width; c.font = f(600, 24); put(c, cut(c, l, TW - w - 20), PAD + IN, y + 29, f(600, 24)); } });

// Bảng môn: tên · đạt / target · hôm qua · % · sao
const X = { act: PAD + IN + 612, prev: PAD + IN + 712, pct: PAD + IN + 824, star: W - PAD - IN };
const head = { h: 34, draw(c, y) { [["Đạt / target", X.act], ["Hôm trước", X.prev + 12], ["%", X.pct], ["Sao", X.star]].forEach(([t, x]) => put(c, t, x, y + 20, f(600, 18), C.muted, "right")); } };
function item(c, i, note) {
  const nm = wrap(c, i.n, f(700, 25), 440), why = note ? wrap(c, note, f(500, 23), TW) : [], h = Math.max(1, nm.length) * 31 + 21 + (i.red ? 28 : 0) + (why.length ? why.length * 32 + 6 : 0);
  return { h, draw(x, y) {
    x.fillStyle = C.line; x.fillRect(PAD + IN, y, TW, 1.5); const b = y + 35;
    nm.forEach((t, k) => put(x, t, PAD + IN, b + k * 31, f(700, 25)));
    put(x, `${fmt(i.a, 2)}/${i.t == null ? "?" : fmt(i.t, 2)}`, X.act, b, f(700, 25), C.ink, "right"); put(x, i.prev == null ? "–" : fmt(i.prev, 2), X.prev, b, f(500, 23), C.muted, "right");
    const p = Math.round(Number(i.pct) || 0); put(x, p + "%", X.pct, b, f(800, 25), p >= 100 ? C.g : i.red ? C.r : C.ink, "right");
    put(x, starNote(i), X.star, b, f(700, 24), i.star < 0 ? C.r : i.star > 0 ? C.g : C.muted, "right");
    let yy = b + nm.length * 31 - 2; if (i.red) { put(x, `${i.miss} ngày liền chưa về số`, PAD + IN, yy, f(700, 21), C.r); yy += 30; }
    why.forEach((t, k) => put(x, t, PAD + IN, yy + k * 32, f(500, 23)));
  } };
}

// d = { x: dòng day_sum, p: số tháng (person) hoặc null, min, dateLabel, store, todo: [{t, d, lv}] }
export async function reportPng(d) {
  try { await Promise.all([500, 600, 700, 800].map((w) => document.fonts?.load(f(w, 24), "Báo cáo"))); await document.fonts?.ready; } catch { /* bỏ qua */ }
  const m = document.createElement("canvas").getContext("2d"), { x } = d, G = groups(x), S = stars(x), T = tiles(x, d.p, d.min), B = [];

  B.push({ h: 148, draw(c, y) {
    c.fillStyle = C.navy; rr(c, PAD, y, CW, 130, 20); c.fill();
    put(c, "BÁO CÁO CUỐI NGÀY", PAD + IN, y + 38, f(700, 20), "#b9c6d8"); put(c, d.dateLabel, W - PAD - IN, y + 38, f(700, 22), C.white, "right");
    const at = x.at ? new Date(x.at).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" }) : "";
    c.font = f(800, 44); put(c, cut(c, x.name, 640), PAD + IN, y + 92, f(800, 44), C.white);
    put(c, [x.dept, `Mã ${x.id}`].filter(Boolean).join(" · "), W - PAD - IN, y + 76, f(600, 22), "#d5deea", "right"); if (at) put(c, `Gửi lúc ${at}`, W - PAD - IN, y + 106, f(500, 20), "#b9c6d8", "right");
  } });

  const tw = (CW - 36) / 4, th = 138;
  B.push({ h: th * 2 + 12 + 18, draw(c, y) { T.forEach((t, i) => {
    const tx = PAD + (i % 4) * (tw + 12), ty = y + (i > 3 ? th + 12 : 0);
    c.save(); rr(c, tx, ty, tw, th, 16); c.fillStyle = C.white; c.fill(); c.clip(); if (t.k) { c.fillStyle = C[t.k]; c.fillRect(tx, ty, tw, 9); } c.restore();
    put(c, t.t, tx + 16, ty + 40, f(600, 20), C.muted); let s = 42; c.font = f(800, s); while (s > 26 && c.measureText(t.v).width > tw - 32) c.font = f(800, --s);
    put(c, t.v, tx + 16, ty + 86, f(800, s), t.k === "r" ? C.r : C.ink); c.font = f(500, 18); if (t.s) put(c, cut(c, t.s, tw - 26), tx + 16, ty + 118, f(500, 18), C.muted);
  }); } });

  const rep = x.commit?.rep;
  if (rep) {
    const l = [{ n: "Doanh thu", got: rep.rev, q: rep.rev_q, pct: rep.rev_pct }, ...(rep.items || [])];
    B.push(card("Cam kết và hành động đã làm", `${rep.pct}%`, [...l.map((r) => ({ h: 46, draw(c, y) {
      c.font = f(600, 24); put(c, cut(c, r.n, 440), PAD + IN, y + 29, f(600, 24)); const bx = PAD + IN + 460, bw = 210;
      c.fillStyle = C.line; rr(c, bx, y + 14, bw, 14, 7); c.fill(); const w = (bw * Math.min(100, r.pct)) / 100; if (w >= 14) { c.fillStyle = C[band(r.pct)]; rr(c, bx, y + 14, w, 14, 7); c.fill(); }
      put(c, `${cVal(r.got, r.sl)} / ${cVal(r.q, r.sl)}`, W - PAD - IN - 92, y + 29, f(600, 22), C.ink, "right"); put(c, `${r.pct}%`, W - PAD - IN, y + 29, f(800, 24), r.pct < 70 ? C.r : C.ink, "right"); } })), text(m, "Đã làm", { font: f(700, 21), color: C.muted, lh: 30, gap: 0 }), text(m, rep.acts || "")]));
  }
  if (G.red.length) B.push(card(`Môn từ ${RED_DAYS} ngày chưa về số`, `${G.red.length} môn`, [head, ...G.red.map((i) => item(m, { ...i, red: true }, whyOf(x, i.n) ? `Giải trình: ${whyOf(x, i.n)}` : "Chưa giải trình"))], C.redBg));
  if (G.sold.length || G.none.length) B.push(card("Môn thi đua hôm nay", `Về số ${G.ok}/${G.total}`, [...(G.sold.length ? [head, ...G.sold.map((i) => item(m, i))] : []),
    ...(G.none.length ? [text(m, `Chưa bán ${G.none.length} môn: ${G.none.map((i) => `${i.n} (${starNote(i)})`).join(", ")}`, { font: f(500, 22), lh: 32, color: C.muted, gap: 4 })] : [])]));
  const ld = x.leads; if (ld && (ld.n || ld.note)) B.push(card("Tìm khách hàng", `${ld.n || 0} đã liên hệ, ${ld.hen || 0} hẹn`, ld.note ? [text(m, ld.note)] : []));
  const left = x.jobs?.left || []; if (left.length) B.push(card("Việc được giao chưa xong", `${left.length} việc`, [...left.slice(0, 6).map((j) => pair(j.t, j.miss ? "bỏ lỡ" : "chưa làm", C.r)), ...(left.length > 6 ? [text(m, `và ${left.length - 6} việc khác`, { color: C.muted })] : [])]));
  const more = [...(x.media ? [pair("Truyền thông trong ngày", `${x.media.posts} lần, báo cáo LINE ${x.media.line} lần`)] : []), ...(x.extra?.t ? [pair(`Bán thêm: ${x.extra.t}`, `đề xuất ${fmt(x.extra.star)} sao`)] : [])];
  if (more.length) B.push(card("", "", more));
  const todo = (d.todo || []).slice(0, 6); if (todo.length) B.push(card("Việc sắp tới", "", todo.map((t) => pair([t.t, t.d].filter(Boolean).join(", "), "", C.ink))));

  const pen = x.pen || [];
  B.push(card("Sao hôm nay", "", [...pen.map((l) => pair(l.n, sao(l.star), C.r)), { h: 92, draw(c, y) {
    [["Thưởng môn", S.plus ? sao(S.plus) : "0", C.g], ["Trừ môn", S.minus ? sao(S.minus) : "0", C.r], ["Kỷ luật", S.pen ? sao(S.pen) : "0", C.r], ["Cả ngày", sao(S.day) || "0", S.day < 0 ? C.r : C.g], ["Lũy kế", fmt(S.total), C.ink]].forEach(([t, v, k], i) => {
      const cx = PAD + IN + (TW / 5) * i; put(c, t, cx, y + 26, f(600, 20), C.muted); put(c, v, cx, y + 68, f(800, 32), v === "0" ? C.ink : k); });
  } }]));

  const H = PAD + B.reduce((a, b) => a + b.h, 0) + 26, cv = document.createElement("canvas"); cv.width = W; cv.height = H; const c = cv.getContext("2d");
  c.fillStyle = C.bg; c.fillRect(0, 0, W, H); let y = PAD; for (const b of B) { b.draw(c, y); y += b.h; }
  put(c, d.store || "", W - PAD, H - 16, f(500, 18), C.muted, "right");
  return new Promise((res) => cv.toBlob(res, "image/png"));
}

// Số tháng của mọi bạn từ thẻ BI. Không lọc theo bảng xếp hạng: bạn ngoài bảng vẫn phải thấy dự kiến của mình.
export async function loadMonth() {
  const [{ rpc }, { person }, { vnToday }] = await Promise.all([import("./store.js"), import("./lib-health.js"), import("./ui.js")]), t = vnToday();
  return ((await rpc("staff_board", {})) || []).filter((r) => String(r.through || "").slice(0, 7) === t.slice(0, 7)).map((r) => person(r, t));
}
// Lấy đủ số của 1 ngày rồi vẽ ảnh: dùng cho NV (vừa gửi / xem lại) và QL
export async function dayImage(staffId, date, { x = null, people = null, todo = [] } = {}) {
  const [{ rpc, setting }, { minOf }, { dow, dmy, vnToday }] = await Promise.all([import("./store.js"), import("./goal.js"), import("./ui.js")]);
  x ||= (await rpc("day_sum", { p_date: date, p_staff: staffId }))?.[0]; if (!x) throw new Error("Chưa có báo cáo ngày này.");
  const cur = date.slice(0, 7) === vnToday().slice(0, 7);
  if (!people && cur) people = await loadMonth().catch(() => []);
  return reportPng({ x, p: (cur && people?.find((q) => q.id === String(staffId))) || null, min: minOf(String(staffId)), dateLabel: `${dow(date)} ${dmy(date)}`, store: setting("STORE_NAME", "") || "", todo });
}
export const dayImageName = (id, date) => `bao-cao_${id}_${date}.png`;

// Chia sẻ (điện thoại: mở bảng chia sẻ → Zalo/Line) hoặc tải về
export async function shareOrDownload(blob, fileName) {
  const file = new File([blob], fileName, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: fileName }); return "shared"; }
    catch (e) { if (e?.name === "AbortError") return "cancel"; }
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = fileName; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  toast("Đã tải ảnh về máy — mở Zalo/Line và gửi ảnh vừa tải");
  return "downloaded";
}
