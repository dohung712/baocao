// D178 Việc bắt buộc đúng ảnh (rule.verify, lấy từ "Kiểm ảnh: …" ở cột Chi tiết xác nhận): ảnh sai thì không cho nộp.
//   1. Ảnh giống hệt ảnh đã nộp cho việc khác cùng loại thì chặn, không cần AI.
//   2. AI xem ảnh: phải là ảnh chụp màn hình và đúng nội dung đã mô tả. Chỉ chặn khi AI nói rõ là sai; AI lỗi hoặc không chắc thì cho nộp, ghi lại để quản lý biết.
import { rest, gemini } from "./common.ts";
import { SHOT_HINTS_DEFAULT } from "./shotai.ts";
import { shotPrompt, shotVerdict } from "./shotrule.ts";

export async function shotGate(job: { id: number; template_id: number; title: string }, want: string, data: string, h: string) {
  if (/^[0-9a-f]{16}$/.test(h)) {
    const same: any[] = await rest(`jobs?select=id&template_id=eq.${job.template_id}&id=neq.${job.id}&status=eq.done&photos=cs.${encodeURIComponent(JSON.stringify([{ h }]))}&limit=1`).catch(() => []);
    if (same.length) throw new Error("Ảnh này đã nộp rồi. Chụp màn hình báo cáo mới của hôm nay rồi nộp lại.");
  }
  let note = "";
  try {
    const key = (await rest("private_settings?select=value&key=eq.GEMINI_API_KEY"))[0]?.value;
    if (!key) throw new Error("chưa cài khoá AI");
    const set = (await rest("settings?select=value&key=eq.SHOT_AI_HINTS"))[0]?.value, hints = Array.isArray(set) && set.length ? set.map(String) : SHOT_HINTS_DEFAULT;
    const out = await gemini(key, { contents: [{ role: "user", parts: [{ text: shotPrompt(job.title, want, hints) }, { inline_data: { mime_type: "image/jpeg", data } }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 800, responseMimeType: "application/json" } }, "bulk", Date.now() + 40000);
    const v = shotVerdict(out); note = v.note;
    if (!v.ok) return { ok: false, why: v.why };
  } catch (e) { note = "chưa kiểm được ảnh: " + String((e as Error).message).slice(0, 120); }
  await rest(`jobs?id=eq.${job.id}`, { method: "PATCH", body: JSON.stringify({ ai_at: new Date().toISOString(), ai_note: note.slice(0, 300) }) }).catch(() => {});
  return { ok: true, why: "" };
}
