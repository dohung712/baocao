// Edge Function "tasks": phục vụ CV → 📋 Việc và Bảng việc (D12)
//  • summarize:    AI (Gemini) tóm tắt nội dung dán vào + ảnh/PDF đính kèm thành ý chính            (quản lý)
//  • upload:       tải file lên thư mục Google Drive qua Apps Script (giữ mã bí mật ở máy chủ)       (quản lý)
//  • delete:       chuyển file Drive vào thùng rác khi xoá việc                                      (quản lý)
//  • job_upload:   NV nộp ảnh việc → <thư mục ảnh>/<Mã - Tên NV>/<Hạng mục>/<ngày giờ>_<việc>_n.jpg  (NV của việc / quản lý)
//  • shift_latest: lấy file lịch ca mới nhất trong thư mục Drive của tool sắp ca                      (quản lý)
//  • shift_put:    D17 lưu file lịch ca .xlsx đã duyệt (🤖 Xếp ca) vào thư mục lịch ca                 (quản lý)
//  • ql_upload / ql_delete / ql_links_sync: D44 🗂️ Công việc — file + danh sách link của QL vào Drive "Tool Báo Cáo / Công việc"  (quản lý)
//  • xepca_rules:  D17c rule xếp ca bằng chữ → AI → bản xem trước cấu hình (chưa lưu)                  (quản lý)
import { json, CORS, rest, member, gemini, vnParts, URL_BASE, KEY } from "../_shared/common.ts";
import { SCHEMA, systemPrompt, toFields } from "./prompt.ts";
import { driveVersion, drive, photoDriveReady } from "../_shared/drive.ts";
import { qlPostsSync } from "../_shared/qlpost.ts";
import { shotGate } from "../_shared/shotgate.ts";
import { rtSync } from "../_shared/rtask.ts";
import { xepcaRules } from "./xepca-rules.ts";

const secret = async (k: string) => (await rest("private_settings?select=value&key=eq." + k))[0]?.value as string | undefined;
const setting = async (k: string) => (await rest("settings?select=value&key=eq." + k))[0]?.value;

