// D150 Tin Telegram Đánh giá Google mỗi tối, gửi riêng cho quản lý (không gửi nhóm).
//   g = greview_tg(): số nhân viên báo, số thật trên map, đánh giá mới đọc được từ lần gửi trước.
//   Đối chiếu tên chỉ để gợi ý, quản lý vẫn là người duyệt trong tool.
export const GR = "greview", GR_WAIT_MIN = 35;   // tới giờ gửi mà hôm nay chưa có số map thì chờ thêm tối đa 35 phút

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const DOW = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"], n1 = (v: number) => String(Math.round(v * 10) / 10).replace(".", ",");
const dm = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
const vn = (iso: string) => { const x = new Date(+new Date(iso) + 7 * 36e5).toISOString(); return { d: x.slice(0, 10), hm: x.slice(11, 16) }; };
const words = (s: string) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean);

// Tên nhân viên ghi có khớp tên trên Google không: bỏ dấu, bỏ khoảng trắng, chấp nhận ghi kèm chữ khác ("Khách tên mai hoa đánh giá 5 sao")
export function sameName(claim: string, author: string): boolean {
  const c = words(claim), a = words(author); if (!c.length || !a.length) return false;
  const cs = c.join(""), as = a.join(""); if (cs === as) return true;
  const has = (x: string[], y: string[]) => y.length >= 2 && ` ${x.join(" ")} `.includes(` ${y.join(" ")} `);
  return has(c, a) || has(a, c) || (c.length > 1 && a.length > 1 && [...c].sort().join(" ") === [...a].sort().join(" "));
}
// Tên khách chỉ gồm chữ trong tên của chính nhân viên đó ("lanlan", "Lan Nguyễn"): có thể là tự đánh giá, Google cấm
export function ownName(claim: string, staff: string): boolean {
  const s = words(staff), given = s.at(-1); if (!given || given.length < 2) return false;
  let c = words(claim).join(""); if (!c.includes(given)) return false;
  for (const w of [...s].sort((a, b) => b.length - a.length)) c = c.split(w).join("");
  return c === "";
}

export function greviewMsg(g: any, today: string, appUrl: string): string | null {
  if (!g?.on) return null;
  const m = g.map, st = g.stat || {}, f = vn(g.from), claims: any[] = g.claims || [], revs: any[] = g.revs || [], recent: string[] = g.recent || [];
  const L = [`⭐ <b>ĐÁNH GIÁ GOOGLE TOPZONE</b> · ${DOW[new Date(today + "T00:00:00Z").getUTCDay()]} ${dm(today)}`, `Tính từ ${f.hm} ${dm(f.d)} tới bây giờ`, ""];
  const fresh = m && m.d === today, gain = fresh && m.prev !== null && m.prev !== undefined ? m.total - m.prev : null;
  if (fresh) L.push(`🗺️ <b>Trên map: ${m.total} đánh giá</b> · ${n1(Number(m.rating))} sao`, gain === null ? "Chưa có số ngày trước để so." : `${gain > 0 ? `Tăng <b>${gain}</b>` : gain < 0 ? `Giảm <b>${-gain}</b> (Google gỡ bớt)` : "Không tăng"} so với ${dm(m.prevd)}`);
  else L.push("🗺️ <b>Trên map: hôm nay chưa đọc được</b>", m ? `Số gần nhất: ${m.total} đánh giá, ngày ${dm(m.d)}` : "Chưa có số nào.");
  if (st.total !== null && st.total !== undefined && st.goal > st.total) L.push(`Tới đích ${st.goal}: còn ${st.goal - st.total}, cần ${n1(Number(st.need))} đánh giá mỗi ngày`);

  const known = [...recent, ...revs.map((r) => r.author)], by = new Map<string, any[]>();
  for (const c of claims) by.set(c.staff, [...(by.get(c.staff) || []), c]);
  L.push("", `👥 <b>Nhân viên báo: ${claims.length} khách</b>${g.hits ? ` · khách mở mã ${g.hits} lượt` : ""}`);
  const mark = (c: any) => (ownName(c.name, c.staff) ? "⚠️ trùng tên nhân viên" : c.st === "ok" ? "✅ đã duyệt" : c.st === "no" ? "❌ không duyệt" : known.some((a) => sameName(c.name, a)) ? "✅ có trên map" : "⏳ chưa thấy tên");
  for (const [staff, l] of [...by].sort((a, b) => b[1].length - a[1].length)) {
    L.push(`<b>${esc(staff)}</b>: ${l.length}`);
    for (const c of l) L.push(`  • ${esc(c.name)} · ${mark(c)}`);
  }

  L.push("", `💬 <b>Đánh giá mới đọc được: ${revs.length}</b>`);
  revs.slice(0, 30).forEach((r, i) => {
    const who = [...new Set(claims.filter((c) => sameName(c.name, r.author)).map((c) => c.staff))];
    L.push(`${i + 1}. ${r.stars && r.stars <= 3 ? "🔴 " : ""}<b>${esc(r.author)}</b> · ${r.stars ? r.stars + " sao" : "chưa rõ sao"} · ${dm(r.posted)}${who.length ? ` · ${esc(who.join(", "))} báo` : ""}`);
    const t = String(r.body || "").replace(/\s+/g, " ").trim(); L.push(t ? `   “${esc(t.length > 300 ? t.slice(0, 300).trimEnd() + "…" : t)}”` : "   (chỉ chấm sao, không viết)");
  });
  if (revs.length > 30) L.push(`… và ${revs.length - 30} đánh giá nữa.`);
  if (gain !== null && gain > revs.length) L.push(`Còn ${gain - revs.length} đánh giá mới chưa đọc được tên và nội dung.`);
  if (revs.some((r) => r.stars && r.stars <= 3)) L.push("🔴 Có đánh giá thấp, bạn nên trả lời sớm.");
  if (g.wait) L.push("", `Đang chờ bạn duyệt: <b>${g.wait}</b> khách. Bấm duyệt ở tin dưới, hoặc mở tool: ${appUrl}#today`);
  return L.join("\n");
}

