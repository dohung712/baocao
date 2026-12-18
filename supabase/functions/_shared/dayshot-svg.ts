// D122 Ảnh tổng kết ngày (22:00) mỗi siêu thị — chỉ NV + PG: ① việc theo thẻ gộp ② tiến độ cam kết ③ xếp hạng điểm thi đua tháng.
// Phần này chỉ dựng SVG (không gọi mạng) để test được bằng node; vẽ PNG ở dayshot.ts (resvg-wasm + font Be Vietnam Pro).
// Font không có emoji → trạng thái vẽ bằng ô màu + chữ, mũi tên ↑↓ vẽ bằng tam giác.

export type CardCell = { k: string; st: "ok" | "late" | "bad" | "open"; miss: string[] };
export type ShotData = {
  store: string; title: string; date: string;
  cards: { name: string; cards: CardCell[] }[];
  commit: { round: string; rows: { name: string; items: { t: string; lv: "done" | "near" | "far" }[] }[] } | null;
  rank: { pos: number; name: string; total: number; delta: number | null; me?: boolean }[]; month: string;
};

export const CARD_COLS: [string, string][] = [["dau", "Đầu ca"], ["tt", "Truyền thông"], ["cuoi", "Cuối ca"], ["vscn", "VS cuối ngày"], ["td", "Thi đua"], ["vs", "VS tuần"]];
const ST: Record<string, { bg: string; fg: string; t: string }> = {
  ok: { bg: "#d9f2e0", fg: "#14672f", t: "Xong" }, late: { bg: "#fff1c2", fg: "#7a5600", t: "Xong trễ" },
  bad: { bg: "#ffd9d3", fg: "#a3170b", t: "Thiếu" }, open: { bg: "#e8edf3", fg: "#4a5868", t: "Chưa tới hạn" },
};
export const LVC: Record<string, { bg: string; bd: string; fg: string; t: string }> = {
  done: { bg: "#d9f2e0", bd: "#2e9e4f", fg: "#14672f", t: "Hoàn thành" },
  near: { bg: "#fff4bf", bd: "#e0a800", fg: "#7a5600", t: "Gần hoàn thành" },
  far: { bg: "#ffd9d3", bd: "#d93a2b", fg: "#a3170b", t: "Còn xa" },
};
const W = 1000, PAD = 28, FONT = "Be Vietnam Pro";
const x = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// độ rộng chữ ước lượng (px) — đủ để xuống dòng / cắt tên
export const tw = (s: string, size: number, bold = false) => [...s].reduce((a, c) => a + (/[A-ZĐ]/.test(c) ? 0.68 : /[ilj.,:·'|!]/.test(c) ? 0.3 : c === " " ? 0.28 : /\d/.test(c) ? 0.6 : 0.56), 0) * size * (bold ? 1.1 : 1);
const fit = (s: string, size: number, max: number, bold = false) => { if (tw(s, size, bold) <= max) return s; let t = [...s]; while (t.length > 1 && tw(t.join("") + "…", size, bold) > max) t.pop(); return t.join("") + "…"; };
function wrap(s: string, size: number, max: number) {
  const out: string[] = []; let cur = "";
  for (const w of s.split(" ")) { const n = cur ? cur + " " + w : w; if (tw(n, size) > max && cur) { out.push(cur); cur = w; } else cur = n; }
  if (cur) out.push(cur); return out;
}
const T = (px: number, py: number, s: string, o: { size?: number; bold?: boolean; fill?: string; anchor?: string } = {}) =>
  `<text x="${px}" y="${py}" font-family="${FONT}" font-size="${o.size || 16}"${o.bold ? ' font-weight="700"' : ""} fill="${o.fill || "#1d2733"}"${o.anchor ? ` text-anchor="${o.anchor}"` : ""}>${x(s)}</text>`;
const R = (px: number, py: number, w: number, h: number, fill: string, o: { rx?: number; stroke?: string } = {}) =>
  `<rect x="${px}" y="${py}" width="${w}" height="${h}" rx="${o.rx ?? 6}" fill="${fill}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="1.5"` : ""}/>`;

export function shotSvg(d: ShotData) {
  const out: string[] = []; let y = 0;
  // tiêu đề
  out.push(R(0, 0, W, 92, "#16324f", { rx: 0 }), T(PAD, 42, d.title, { size: 26, bold: true, fill: "#fff" }), T(PAD, 72, `Tổng kết ngày ${d.date} · Nhân viên + PG`, { size: 16, fill: "#cfe0f2" }));
  y = 92 + 26;
  const h2 = (s: string, sub = "") => { out.push(R(PAD, y, 6, 26, "#2f6fb2", { rx: 3 }), T(PAD + 16, y + 20, s, { size: 20, bold: true })); if (sub) out.push(T(PAD + 34 + tw(s, 20, true), y + 20, sub, { size: 14, fill: "#5b6b7b" })); y += 40; };
  const legend = (l: { bg: string; fg: string; t: string; bd?: string }[]) => {
    let lx = PAD; for (const it of l) { const w = tw(it.t, 13) + 22; out.push(R(lx, y, w, 24, it.bg, { stroke: it.bd }), T(lx + 11, y + 17, it.t, { size: 13, fill: it.fg, bold: true })); lx += w + 8; }
    y += 34;
  };

  // ① việc theo thẻ
  h2("1. Việc theo thẻ hôm nay");
  if (!d.cards.length) { out.push(T(PAD, y + 16, "Hôm nay chưa có thẻ việc gộp (áp dụng từ T2 21/12).", { size: 15, fill: "#5b6b7b" })); y += 34; }
  else {
    legend(["ok", "late", "bad", "open"].map((k) => ST[k]));
    const nameW = 230, colW = (W - 2 * PAD - nameW) / CARD_COLS.length;
    out.push(R(PAD, y, W - 2 * PAD, 34, "#eef3f8", { rx: 4 }), T(PAD + 10, y + 23, "Tên", { size: 14, bold: true, fill: "#4a5868" }));
    CARD_COLS.forEach(([, n], i) => out.push(T(PAD + nameW + colW * i + colW / 2, y + 23, n, { size: 14, bold: true, fill: "#4a5868", anchor: "middle" })));
    y += 38;
    for (const r of d.cards) {
      const bad = r.cards.some((c) => c.st === "bad");
      out.push(T(PAD + 10, y + 24, fit(r.name, 16, nameW - 16, true), { size: 16, bold: true, fill: bad ? "#a3170b" : "#1d2733" }));
      CARD_COLS.forEach(([k], i) => {
        const c = r.cards.find((z) => z.k === k), cx = PAD + nameW + colW * i + 5, cw = colW - 10;
        if (!c) { out.push(T(cx + cw / 2, y + 24, "–", { size: 16, fill: "#b3bcc6", anchor: "middle" })); return; }
        const s = ST[c.st]; out.push(R(cx, y + 4, cw, 28, s.bg), T(cx + cw / 2, y + 23, s.t, { size: 13, bold: true, fill: s.fg, anchor: "middle" }));
      });
      y += 36;
      const miss = r.cards.filter((c) => c.st === "bad").map((c) => `${(CARD_COLS.find(([k]) => k === c.k) || ["", c.k])[1]}: ${c.miss.join(", ")}`);
      for (const ln of wrap("Thiếu — " + miss.join(" · "), 13, W - 2 * PAD - 30).slice(0, 3)) { if (!miss.length) break; out.push(T(PAD + 22, y + 14, ln, { size: 13, fill: "#c0261a" })); y += 19; }
      out.push(`<line x1="${PAD}" y1="${y + 3}" x2="${W - PAD}" y2="${y + 3}" stroke="#e3e8ee"/>`); y += 7;
    }
  }
  y += 14;

  // ② tiến độ cam kết
  h2("2. Tiến độ cam kết", d.commit ? d.commit.round : "");
  if (!d.commit || !d.commit.rows.length) { out.push(T(PAD, y + 16, "Chưa có đợt cam kết.", { size: 15, fill: "#5b6b7b" })); y += 34; }
  else {
    legend(["done", "near", "far"].map((k) => LVC[k]));
    const nameW = 230;
    for (const r of d.commit.rows) {
      const n = { done: 0, near: 0, far: 0 } as Record<string, number>; for (const it of r.items) n[it.lv]++;
      out.push(T(PAD + 10, y + 22, fit(r.name, 16, nameW - 16, true), { size: 16, bold: true }));
      out.push(T(PAD + 10, y + 42, `${n.done} xong · ${n.near} gần · ${n.far} xa`, { size: 12, fill: "#5b6b7b" }));
      let cx = PAD + nameW, cy = y + 4; const x0 = cx;
      for (const it of r.items) {
        const c = LVC[it.lv], w = tw(it.t, 13, it.lv !== "done") + 20;
        if (cx + w > W - PAD) { cx = x0; cy += 32; }
        out.push(R(cx, cy, w, 26, c.bg, { stroke: c.bd }), T(cx + 10, cy + 18, it.t, { size: 13, bold: it.lv !== "done", fill: c.fg }));
        cx += w + 6;
      }
      y = Math.max(y + 50, cy + 34);
      out.push(`<line x1="${PAD}" y1="${y}" x2="${W - PAD}" y2="${y}" stroke="#e3e8ee"/>`); y += 8;
    }
  }
  y += 14;

  // ③ xếp hạng
  h2("3. Xếp hạng điểm thi đua", `tháng ${d.month} · so với hôm qua`);
  if (!d.rank.length) { out.push(T(PAD, y + 16, "Chưa có điểm tháng này.", { size: 15, fill: "#5b6b7b" })); y += 34; }
  else {
    const medal = ["#e7b416", "#a7b1bb", "#c98a4b"];
    for (const r of d.rank) {
      const top = r.pos <= 3;
      out.push(R(PAD, y, W - 2 * PAD, 36, r.pos % 2 ? "#f6f9fc" : "#fff", { rx: 4 }));
      out.push(`<circle cx="${PAD + 22}" cy="${y + 18}" r="14" fill="${top ? medal[r.pos - 1] : "#dfe6ee"}"/>`, T(PAD + 22, y + 23, String(r.pos), { size: 14, bold: true, fill: top ? "#fff" : "#4a5868", anchor: "middle" }));
      out.push(T(PAD + 50, y + 24, fit(r.name, 16, 420, true), { size: 16, bold: true }));
      out.push(T(W - PAD - 170, y + 24, `${Math.round(r.total * 10) / 10} điểm`, { size: 16, bold: true, fill: "#16324f", anchor: "end" }));
      const ax = W - PAD - 120, ay = y + 18;
      if (r.delta === null) out.push(T(ax, y + 24, "mới", { size: 14, fill: "#5b6b7b" }));
      else if (r.delta > 0) out.push(`<path d="M${ax} ${ay + 7} L${ax + 8} ${ay - 7} L${ax + 16} ${ay + 7} Z" fill="#1f9d48"/>`, T(ax + 24, y + 24, `lên ${r.delta}`, { size: 14, bold: true, fill: "#1f9d48" }));
      else if (r.delta < 0) out.push(`<path d="M${ax} ${ay - 7} L${ax + 8} ${ay + 7} L${ax + 16} ${ay - 7} Z" fill="#d93a2b"/>`, T(ax + 24, y + 24, `xuống ${-r.delta}`, { size: 14, bold: true, fill: "#d93a2b" }));
      else out.push(`<rect x="${ax}" y="${ay - 2}" width="16" height="4" fill="#8a97a5"/>`, T(ax + 24, y + 24, "giữ hạng", { size: 14, fill: "#5b6b7b" }));
      y += 40;
    }
  }
  y += 16;
  out.push(T(W / 2, y + 4, "Mở tool › Ca của tôi để xem chi tiết và làm việc còn thiếu", { size: 13, fill: "#8a97a5", anchor: "middle" }));
  const H = y + 24;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#ffffff"/>${out.join("")}</svg>`;
}
