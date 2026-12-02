import { parseLineCommand } from "./core.mjs";

const ID = /^[\w-]{1,80}$/;
const USER = /^U[0-9a-f]{32}$/i;
export const isLineAuthor = value => typeof value === "string" && USER.test(value);

export function digestEvent(event, now = Date.now()) {
  const time = event?.timestamp;
  if (!Number.isFinite(time) || time < now - 35 * 86400000 || time > now + 300000) return null;
  if (event.type === "unsend" && typeof event.unsend?.messageId === "string" && ID.test(event.unsend.messageId)) {
    return { id: event.unsend.messageId, author: null, time: new Date(time).toISOString(), text: null };
  }
  const message = event.message;
  if (event.type !== "message" || message?.type !== "text" || typeof message.id !== "string" || !ID.test(message.id)) return null;
  const text = typeof message.text === "string" ? message.text.trim() : "";
  if (!text || /^\//.test(text) || parseLineCommand(text)) return null;
  const user = event.source?.userId;
  return { id: message.id, author: isLineAuthor(user) ? user : null, time: new Date(time).toISOString(), text: text.slice(0, 2000) };
}

const normalize = text => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");
const CLEAN = [
  [/https?:\/\/\S+/gi, "[link]"],
  [/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi, "[email]"],
  [/(?:\+?\d[ .-]?){8,}\d/g, "[dãy số]"],
];

export function digestHighlights(sample) {
  const groups = [
    { title: "Vướng mắc / cần phản hồi", match: /\b(chua|loi|khong duoc|khong thay|vuong|qua han|ho tro|cho hoi)\b|\?/, items: [] },
    { title: "Việc đã chốt / kết quả", match: /\b(da xong|da hoan thanh|da gui|da nop|da dang|da xu ly|da chot|dong y|ket qua)\b/, items: [] },
    { title: "Việc cần làm / mốc hạn", match: /\b(nho|can|giao|phai|truoc|han|deadline|ke hoach|trien khai|bao cao)\b/, items: [] },
    { title: "Trao đổi nổi bật", match: /.*/, items: [] },
  ];
  const seen = new Set();
  for (const row of sample) {
    let text = String(row.text || "").replace(/\s+/g, " ").trim();
    for (const [pattern, replacement] of CLEAN) text = text.replace(pattern, replacement);
    const key = normalize(text).replace(/[^a-z0-9 ]/g, "");
    if (key.length < 12 || seen.has(key)) continue;
    seen.add(key);
    const group = groups.find(g => g.match.test(key + (text.includes("?") ? "?" : "")));
    if (group.items.length < 5) group.items.push({ day: row.day, text: text.length > 230 ? text.slice(0, 229) + "…" : text });
  }
  return groups.filter(group => group.items.length).map(({ title, items }) => ({ title, items }));
}