// ---------- D156 Duyệt bằng nút ----------
// Ghi "Chị Hương", trên map là "Tử Đinh Hương": chỉ gợi ý để quản lý tự nhìn, không tính là khớp
const XUNG = new Set(["anh", "chi", "em", "co", "chu", "bac", "ong", "ba", "ban", "khach", "ten"]);
export function nearName(claim: string, author: string): boolean {
  const c = words(claim).filter((w) => !XUNG.has(w)), a = words(author);
  return !!c.length && c.join("").length >= 2 && c.every((w) => a.includes(w));
}
export const ASK_MAX = 15;   // số khách trong 1 tin, bấm xong tự hiện tiếp
// a = greview_ask(). Nút grm = khớp tên (được gom vào "Duyệt tất cả"), gro = duyệt lẻ, grx = không duyệt, gru = hoàn tác, gra = duyệt đúng các nút grm đang hiện
export function askMsg(a: any, did: { text: string; undo?: number } | null = null): { text: string; kb: any } | null {
  const wait: any[] = a?.wait || [], revs: any[] = a?.revs || [], done: string[] = a?.done || [];
  if (!wait.length && !did) return null;
  const undo = did?.undo ? [[{ text: "↩️ Hoàn tác", callback_data: `gru:${did.undo}` }]] : [], head = did ? [did.text, ""] : [];
  if (!wait.length) return { text: [...head, "✅ Hết khách chờ duyệt."].join("\n"), kb: { inline_keyboard: undo } };
  const L = [...head, `⭐ <b>Khách đánh giá Google chờ duyệt: ${wait.length}</b>`], rows: any[] = []; let match = 0;
  wait.slice(0, ASK_MAX).forEach((c, i) => {
    const hit = revs.filter((r) => sameName(c.name, r.author)), near = hit.length ? [] : revs.filter((r) => nearName(c.name, r.author)).slice(0, 2);
    const twice = hit.length > 0 && (done.some((n) => hit.some((r) => sameName(n, r.author))) || wait.some((o) => o.id !== c.id && hit.some((r) => sameName(o.name, r.author)))), own = ownName(c.name, c.staff) || hit.some((r) => ownName(r.author, c.staff));
    const good = hit.length === 1 && !twice && !own; if (good) match++;
    const r = hit[0], b = String(r?.body || "").replace(/\s+/g, " ").trim();
    L.push("", `${i + 1}. <b>${esc(c.name)}</b> · ${esc(c.staff)} báo ${dm(c.d)}`,
      own ? "⚠️ Trùng tên nhân viên, hỏi lại trước khi duyệt" : twice ? "⚠️ Đánh giá này có 2 lần báo, kiểm tra trùng" : hit.length > 1 ? `⚠️ Có ${hit.length} người cùng tên trên map` : r ? `✅ Khớp: ${esc(r.author)}${r.stars ? ` · ${r.stars} sao` : ""} · ${dm(r.posted)}` : near.length ? `❓ Gần giống: ${near.map((x) => esc(x.author)).join(", ")}` : "⏳ Chưa thấy tên trên map");
    if (good && b) L.push(`“${esc(b.length > 90 ? b.slice(0, 90).trimEnd() + "…" : b)}”`);
    rows.push([{ text: `✅ ${i + 1}. ${[...String(c.name)].slice(0, 22).join("")}`, callback_data: `${good ? "grm" : "gro"}:${c.id}` }, { text: `❌ ${i + 1}`, callback_data: `grx:${c.id}` }]);
  });
  if (wait.length > ASK_MAX) L.push("", `Còn ${wait.length - ASK_MAX} khách nữa, duyệt xong phần này sẽ hiện tiếp.`);
  return { text: L.join("\n"), kb: { inline_keyboard: [...undo, ...(match > 1 ? [[{ text: `✅ Duyệt cả ${match} khách khớp tên`, callback_data: "gra:0" }]] : []), ...rows] } };
}
// "Duyệt cả" chỉ lấy đúng các khách đang hiện trong tin, khách mới báo sau đó không bị duyệt lây
export const matchedIds = (markup: any): number[] => (markup?.inline_keyboard || []).flat().map((b: any) => String(b?.callback_data || "").match(/^grm:(\d+)$/)?.[1]).filter(Boolean).map(Number);
export const isAsk = (t: string) => /^\/duyet\b/i.test(t) || /^duyet( khach)?( danh gia)?( google)?$/.test(words(t).join(" "));

// Chỉ gửi tới tin nhắn riêng: id nhóm của Telegram luôn là số âm
export const privateChats = (cfg: Record<string, any>) => (Array.isArray(cfg.NOTIFY_CHAT_IDS) ? cfg.NOTIFY_CHAT_IDS.map(String) : []).filter((x: string) => /^\d+$/.test(x));
export function grWait(g: any, today: string, hm: string, time: string): boolean {
  const min = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  return !!g?.on && g.map?.d !== today && min(hm) < min(time) + GR_WAIT_MIN;
}