const OLD_SCRIPT = "Apps Script trên Google Drive còn bản cũ: chủ quản cập nhật bản 2 (supabase/apps-script/drive-upload.gs) rồi thử lại.";
// ---------- D44 🗂️ Công việc (QL) ----------
const qlPath = async () => { const p = await setting("QL_WORK_PATH"); return Array.isArray(p) && p.length ? p.map(String) : ["Tool Báo Cáo", "Công việc"]; };
const escH = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
async function saveSet(key: string, value: unknown, by: string) {
  await rest("settings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ key, value, updated_by: by, updated_at: new Date().toISOString() }) });
}
// Ghi danh sách link thành "Link công việc.html" trong thư mục Drive (tải bản mới rồi bỏ bản cũ vào thùng rác)
async function qlLinksSync(by: string) {
  const links: any[] = await rest("ql_links?select=grp,title,url,note&order=grp,sort,id");
  const groups = new Map<string, any[]>(); for (const l of links) groups.set(l.grp || "Chung", [...(groups.get(l.grp || "Chung") || []), l]);
  const vn = vnParts();
  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Link công việc</title>
<style>body{font-family:system-ui,Arial,sans-serif;max-width:760px;margin:24px auto;padding:0 16px;color:#1f2937}h1{font-size:22px}h2{font-size:16px;margin:22px 0 8px;color:#2563eb}li{margin:6px 0}a{color:#1d4ed8}small{color:#6b7280}</style></head><body>
<h1>🔗 Link công việc</h1><small>Cập nhật ${vn.hm} ${vn.date.split("-").reverse().join("/")} từ tool Thi đua (trang 🗂️ Công việc) · ${links.length} link</small>
${[...groups.entries()].map(([g, l]) => `<h2>${escH(g)}</h2><ul>${l.map((x) => `<li><a href="${escH(x.url)}" target="_blank" rel="noopener">${escH(x.title)}</a>${x.note ? ` <small>— ${escH(x.note)}</small>` : ""}</li>`).join("")}</ul>`).join("")}
</body></html>`;
  const data = btoa(Array.from(new TextEncoder().encode(html), (b) => String.fromCharCode(b)).join(""));
  const f = await drive({ action: "upload", path: await qlPath(), name: "Link công việc.html", mime: "text/html", data });
  const old = await setting("QL_LINKS_FILE");
  if (old?.id && old.id !== f.id) await drive({ action: "delete", ids: [String(old.id)] }).catch(() => {});
  await saveSet("QL_LINKS_FILE", { id: f.id, url: f.url, at: new Date().toISOString(), n: links.length }, by);
  const folder = (f.folders || []).at(-1);
  if (folder?.url) await saveSet("QL_WORK_FOLDER", { id: folder.id, url: folder.url }, by);
  return { id: f.id, url: f.url, n: links.length, folder: folder?.url || "" };
}
const cleanName = (s: string) => s.replace(/[\\/:*?"<>|#\n\r\t]+/g, " ").replace(/\s+/g, " ").trim();

async function summarize(text: string, files: { mime: string; data: string }[]) {
  const key = await secret("GEMINI_API_KEY");
  if (!key) throw new Error("Chưa cài khoá AI (Quản lý → Cài đặt → Trợ lý AI).");
  const parts: any[] = [{ text: "NỘI DUNG CÔNG VIỆC / THÔNG BÁO CẦN TÓM TẮT:\n\n" + (text || "(xem file đính kèm)") }];
  for (const f of files.slice(0, 4)) if (/^(image\/|application\/pdf)/.test(f.mime) && f.data.length < 14_000_000) parts.push({ inline_data: { mime_type: f.mime, data: f.data } });
  const today = new Date().toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
  const out = await gemini(key, { systemInstruction: { parts: [{ text: systemPrompt(today) }] }, contents: [{ role: "user", parts }],
    generationConfig: { temperature: 0.1, maxOutputTokens: 2500, responseMimeType: "application/json", responseSchema: SCHEMA } });
  try { return toFields(JSON.parse(out)); }
  catch { return { title: "", summary: out, notes: "", deadline: null, repeat: "none", long_term: false, repeat_reason: "" }; }
}

// NV nộp ảnh cho 1 việc: kiểm tra quyền, dựng đường dẫn thư mục, tải lên, nhớ thư mục của NV
async function jobUpload(m: { role: string; staff_id: string | null; stores: string[] }, body: any) {
  const id = Number(body.job_id), idx = Math.max(1, Math.min(10, Number(body.idx) || 1)), data = String(body.data || "");
  if (!id) throw new Error("Thiếu mã việc.");
  if (!data || data.length > 14_000_000) throw new Error("Ảnh trống hoặc quá lớn.");
  const job = (await rest(`jobs?select=id,staff_id,title,type_id,status,template_id&id=eq.${id}`))[0];
  if (!job) throw new Error("Không tìm thấy việc.");
  const st = (await rest(`staff?select=id,name,dept&id=eq.${encodeURIComponent(job.staff_id)}`))[0];
  if (!st) throw new Error("Không tìm thấy nhân viên.");
  if (m.role === "employee" && m.staff_id !== job.staff_id) throw new Error("Đây không phải việc của bạn.");
  if (m.role === "manager" && !(m.stores || []).includes(st.dept)) throw new Error("Ngoài phạm vi của bạn.");
  if (job.status === "missed") throw new Error("Việc đã bỏ lỡ, nhờ quản lý mở lại.");
  // D178 việc "Kiểm ảnh": ảnh sai thì không cho nộp. Quản lý nộp hộ thì không kiểm (lối thoát khi AI nhận nhầm)
  if (job.template_id && m.staff_id === job.staff_id) {
    const want = String((await rest(`job_templates?select=rule&id=eq.${job.template_id}`))[0]?.rule?.verify || "");
    if (want) { const g = await shotGate(job, want, data, String(body.h || "")); if (!g.ok) throw new Error(`${g.why} Chọn ảnh khác rồi nộp lại.`); }
  }
  const type = job.type_id ? (await rest(`job_types?select=name&id=eq.${job.type_id}`))[0]?.name : "";
  const base = await setting("JOB_DRIVE_PATH");
  const path = [...(Array.isArray(base) ? base.map(String) : ["Tool Báo Cáo", "01 - Ảnh minh chứng công việc"]), cleanName(`${st.id} - ${st.name}`), cleanName(type || "Việc khác")];
  const now = vnParts();
  const name = `${now.date}_${now.hm.replace(":", "h")}_${cleanName(job.title).slice(0, 60)}_${idx}.jpg`;
  // D107: NV không bao giờ bị chặn nộp ảnh vì Drive — mọi lỗi Drive (kể cả nghi script bản cũ) → lưu tạm Supabase, đêm tự chuyển về Drive (D106)
  if ((await driveVersion()) < 2) return await sbUpload(st.id, name, data, OLD_SCRIPT);
  let f: any;
  try { f = await drive({ action: "upload", path, name, mime: "image/jpeg", data }, "photo"); }   // D105: kho ảnh riêng nếu đã nối
  catch (e) { return await sbUpload(st.id, name, data, String((e as Error)?.message || e)); }   // D102: Drive lỗi / hết hạn mức → lưu tạm Supabase, NV vẫn nộp được
  if (!f.version || !Array.isArray(f.folders)) {   // Apps Script bản cũ bỏ qua path → file rơi vào thư mục gốc: dọn đi rồi lưu tạm
    if (f.id) await drive({ action: "delete", ids: [f.id] }, "photo").catch(() => {});
    return await sbUpload(st.id, name, data, OLD_SCRIPT);
  }
  const folder = f.folders[f.folders.length - 2];   // thư mục "<Mã - Tên NV>"
  if (folder?.id) await rest("job_folders?on_conflict=staff_id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ staff_id: st.id, folder_id: folder.id, folder_url: folder.url || "", updated_at: new Date().toISOString() }) }).catch(() => {});
  return { id: f.id, url: f.url, name: f.name, size: f.size };
}

// D102 dự phòng: Google Drive (Apps Script) lỗi / "Limit Exceeded" → ảnh lưu bucket thidua-v2/jobs/… + link ký 1 năm; id "sb:<path>"
async function sbUpload(staffId: string, name: string, data: string, why: string) {
  const bin = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  const p = `jobs/${String(staffId).replace(/[^\w-]/g, "_")}/${vnParts().date}/${crypto.randomUUID().slice(0, 8)}_${name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐ]/g, "d").replace(/[^\w.-]+/g, "_")}`;   // key Storage chỉ nhận ASCII
  const key = p.split("/").map(encodeURIComponent).join("/");
  const h = { apikey: KEY, Authorization: "Bearer " + KEY };
  const up = await fetch(`${URL_BASE}/storage/v1/object/thidua-v2/${key}`, { method: "POST", headers: { ...h, "Content-Type": "image/jpeg", "x-upsert": "true" }, body: bin });
  if (!up.ok) throw new Error("Drive lỗi (" + why + ") và lưu dự phòng cũng lỗi: " + (await up.text()).slice(0, 120));
  const sg = await fetch(`${URL_BASE}/storage/v1/object/sign/thidua-v2/${key}`, { method: "POST", headers: { ...h, "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 60 * 60 * 24 * 365 }) });
  const sj: any = await sg.json().catch(() => ({}));
  const url = sj.signedURL ? `${URL_BASE}/storage/v1${sj.signedURL}` : "";
  console.log("job_upload fallback", staffId, why);
  return { id: "sb:" + p, url, name, size: bin.length, sb: 1 };
}

// D104 📥 dọn ảnh: chủ quản xoá ảnh minh chứng của việc ĐÃ NỘP trong [from, to] (ngày VN). Drive → thùng rác; ảnh "sb:" → xoá khỏi bucket.
// Xoá ảnh trước, xoá được mới làm rỗng jobs.photos (lỗi giữa chừng thì việc chưa dọn vẫn giữ nguyên ảnh).
async function jobPurge(m: { role: string; email: string }, body: any) {
  if (m.role !== "owner") throw new Error("Chỉ chủ quản xoá được ảnh.");
  const d = (x: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x)) ? String(x) : "");
  const from = d(body.from), to = d(body.to);
  if (!from || !to || from > to) throw new Error("Khoảng ngày không hợp lệ.");
  const toNext = new Date(Date.parse(to + "T00:00:00Z") + 864e5).toISOString().slice(0, 10);
  const rows: any[] = await rest(`jobs?select=id,photos&status=eq.done&done_at=gte.${from}T00:00:00%2B07:00&done_at=lt.${toNext}T00:00:00%2B07:00&photos_purged_at=is.null&order=id&limit=400`);
  const list = rows.filter((r) => Array.isArray(r.photos) && r.photos.length);
  let nJobs = 0, nPh = 0, fail = "";
  for (let i = 0; i < list.length; i += 20) {
    const part = list.slice(i, i + 20);
    const ids = part.flatMap((r) => r.photos.map((p: any) => String(p?.id || "")));
    const dIds = ids.filter((x) => /^[\w-]{10,}$/.test(x)), sIds = ids.filter((x) => x.startsWith("sb:")).map((x) => x.slice(3));
    try {
      const alt = await photoDriveReady();   // D105: ảnh cũ ở Drive chính, ảnh mới ở kho ảnh riêng → xoá ở cả 2 (file không thuộc kho nào thì kho đó bỏ qua)
      for (let k = 0; k < dIds.length; k += 100) {
        await drive({ action: "delete", ids: dIds.slice(k, k + 100) });
        if (alt) await drive({ action: "delete", ids: dIds.slice(k, k + 100) }, "photo");
      }
      if (sIds.length) {
        const r = await fetch(`${URL_BASE}/storage/v1/object/thidua-v2`, { method: "DELETE", headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: sIds }) });
        if (!r.ok) throw new Error("Kho dự phòng: " + (await r.text()).slice(0, 120));
      }
    } catch (e) { fail = String((e as Error)?.message || e); break; }
    for (const r of part) {
      await rest(`jobs?id=eq.${r.id}`, { method: "PATCH", body: JSON.stringify({ photos: [], photos_purged_at: new Date().toISOString(), photos_purged_n: r.photos.length }) });
      nJobs++; nPh += r.photos.length;
    }
  }
  await rest("audit_log", { method: "POST", body: JSON.stringify({ actor: m.email, action: "JOB_PHOTO_PURGE", target: `${from}..${to}`, details: { jobs: nJobs, photos: nPh, fail } }) }).catch(() => {});
  return { jobs: nJobs, photos: nPh, more: rows.length >= 400 || (!!fail && nJobs < list.length), fail };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const m = await member(req);
    const body = await req.json().catch(() => ({}));
    if (body.mode === "job_upload") return json({ status: "success", file: await jobUpload(m, body) });
    if (!["owner", "manager"].includes(m.role)) throw new Error("Chỉ quản lý / trưởng ca dùng được chức năng này.");
    if (body.mode === "summarize") return json({ status: "success", ...(await summarize(String(body.text || "").slice(0, 20000), Array.isArray(body.files) ? body.files : [])) });
    if (body.mode === "upload") {
      const name = String(body.name || "file").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 150), mime = String(body.mime || "application/octet-stream"), data = String(body.data || "");
      if (!data || data.length > 14_000_000) throw new Error("File trống hoặc quá lớn (tối đa ~10MB).");
      const f = await drive({ action: "upload", name, mime, data, sub: String(body.sub || "").slice(0, 60) });
      return json({ status: "success", file: { id: f.id, name: f.name, mime, url: f.url, size: f.size } });
    }
    if (body.mode === "ql_upload") {   // D44: ảnh / file QL dán lên → Drive "Tool Báo Cáo / Công việc" + ghi ql_files
      if ((await driveVersion()) < 2) throw new Error(OLD_SCRIPT);
      const name = String(body.name || "file").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 150), mime = String(body.mime || "application/octet-stream"), data = String(body.data || "");
      if (!data || data.length > 14_000_000) throw new Error("File trống hoặc quá lớn (tối đa ~10MB).");
      const f = await drive({ action: "upload", path: await qlPath(), name, mime, data });
      const folder = (f.folders || []).at(-1);
      if (folder?.url && !(await setting("QL_WORK_FOLDER"))?.url) await saveSet("QL_WORK_FOLDER", { id: folder.id, url: folder.url }, m.email);
      const row = (await rest("ql_files", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ file_id: f.id, name: f.name || name, mime, size: f.size || null, url: f.url, note: String(body.note || "").slice(0, 300), created_by: m.email }) }))[0];
      return json({ status: "success", file: row, folder: folder?.url || "" });
    }
    if (body.mode === "ql_delete") {
      const id = Number(body.id) || 0;
      const row = (await rest(`ql_files?select=id,file_id&id=eq.${id}`))[0];
      if (!row) throw new Error("Không tìm thấy file.");
      await drive({ action: "delete", ids: [row.file_id] }).catch(() => {});
      await rest(`ql_files?id=eq.${id}`, { method: "DELETE" });
      return json({ status: "success" });
    }
    if (body.mode === "ql_links_sync") return json({ status: "success", ...(await qlLinksSync(m.email)) });
    if (body.mode === "ql_posts_sync") return json({ status: "success", ...(await qlPostsSync(m.email)) });
    if (body.mode === "job_purge") return json({ status: "success", ...(await jobPurge(m, body)) });   // D104 dọn ảnh việc đã nộp
    if (body.mode === "delete") {
      const ids = (Array.isArray(body.ids) ? body.ids : []).map(String).filter((x: string) => /^[\w-]{10,}$/.test(x)).slice(0, 20);
      if (ids.length) await drive({ action: "delete", ids });
      return json({ status: "success" });
    }
    if (body.mode === "shift_latest") {
      if ((await driveVersion()) < 2) throw new Error(OLD_SCRIPT);
      const p = await setting("SHIFT_DRIVE_PATH");
      const r = await drive({ action: "latest", path: Array.isArray(p) ? p.map(String) : ["Tool Báo Cáo", "02 - Lịch ca làm việc"] });
      if (!r.version) throw new Error(OLD_SCRIPT);
      return json({ status: "success", file: r.file || null, data: r.data || "", folder: r.folder || null });
    }
    if (body.mode === "shift_put") {   // D17 🤖 Xếp ca: lưu file .xlsx đã duyệt vào thư mục lịch ca (cùng chỗ tool tự đọc)
      const data = String(body.data || ""), name = cleanName(String(body.name || "")).slice(0, 150);
      if (!data || data.length > 5_000_000 || !/\.xlsx$/i.test(name)) throw new Error("File lịch ca không hợp lệ.");
      if ((await driveVersion()) < 2) throw new Error(OLD_SCRIPT);
      const p = await setting("SHIFT_DRIVE_PATH");
      const f = await drive({ action: "upload", path: Array.isArray(p) ? p.map(String) : ["Tool Báo Cáo", "02 - Lịch ca làm việc"], name,
        mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", data });
      if (!f.version || !Array.isArray(f.folders)) { if (f.id) await drive({ action: "delete", ids: [f.id] }).catch(() => {}); throw new Error(OLD_SCRIPT); }
      return json({ status: "success", file: { id: f.id, name: f.name, url: f.url, updated: f.updated || "" } });
    }
    if (body.mode === "xepca_rules") {   // D17c: rule xếp ca bằng chữ → AI → bản xem trước cấu hình (chưa lưu)
      const key = await secret("GEMINI_API_KEY");
      if (!key) throw new Error("Chưa cài khoá AI (Quản lý → Cài đặt → Trợ lý AI).");
      const text = String(body.text || "").trim().slice(0, 4000);
      if (!text) throw new Error("Chưa nhập rule.");
      const cfg = (await setting("XEPCA_CFG")) || {}, slots = (await setting("SHIFT_SLOTS")) || [];
      const staff = await rest("staff?select=id,name&hidden=eq.false");
      return json({ status: "success", ...(await xepcaRules(key, text, cfg, staff, Array.isArray(slots) ? slots : [])) });
    }
    if (body.mode === "status") return json({ status: "success", drive: !!(await secret("DRIVE_UPLOAD_URL")), ai: !!(await secret("GEMINI_API_KEY")) });
    // D13 việc lặp lại: lưu link trang tính (QL dán link) · đọc trang tính + giao việc hôm nay ngay
    if (body.mode === "rt_link") {
      const id = String(body.sheet || "").match(/[-\w]{25,}/)?.[0];
      if (!id) throw new Error("Link trang tính không hợp lệ (dán link docs.google.com/spreadsheets/d/…).");
      await rest("settings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ key: "RT_SHEET_ID", value: id, updated_by: m.email, updated_at: new Date().toISOString() }) });
      return json({ status: "success", ...(await rtSync(m.email)) });
    }
    if (body.mode === "rt_sync") return json({ status: "success", ...(await rtSync(m.email)) });
    throw new Error("Chế độ không hợp lệ.");
  } catch (e) {
    return json({ status: "error", message: (e as Error).message || "Lỗi" });
  }
});
