// D106 Ảnh dự phòng Supabase → Google Drive.
// NV nộp ảnh luôn lên Drive trước; Drive lỗi thì ảnh lưu tạm Supabase (id "sb:<path>", D102). Mỗi lượt tick:
//   • chuyển tối đa SB_BACK_BATCH ảnh "sb:" lên Drive (đúng thư mục NV / hạng mục), thay vào jobs.photos, rồi xoá khỏi Supabase;
//     Drive vẫn lỗi → nghỉ 30 phút (setting SB_BACK_PAUSE) rồi thử lại.
//   • kho dự phòng ≥ SB_ALERT_MB (500 MB) → báo chủ quản ở 🔵 Cần biết (mỗi tuần 1 lần khi còn vượt).
import { rest, rpc, vnParts, addDays, URL_BASE, KEY } from "./common.ts";
import { drive } from "./drive.ts";

const H = { apikey: KEY, Authorization: "Bearer " + KEY };
const clean = (s: string) => String(s || "").replace(/[\\/:*?"<>|#\n\r\t]+/g, " ").replace(/\s+/g, " ").trim();
const setSetting = (key: string, value: unknown) => rest("settings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
  body: JSON.stringify({ key, value, updated_by: "tu-dong", updated_at: new Date().toISOString() }) });
function b64(buf: Uint8Array) { let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(s); }
const objUrl = (p: string) => `${URL_BASE}/storage/v1/object/thidua-v2/${p.split("/").map(encodeURIComponent).join("/")}`;

export async function sbBack(cfg: Record<string, any>) {
  const out: Record<string, unknown> = {};
  // 1) báo dung lượng
  const bytes = Number(await rpc("sb_bucket_bytes").catch(() => 0)) || 0, mb = Math.round(bytes / 1048576);
  const lim = Number(cfg.SB_ALERT_MB) || 500;
  if (mb >= lim) {
    const vn = vnParts(), d = new Date(vn.date + "T00:00:00Z"), mon = addDays(vn.date, -((d.getUTCDay() + 6) % 7));
    await rest("agent_items?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify({
      key: `sbsize:${mon}`, kind: "sys", needs_decision: false, urgent: true,
      title: `💾 Kho ảnh dự phòng Supabase đã dùng ${mb} MB (ngưỡng ${lim} MB, gói miễn phí 1 GB)`,
      detail: `Ảnh dự phòng là ảnh NV nộp lúc Google Drive lỗi; tool tự chuyển dần lên Drive khi Drive chạy lại. Còn nhiều tức là Drive đang lỗi / đầy: kiểm tra Drive, hoặc dùng 📋 Giao việc → 📊 Theo dõi → 📥 Tải về & dọn ảnh để xoá ảnh cũ.` }) }).catch(() => {});
    out.mb = mb;
  }
  // 2) chuyển ảnh về Drive
  if (cfg.SB_BACK_ON === false) return Object.keys(out).length ? out : null;
  if (cfg.SB_BACK_PAUSE && Date.parse(String(cfg.SB_BACK_PAUSE)) > Date.now()) return Object.keys(out).length ? out : null;
  // Chỉ chuyển ban đêm (SB_BACK_FROM 22:30 → SB_BACK_TO 06:30): Apps Script có hạn mức ghi Drive mỗi ngày ("Limit Exceeded: Drive") → ban ngày để dành cho NV nộp ảnh
  const hm = vnParts().hm, from = String(cfg.SB_BACK_FROM || "22:30"), to = String(cfg.SB_BACK_TO || "06:30");
  if (!(hm >= from || hm < to)) return Object.keys(out).length ? out : null;
  const ids: any[] = await rpc("sb_photo_jobs", { p_limit: 10 });
  if (!ids?.length) return Object.keys(out).length ? out : null;
  const jobs: any[] = await rest(`jobs?select=id,staff_id,title,type_id,photos,done_at,created_at&id=in.(${ids.map((x) => x.id).join(",")})`);
  const base = Array.isArray(cfg.JOB_DRIVE_PATH) ? cfg.JOB_DRIVE_PATH.map(String) : ["Tool Báo Cáo", "01 - Ảnh minh chứng công việc"];
  const staff = new Map<string, string>((await rest(`staff?select=id,name&id=in.(${[...new Set(jobs.map((j) => j.staff_id))].map((s) => `"${s}"`).join(",")})`)).map((s: any) => [s.id, s.name]));
  const tids = [...new Set(jobs.map((j) => j.type_id).filter(Boolean))];
  const types = new Map<number, string>(tids.length ? (await rest(`job_types?select=id,name&id=in.(${tids.join(",")})`)).map((t: any) => [t.id, t.name]) : []);
  let moved = 0, budget = Number(cfg.SB_BACK_BATCH) || 8;
  for (const j of jobs) {
    if (budget <= 0) break;
    const path = [...base, clean(`${j.staff_id} - ${staff.get(j.staff_id) || ""}`), clean(types.get(j.type_id) || "Việc khác")];
    const rep = new Map<string, any>();
    for (const p of (j.photos || []) as any[]) {
      const id = String(p?.id || "");
      if (!id.startsWith("sb:") || budget <= 0) continue;
      budget--;
      const r = await fetch(objUrl(id.slice(3)), { headers: H });
      if (r.status === 404 || r.status === 400) { rep.set(id, { ...p, id: "gone:" + id.slice(3), gone: 1 }); continue; }   // file đã mất → đánh dấu để khỏi lặp lại mãi
      if (!r.ok) throw new Error("Không đọc được ảnh dự phòng: HTTP " + r.status);
      const data = b64(new Uint8Array(await r.arrayBuffer()));
      const name = clean(String(p.name || id.split("/").pop() || "anh.jpg")).slice(0, 150);
      let f: any;
      try { f = await drive({ action: "upload", path, name, mime: "image/jpeg", data }); }
      catch (e) {   // Drive vẫn lỗi → nghỉ 30 phút
        await setSetting("SB_BACK_PAUSE", new Date(Date.now() + 30 * 60e3).toISOString()).catch(() => {});
        out.paused = String((e as Error)?.message || e).slice(0, 160);
        budget = 0; break;
      }
      if (!f?.id) continue;
      rep.set(id, { ...p, id: f.id, url: f.url, name: f.name || name, size: f.size ?? p.size, sb: undefined, from_sb: 1 });
    }
    const done = [...rep.entries()].filter(([, v]) => v);
    if (!done.length) continue;
    // đọc lại ngay trước khi ghi (phòng QL / NV vừa sửa ảnh)
    const cur = (await rest(`jobs?select=photos,photos_purged_at&id=eq.${j.id}`))[0];
    if (!cur || cur.photos_purged_at || !Array.isArray(cur.photos)) continue;
    const photos = cur.photos.map((p: any) => (rep.get(String(p?.id || "")) ? JSON.parse(JSON.stringify(rep.get(String(p.id)))) : p));
    await rest(`jobs?id=eq.${j.id}`, { method: "PATCH", body: JSON.stringify({ photos }) });
    const keys = done.map(([id]) => id.slice(3));
    await fetch(`${URL_BASE}/storage/v1/object/thidua-v2`, { method: "DELETE", headers: { ...H, "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: keys }) }).catch(() => {});
    moved += done.length;
  }
  if (moved) { out.moved = moved; if (cfg.SB_BACK_PAUSE) await setSetting("SB_BACK_PAUSE", null).catch(() => {}); }
  return Object.keys(out).length ? out : null;
}
