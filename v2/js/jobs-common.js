// D12 Bảng việc — dùng chung cho trang Hôm nay (NV) và Giao việc (QL):
// đọc giờ VN, trạng thái việc, thẻ việc, hộp nộp việc (chụp / chọn ảnh → nén → Google Drive → job_submit), hộp chi tiết cho QL.
import { $, $$, esc, toast, modal, confirmBox, dm, dow, vnToday, addDays, shortName } from "./ui.js";
import { sb, S, rpc, callFn, errMsg, staffById, isManager, setting } from "./store.js";
import { compress } from "./photos.js";

const fmtVN = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export function vnAt(iso) { const p = Object.fromEntries(fmtVN.formatToParts(new Date(iso)).map((x) => [x.type, x.value])); return { date: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}` }; }
export const whenTxt = (iso, today = vnToday()) => { const p = vnAt(iso); return p.date === today ? p.hm : `${p.hm} ${dow(p.date)} ${dm(p.date)}`; };
export const minsTxt = (n) => n >= 1440 ? `${Math.floor(n / 1440)} ngày${Math.floor((n % 1440) / 60) ? " " + Math.floor((n % 1440) / 60) + " giờ" : ""}` : n >= 60 ? `${Math.floor(n / 60)} giờ${n % 60 ? " " + (n % 60) + " phút" : ""}` : `${n} phút`;
export const nPhotos = (j) => (Array.isArray(j.photos) && j.photos.length ? j.photos.length : Number(j.photos_purged_n) || 0);   // D104: anh da xoa van tinh so luong
export const thumb = (f, w = 400) => String(f.id || "").startsWith("sb:") ? f.url : `https://drive.google.com/thumbnail?id=${encodeURIComponent(f.id)}&sz=w${w}`;   // D102 ảnh dự phòng Supabase

// Trạng thái hiển thị: done · late (nộp trễ) · missed · over (quá hạn chưa nộp) · soon (≤ 2 giờ) · todo
export function stateOf(j, now = Date.now()) {
  if (j.status === "done") return Number(j.late_min) > 0 ? "late" : "done";
  if (j.status === "missed") return "missed";
  const t = Date.parse(j.due_at);
  return t < now ? "over" : t - now <= 2 * 3600e3 ? "soon" : "todo";
}
// 30/11/2026 thống kê QL: việc được duyệt DỜI LỊCH / MIỄN không tính là "đã nộp" — trạng thái riêng ↔ Dời lịch · 🆓 Được miễn
export const xState = (j, now = Date.now()) => (j.excused ? (/dời/i.test(j.note || "") ? "moved" : "excused") : stateOf(j, now));
export const STATE = {
  moved: ["↔", "Dời lịch", "info"], excused: ["🆓", "Được miễn", "mute"],
  done: ["✅", "Đã nộp", "ok"], late: ["⏰", "Nộp trễ", "warn"], missed: ["❌", "Bỏ lỡ", "bad"], over: ["⚠️", "Quá hạn", "bad"], soon: ["⏳", "Sắp tới hạn", "warn"], todo: ["⏳", "Chưa nộp", "mute"],
};

// D149: chưa tới giờ mở thì ghi "Chưa mở", đừng ghi "Chưa nộp"
export const LOCKED = ["🔒", "Chưa mở", "mute"], isLocked = (j) => j.status === "todo" && !!j.start_at && Date.parse(j.start_at) > Date.now();

let typesP = null;
export function loadTypes(force = false) {
  if (force) typesP = null;
  typesP ||= Promise.all([
    sb.from("job_types").select("*").order("sort").order("id"),
    sb.from("job_templates").select("id,rule,title,active").order("row_no"),   // D13c: ai phải làm, chỉ nhận ảnh chụp màn hình…
  ]).then(([{ data, error }, tp]) => {
    if (error) throw error;
    S.jobTypes = data || [];
    S.jobTpl = Object.fromEntries((tp.data || []).map((t) => [t.id, t.rule || {}]));
    S.jobTplList = tp.data || [];   // 30/11/2026 Thiết lập → loại tính điểm từng việc lặp lại
    if (tp.error) typesP = null;   // thiếu bảng mẫu việc: lần sau hỏi lại
    return S.jobTypes;
  }).catch((e) => { typesP = null; throw e; });   // D149: trước đây 1 lần rớt mạng là lỗi giữ luôn tới khi đóng tool
  return typesP;
}

// D13c: ai phải làm việc này (theo cột Ghi chú của trang tính việc lặp lại)
const SCOPE = {
  group: ["👥", "Việc của ca", "1 người làm xong là xong cho cả ca"],
  shift_each: ["👤", "Việc trong ca", "ai có ca cũng phải tự làm"],
  always: ["📌", "Việc mặc định", "có ca hay không có ca đều phải làm"],
  cleaning: ["🧹", "Theo lịch vệ sinh", "người đã đăng ký làm"],
  rotate: ["🔄", "Chia lượt trong ca", "lượt này đến bạn, mỗi mốc giờ 1 người"],
  own:["👤", "Việc giao riêng", "bạn tự làm"],
};
function scopeOf(j) {
  const r = j.template_id ? S.jobTpl?.[j.template_id] : null;
  if (r) return (SCOPE[r.scope] && r.scope) || (r.who === "cleaning" ? "cleaning" : r.kind === "group" ? "group" : r.need_shift ? "shift_each" : "always");
  return j.group_staff?.length > 1 ? "group" : "own";
}
const mustMatch = (j) => !!(j.template_id && S.jobTpl?.[j.template_id]?.verify);   // D178 ảnh sai thì không nộp được
const isShotJob = (j) => !!(j.template_id && S.jobTpl?.[j.template_id]?.screenshot);
const scopeHtml = (j) => { const [ic, t, d] = SCOPE[scopeOf(j)]; return `<div class="jb-scope">${ic} <b>${t}</b> — ${d}</div>`; };
// Chi tiết việc: dòng "📷 Báo cáo: …" chữ đỏ đậm ở trên; ghi chú (📝 …, Đủ n ảnh) chữ nhỏ ở cuối
function splitDetail(detail) {
  const lines = String(detail || "").split("\n").map((x) => x.trim()).filter(Boolean);
  const isReq = (l) => /^📷\s*Báo cáo:/i.test(l), isNote = (l) => /^📝/.test(l) || /^Đủ \d+ ảnh/i.test(l);
  let req = lines.filter(isReq).map((l) => l.replace(/^📷\s*Báo cáo:\s*/i, ""));
  if (!req.length) req = lines.filter((l) => !isNote(l));   // việc giao tay: nội dung việc = phần báo cáo
  const notes = lines.filter((l) => isNote(l) || (lines.some(isReq) && !isReq(l)));
  return {
    req: req.length ? `<div class="jb-req-red">📷 Báo cáo: ${esc(req.join(" "))}</div>` : "",
    notes: notes.length ? `<div class="jb-note">${notes.map((l) => esc(l.replace(/^📝\s*/, "📝 Ghi chú: "))).join("<br>")}</div>` : "",
  };
}// Ảnh chụp màn hình? — ảnh từ camera có thông số chụp (tốc độ, khẩu độ, ISO…) trong EXIF hoặc khổ 4:3; màn hình điện thoại / máy tính dài ≥ 1,55 lần
async function looksLikeScreenshot(file) {
  try {
    const buf = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
    // D28: PNG = định dạng ảnh chụp màn hình của iPhone / Android (máy ảnh không lưu PNG) → nhận luôn
    if (buf.byteLength > 8 && buf.getUint32(0) === 0x89504e47) return { ok: true };
    if (buf.getUint16(0) === 0xffd8) {   // JPEG: tìm khối EXIF, xem có thông số máy ảnh không
      let p = 2;
      while (p + 4 < buf.byteLength) {
        const mk = buf.getUint16(p), len = buf.getUint16(p + 2);
        if (mk === 0xffe1 && buf.getUint32(p + 4) === 0x45786966) {   // "Exif"
          const t = p + 10, le = buf.getUint16(t) === 0x4949, u16 = (o) => buf.getUint16(t + o, le), u32 = (o) => buf.getUint32(t + o, le);
          const tags = (ifd) => { const n = u16(ifd), out = {}; for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; if (t + e + 12 > buf.byteLength) break; out[u16(e)] = u32(e + 8); } return out; };
          const ifd0 = tags(u32(4));
          if (ifd0[0x8769]) { const ex = tags(ifd0[0x8769]); if (ex[0x829a] || ex[0x829d] || ex[0x8827] || ex[0x920a]) return { ok: false, why: "ảnh chụp bằng camera" }; }
          break;
        }
        if ((mk & 0xff00) !== 0xff00 || mk === 0xffda) break;
        p += 2 + len;
      }
    }
    const bmp = await createImageBitmap(file);
    const ratio = Math.max(bmp.width, bmp.height) / Math.min(bmp.width, bmp.height); bmp.close?.();
    // D28: ảnh chụp màn hình iPhone có viền / thanh trạng thái cạnh, máy gập ~1,4–1,55 vẫn nhận; dưới 1,4 (gần 4:3 máy ảnh) mới nghi — AI xem lại sau
    if (ratio < 1.4) return { ok: false, why: "khổ ảnh không giống màn hình" };
    return { ok: true };
  } catch { return { ok: true }; }   // không đọc được thì không chặn
}
export const typeOf = (id) => (S.jobTypes || []).find((t) => t.id === id);
export const typeLabel = (id) => { const t = typeOf(id); return t ? `${t.icon} ${t.name}` : "📌 Việc khác"; };

const proofTxt = (j) => j.info ? "👍 bấm Đã nhận" : j.links_min > 0 ? `🔗 ≥ ${j.links_min} link${j.photo_min && j.proof !== "none" ? ` + ${j.photo_min} ảnh` : ""}` : j.proof === "none" ? "bấm hoàn thành" : j.proof === "check" ? `☑️ ${j.checklist.length} mục${j.photo_min ? ` + ${j.photo_min} ảnh` : ""}` : `📷 ${j.photo_min}${j.photo_max > j.photo_min ? "–" + j.photo_max : ""} ảnh`;
// D13 việc của cả ca: 1 người nộp là xong cho cả ca
const byOther = (j) => j.status === "done" && j.done_staff && j.done_staff !== j.staff_id;
// thẻ việc: ai phải làm (ngắn) + việc chỉ nhận ảnh chụp màn hình
const groupTxt = (j) => [{ group: "👥 1 người làm cho cả ca", shift_each: "👤 ai có ca cũng làm", always: "📌 ai cũng phải làm", cleaning: "🧹 theo lịch VS", rotate: "🔄 lượt của bạn", own: "" }[scopeOf(j)], isShotJob(j) ? "📱 ảnh chụp màn hình" : ""].filter(Boolean).join(" · ");

// Thẻ việc (danh sách của NV)
export function jobCard(j, { who = false, today = vnToday() } = {}) {
  const st = stateOf(j), [ic, lb, cls] = j.info && j.status === "done" ? ["👍", "Đã nhận", "ok"] : isLocked(j) ? LOCKED : STATE[st];
  const n = nPhotos(j), t = typeOf(j.type_id);
  const extra = st === "late" ? `nộp trễ ${minsTxt(j.late_min)}${j.penalty ? ` · −${j.penalty}⭐` : ""}`
    : st === "missed" ? `bỏ lỡ${j.penalty ? ` · −${j.penalty}⭐` : ""}`
    : st === "over" ? `trễ ${minsTxt(Math.floor((Date.now() - Date.parse(j.due_at)) / 60000))}${j.pen_late ? ` · nộp ngay (trễ −${j.pen_late}⭐)` : ""}`
    : st === "soon" ? `còn ${minsTxt(Math.max(1, Math.floor((Date.parse(j.due_at) - Date.now()) / 60000)))}` : "";
  return `<button type="button" class="jb-card st-${st}" data-job="${j.id}">
    <span class="jb-ic">${t?.icon || "📌"}</span>
    <span class="jb-main"><b>${esc(j.title)}</b>
      <span class="jb-meta">${j.info ? `<b class="jb-info">📢 Thông báo</b> · ` : ""}${j.event_at ? `<b class="jb-ev">📅 Diễn ra ${whenTxt(j.event_at, today)}</b> · ` : ""}${who ? esc(shortName(staffById(j.staff_id)?.name || j.staff_id)) + " · " : ""}${j.start_at && Date.parse(j.start_at) > Date.now() ? `🔒 mở nộp ${whenTxt(j.start_at, today)} · ` : ""}hạn ${whenTxt(j.due_at, today)} · ${byOther(j) ? `✅ ${esc(shortName(staffById(j.done_staff)?.name || j.done_staff))} đã nộp cho cả ca` : j.status === "done" ? (j.info ? `👍 đã nhận${j.done_at ? " lúc " + whenTxt(j.done_at, today) : ""}` : j.excused ? `🙏 ${esc(j.note || "Được miễn")}` : j.links?.length ? `🔗 ${j.links.length} link` : `📷 ${n} ảnh`) : proofTxt(j)}${groupTxt(j) && j.status !== "done" ? ` · ${groupTxt(j)}` : ""}${j.ack_req && j.status === "todo" ? (j.ack_at ? " · 👍 đã nhận việc" : ` · <b class="jb-x">👍 bấm Đã nhận việc</b>`) : ""}${extra ? ` · <span class="jb-x">${extra}</span>` : ""}</span></span>
    <span class="pill ${cls}">${ic} ${lb}</span></button>`;
}

// D40 📸 "dấu vân tay" ảnh (dHash 64 bit, 16 ký tự hex) + ngày chụp (EXIF DateTimeOriginal, không có thì ngày sửa file) — tính trên máy,
// lưu kèm ảnh (photos[].h / .t) để tool bắt ảnh trùng / ảnh cũ mà không tốn AI
async function dHash(blob) {
  try {
    const bm = await createImageBitmap(blob), c = document.createElement("canvas"); c.width = 9; c.height = 8;
    const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(bm, 0, 0, 9, 8); bm.close?.();
    const d = x.getImageData(0, 0, 9, 8).data, g = (i) => d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
    let bits = ""; for (let r = 0; r < 8; r++) for (let k = 0; k < 8; k++) bits += g(r * 9 + k) < g(r * 9 + k + 1) ? "1" : "0";
    let hex = ""; for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16); return hex;
  } catch { return ""; }
}
async function takenAt(file, fromCam) {
  if (fromCam) return new Date().toISOString();
  try {
    const v = new DataView(await file.slice(0, 131072).arrayBuffer());
    if (v.getUint16(0) === 0xffd8) for (let o = 2; o + 4 < v.byteLength;) {
      const mk = v.getUint16(o), len = v.getUint16(o + 2);
      if (mk === 0xffe1 && v.getUint32(o + 4) === 0x45786966) {
        const t = o + 10, le = v.getUint16(t) === 0x4949, u16 = (p) => v.getUint16(t + p, le), u32 = (p) => v.getUint32(t + p, le);
        const find = (ifd, tag) => { const n = u16(ifd); for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; if (u16(e) === tag) return e; } return 0; };
        const ex = find(u32(4), 0x8769); if (!ex) break;
        const e = find(u32(ex + 8), 0x9003); if (!e) break;
        let s = ""; for (let i = 0; i < 19; i++) s += String.fromCharCode(v.getUint8(t + u32(e + 8) + i));
        const m = s.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/); if (m) return new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+07:00`).toISOString();
        break;
      }
      if ((mk & 0xff00) !== 0xff00) break; o += 2 + len;
    }
  } catch { /* bỏ qua */ }
  return file.lastModified ? new Date(file.lastModified).toISOString() : "";
}

const b64 = (blob) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1] || ""); fr.onerror = () => rej(new Error("Không đọc được ảnh")); fr.readAsDataURL(blob); });

// D122 thẻ gộp: nén ảnh (kèm dấu vân tay + giờ chụp) và tải lên Drive theo 1 việc
export async function prepPhoto(f, fromCam = false) { const b = await compress(f); b._url = URL.createObjectURL(b); b._t = await takenAt(f, fromCam); b._h = await dHash(b); return b; }
export async function uploadPhoto(jobId, idx, b) {
  const r = await callFn("tasks", { mode: "job_upload", job_id: jobId, idx, data: await b64(b) });
  return { ...r.file, ...(b._h ? { h: b._h } : {}), ...(b._t ? { t: b._t } : {}) };
}

// D169 việc tự dời được: TikTok (1 lần) và trực vệ sinh theo lịch đăng ký. Máy chủ (move_options) quyết định cuối cùng
export const canMove = (j) => { const c = setting("WORK_LOCK", null); return !!c?.on && vnToday() >= c.warn_from && j.status === "todo" && !j.excused && !j.combo && !!j.template_id && (/^Trực vệ sinh/.test(j.title) || (Number(j.links_min) > 0 && /tiktok/i.test(j.title) && !j.moved)); };

// Hộp nộp việc. Trả về true nếu đã nộp / cập nhật.
export async function openSubmit(j) {
  try { await loadTypes(); } catch (e) { if (!S.jobTypes) { toast(errMsg(e), 4500); return false; } }
  const own = S.me?.staff_id === j.staff_id, mgr = isManager();
  if (!own && !mgr) { toast("Đây không phải việc của bạn"); return false; }
  if (own && !mgr && j.status === "todo" && !(await (await import("./day-commit.js")).commitGate())) return false;   // D131 nhận cam kết trước
  // D33: thẻ Roadshow / tờ rơi → nộp ở trang CV tương ứng (nộp xong thẻ tự xong)
  // D53: mỗi loại việc tự động mở đúng chỗ làm (moved: / late: là việc dời lịch, nộp bù → nộp ảnh bình thường)
  const kind = j.status !== "done" && j.status !== "missed" ? String(j.src || "").split(":")[0] : "";
  if (kind === "bi" || kind === "race") {
    // D61: QL thấy việc này cần ảnh của AI (tên NV còn thiếu thẻ) + được 🆓 Miễn ngay, không chỉ mở hộp tải ảnh
    if (mgr && j.status === "todo" && !j.excused) {
      const v = await modal(`<h3>📊 ${esc(j.title)}</h3>
        <p class="small muted" style="margin:-4px 0 8px">hạn <b>${whenTxt(j.due_at)}</b> · <span class="pill ${STATE[stateOf(j)][2]}">${STATE[stateOf(j)][0]} ${STATE[stateOf(j)][1]}</span></p>
        <div class="small" style="white-space:pre-line">${esc(j.detail || "")}</div>
        <p class="tiny muted" style="margin-top:8px">Úp ảnh ở mục 📊 Cập nhật số không tự tính là nộp việc này: tool phải đọc được thẻ BI của đúng NV ghi ở trên. NV đó không có thẻ BI (mới vào, nghỉ…) → bấm 🆓 Miễn.</p>
        <div class="modal-actions wrap"><button class="btn" data-v="cancel">Đóng</button><button class="btn" data-v="excuse">🆓 Miễn việc này</button><button class="btn primary" data-v="up">📤 Tải ảnh BI</button></div>`);
      if (v === "excuse") return excuseJob(j);
      if (v !== "up") return false;
    }
    return (await import("./bi-quick.js")).openBiQuick();   // 📊 tải ảnh BI ngay
  }
  if (kind === "focus" || kind === "commit") { toast(kind === "focus" ? "⭐ Mở Cam kết → chọn môn trọng tâm" : "🎯 Mở trang Cam kết — xem tiến độ từng môn", 3500); location.hash = "#commit"; return false; }
  if (kind === "mtk") { location.href = "khaosat.html"; return false; }   // D84 khảo sát khu vực
  if (["clreg", "clmake", "rs", "fl"].includes(kind)) {
    const sub = kind === "rs" ? "rs" : kind === "fl" ? "flyer" : "clean";
    toast({ rs: "🏃 Mở Roadshow — bấm vào ngày để nộp báo cáo", flyer: "📄 Mở Tờ rơi — bấm 📸 Báo cáo hoàn tất", clean: "🧹 Mở lịch vệ sinh — chọn 1 ngày trống để đăng ký" }[sub], 4000);
    openCv((p) => { location.hash = "#" + p; }, sub);
    return false;
  }
  const st = stateOf(j), [ic, lb, cls] = STATE[st];
  const done = j.status === "done", old = Array.isArray(j.photos) ? [...j.photos] : [];
  const fresh = [];   // ảnh mới chọn: Blob đã nén
  const shot = isShotJob(j), D = splitDetail(j.detail), linksOpt = !shot && j.proof !== "none";
  // D24: chưa tới giờ mở nộp → không ai nộp được (kể cả QL)
  const notOpen = j.status === "todo" && j.start_at && Date.parse(j.start_at) > Date.now(), lockedNow = notOpen;
  const mv = own && !mgr && canMove(j);   // D169 TikTok, trực vệ sinh: tự dời, không cần duyệt
  const html = `<h3>${typeOf(j.type_id)?.icon || "📌"} ${esc(j.title)}</h3>
    <p class="small muted" style="margin:-4px 0 8px">${esc(typeLabel(j.type_id))} · hạn <b>${whenTxt(j.due_at)}</b> · <span class="pill ${cls}">${ic} ${lb}</span>${!own ? ` · NV: <b>${esc(staffById(j.staff_id)?.name || j.staff_id)}</b>` : ""}</p>
    ${scopeHtml(j)}
    ${j.ack_req && j.status === "todo" ? (j.ack_at ? `<p class="small" style="margin:0 0 6px">👍 Đã nhận việc lúc ${whenTxt(j.ack_at)}</p>`
      : own || (j.group_staff || []).includes(S.me?.staff_id) ? `<div class="banner warn" style="margin-bottom:8px"><div>📣 Quản lý cần bạn <b>xác nhận đã nhận việc</b> này. <button class="btn small primary" type="button" id="jbAck">👍 Đã nhận việc</button></div></div>`
      : `<p class="small" style="margin:0 0 6px;color:var(--bad)">👍 NV chưa bấm Đã nhận việc</p>`) : ""}
    ${j.event_at ? `<div class="jb-evbox">📅 Diễn ra: <b>${whenTxt(j.event_at)}</b>${j.info ? " · chỉ cần bấm 👍 Đã nhận, tool sẽ nhắc trước giờ diễn ra" : ""}</div>` : j.info ? `<div class="jb-evbox">📢 Việc thông báo — đọc nội dung rồi bấm 👍 Đã nhận</div>` : ""}
    ${j.group_staff?.length > 1 ? `<p class="small" style="margin:2px 0 6px">Cả ca: <b>${j.group_staff.map((id) => esc(shortName(staffById(id)?.name || id))).join(", ")}</b></p>` : ""}
    ${D.req}
    ${shot ? `<div class="jb-shot">⚠️ Chỉ nhận <b>ẢNH CHỤP MÀN HÌNH</b> (vd màn hình LINE đã báo cáo) — không chụp bằng camera.${mustMatch(j) ? " Tool kiểm tra ảnh, <b>không đúng thì không nộp được</b>." : ""}</div>` : ""}
    ${notOpen ? `<div class="jb-lock">🔒 Chưa mở nộp — mở lúc <b>${whenTxt(j.start_at)}</b>, hạn ${whenTxt(j.due_at)}. Chuẩn bị trước, tới giờ quay lại nộp.</div>` : ""}
    ${j.lock_at && !done && j.status === "todo" ? `<p class="small" style="margin:0 0 6px;color:var(--bad)">⛔ Khoá nộp lúc <b>${whenTxt(j.lock_at)}</b> — sau giờ này thành bỏ lỡ${j.pen_miss ? ` (−${j.pen_miss}⭐)` : ""}.</p>` : ""}
    ${byOther(j) ? `<div class="banner ok"><div>✅ <b>${esc(staffById(j.done_staff)?.name || j.done_staff)}</b> đã nộp cho cả ca${j.done_at ? ` lúc ${whenTxt(j.done_at)}` : ""}. Bạn không cần nộp nữa.</div></div>`
    : j.status === "missed" ? `<div class="banner bad"><div>Việc đã bỏ lỡ${j.penalty ? ` (−${j.penalty}⭐)` : ""}. Nhờ quản lý mở lại nếu cần nộp.</div></div>` : `
    ${j.links_min > 0 || j.links?.length ? `<label style="margin-top:8px;display:block">🔗 Link${j.links_min ? ` (ít nhất ${j.links_min}, mỗi dòng 1 link)` : ""}<textarea id="jbLinks" rows="3" placeholder="https://www.tiktok.com/@…/video/…">${esc((j.links || []).join("\n"))}</textarea></label>`
      : linksOpt ? `<details style="margin-top:8px"><summary class="linkish small">🔗 Cần bổ sung? Dán link (không bắt buộc)</summary><textarea id="jbLinks" rows="2" placeholder="https://… (mỗi dòng 1 link)"></textarea></details>` : ""}
    ${j.proof === "check" ? `<div class="jb-checks">${j.checklist.map((c, i) => `<label><input type="checkbox" data-ck="${i}" ${(j.checks || []).includes(i) ? "checked" : ""}> ${esc(c)}</label>`).join("")}</div>` : ""}
    ${j.proof !== "none" || old.length ? `<div class="jb-photos" id="jbPh"></div>
      <div class="row" style="margin-top:8px">${shot ? "" : `<label class="btn">📷 Chụp ảnh<input type="file" accept="image/*" capture="environment" id="jbCam" hidden></label>`}
        <label class="btn ${shot ? "btn-shot" : ""}">🖼️ ${shot ? "Chọn ảnh chụp màn hình" : "Chọn ảnh"}<input type="file" accept="image/*" multiple id="jbPick" hidden></label>
        <span class="small muted">${j.proof === "none" ? "Ảnh không bắt buộc" : `Cần ít nhất ${j.photo_min} ảnh, tối đa ${j.photo_max}`}</span></div>` : ""}
    ${shot ? `<div class="jb-commit" id="jbCommit" hidden><b>⚠️ Tool thấy <span id="jbSusN">1</span> ảnh có vẻ KHÔNG phải ảnh chụp màn hình</b> <span class="small" id="jbSusWhy"></span>
      <label class="jb-ck"><input type="checkbox" id="jbC1"><span>Tôi <b>ĐÃ BÁO CÁO TRÊN LINE</b></span></label>
      <label class="jb-ck"><input type="checkbox" id="jbC2"><span>Tôi <b>CAM KẾT ĐÚNG</b>: đây là ảnh chụp màn hình báo cáo thật</span></label>
      <span class="tiny">Quản lý sẽ kiểm tra lại ảnh này. Không đúng → phải nộp lại. Hoặc bấm ✕ trên ảnh để chọn ảnh khác.</span></div>` : ""}
    <label style="margin-top:10px;display:block">Ghi chú (không bắt buộc)<textarea id="jbNote" rows="2">${esc(j.note || "")}</textarea></label>
    ${!done && Date.parse(j.due_at) < Date.now() && j.pen_late ? `<p class="small" style="color:var(--bad)">⏰ Đã quá hạn: nộp bây giờ bị trừ ${j.pen_late}⭐.</p>` : ""}
    <p class="small muted" id="jbMsg" style="min-height:1.2em"></p>
    ${mv ? `<button type="button" class="btn block" data-v="move" style="margin-top:6px">Dời lịch</button>` : own && j.status === "todo" && !j.excused ? `<details class="jb-req" style="margin-top:6px"><summary class="linkish small">🙋 Không kịp / không làm được? Xin dời hạn hoặc xin miễn</summary>
      <div class="fields" style="margin-top:6px"><label>Loại<select id="rqType"><option value="delay">Xin dời hạn</option><option value="excuse">Xin miễn việc này</option></select></label>
      <label id="rqDueL">Hạn mới<input type="datetime-local" id="rqDue" value="${new Date(Math.max(Date.parse(j.due_at), Date.now()) + 7 * 3600e3 + 3600e3).toISOString().slice(0, 16)}"></label></div>
      <label>Lý do<input id="rqWhy" maxlength="300" placeholder="VD: đang đông khách, máy hỏng, không có ca…"></label>
      <div class="row" style="margin-top:6px"><button class="btn small" type="button" id="rqSend">📨 Gửi quản lý duyệt</button><span class="small muted" id="rqMsg"></span></div></details>` : ""}`}
    ${D.notes}
    <div class="modal-actions"><button class="btn" data-v="cancel">Đóng</button><button class="btn" data-v="ok" hidden id="jbClose">ok</button>
      ${j.status === "missed" || byOther(j) || (j.info && done) || lockedNow ? "" : `<button class="btn primary" type="button" id="jbSend">${j.info ? "👍 Đã nhận thông tin" : done ? "💾 Cập nhật" : j.proof === "none" && !j.links_min ? "✅ Hoàn thành" : "📤 Nộp việc"}</button>`}</div>`;
  const v = await modal(html, {
    onOpen(body) {
      const ph = $("#jbPh", body), msg = (t) => { const m = $("#jbMsg", body); if (m) m.textContent = t; };
      const draw = () => {
        if (!ph) return;
        ph.innerHTML = old.map((f, i) => `<span class="jb-th"><a href="${esc(f.url)}" target="_blank" rel="noopener"><img src="${thumb(f)}" alt="Ảnh ${i + 1}" loading="lazy"></a><button type="button" data-rmo="${i}" title="Bỏ ảnh">✕</button></span>`).join("")
          + fresh.map((b, i) => `<span class="jb-th new${b._sus ? " sus" : ""}"><img src="${b._url}" alt="Ảnh mới ${i + 1}"><button type="button" data-rmn="${i}" title="Bỏ ảnh">✕</button></span>`).join("")
          || `<span class="small muted">Chưa có ảnh</span>`;
        const box = $("#jbCommit", body), sus = fresh.filter((b) => b._sus);
        if (box) { box.hidden = !sus.length; $("#jbSusN", body).textContent = sus.length; $("#jbSusWhy", body).textContent = sus.length ? `(${[...new Set(sus.map((b) => b._sus))].join(", ")})` : ""; }
      };
      const add = async (files, fromCam = false) => {
        for (const f of [...files]) {
          if (old.length + fresh.length >= j.photo_max) { toast(`Tối đa ${j.photo_max} ảnh`); break; }
          // D13d: ảnh nghi không phải ảnh chụp màn hình → không chặn, NV phải tick xác nhận + QL kiểm tra lại sau
          const c = shot ? await looksLikeScreenshot(f) : { ok: true };
          if (!c.ok && mustMatch(j)) { if (/camera/.test(c.why)) { msg("Đây là ảnh chụp bằng camera. Chọn ảnh chụp màn hình nhé."); continue; } c.ok = true; }   // khổ ảnh lạ (máy gập) để máy chủ xem
          try { const b = await compress(f); b._url = URL.createObjectURL(b); if (!c.ok) b._sus = c.why; b._t = await takenAt(f, fromCam); b._h = await dHash(b); fresh.push(b); } catch { toast("Có ảnh không đọc được, chụp / chọn lại", 4000); }
        }
        draw();
      };
      $("#jbCam", body)?.addEventListener("change", (e) => { add(e.target.files, true); e.target.value = ""; });
      $("#jbPick", body)?.addEventListener("change", (e) => { add(e.target.files); e.target.value = ""; });
      ph?.addEventListener("click", (e) => {
        const o = e.target.closest("[data-rmo]"), n = e.target.closest("[data-rmn]");
        if (o) { old.splice(Number(o.dataset.rmo), 1); draw(); }
        if (n) { const [b] = fresh.splice(Number(n.dataset.rmn), 1); URL.revokeObjectURL(b._url); draw(); }
      });
      draw();
      $("#jbAck", body)?.addEventListener("click", async (e) => {
        const b = e.currentTarget; b.disabled = true;
        try { const r = await rpc("job_receive", { p_id: j.id }); j.ack_at = new Date().toISOString(); toast(r.message, 3000); b.closest(".banner").innerHTML = "<div>👍 Đã nhận việc — quản lý đã thấy. Làm xong nhớ nộp báo cáo.</div>"; }
        catch (x) { toast(errMsg(x), 4000); b.disabled = false; }
      });
      $("#rqType", body)?.addEventListener("change", (e) => { $("#rqDueL", body).hidden = e.target.value !== "delay"; });
      $("#rqSend", body)?.addEventListener("click", async (e) => {
        const btn = e.currentTarget, ty = $("#rqType", body).value, why = $("#rqWhy", body).value.trim(), m2 = (x) => { $("#rqMsg", body).textContent = x; };
        if (why.length < 3) return m2("Ghi lý do giúp quản lý duyệt.");
        const dv = $("#rqDue", body).value, due = ty === "delay" && dv ? new Date(dv + ":00+07:00").toISOString() : null;
        if (ty === "delay" && !due) return m2("Chọn hạn mới.");
        btn.disabled = true;
        try { const r = await rpc("agent_request", { p_job: j.id, p_type: ty, p_reason: why, p_due: due }); m2("✅ " + r.message); toast(r.message, 4000); }
        catch (x) { m2(errMsg(x)); btn.disabled = false; }
      });
      $("#jbSend", body)?.addEventListener("click", async (e) => {
        const btn = e.currentTarget;
        const checks = $$("[data-ck]", body).filter((c) => c.checked).map((c) => Number(c.dataset.ck));
        if (j.proof === "check" && checks.length < j.checklist.length) return msg("Tick đủ các mục trong checklist.");
        if (j.proof !== "none" && old.length + fresh.length < j.photo_min) return msg(`Cần ít nhất ${j.photo_min} ảnh.`);
        const links = ($("#jbLinks", body)?.value || "").split(/[\s,]+/).map((x) => x.trim()).filter((x) => /^https?:\/\/\S+$/i.test(x));
        if (j.links_min > 0 && links.length < j.links_min) return msg(`Cần ít nhất ${j.links_min} link (bắt đầu bằng https://).`);
        const susWhy = [...new Set(fresh.filter((b) => b._sus).map((b) => b._sus))];
        if (susWhy.length && !($("#jbC1", body)?.checked && $("#jbC2", body)?.checked)) return msg("Tick đủ 2 ô: ĐÃ BÁO CÁO TRÊN LINE và CAM KẾT ĐÚNG (hoặc bỏ ảnh đó, chọn ảnh chụp màn hình khác).");
        btn.disabled = true;
        try {
          const files = [...old];
          for (const [i, b] of fresh.entries()) {
            msg(mustMatch(j) ? "Đang kiểm tra ảnh, chờ chút nhé…" : `Đang tải ảnh ${i + 1}/${fresh.length} lên Google Drive…`);
            const r = await callFn("tasks", { mode: "job_upload", job_id: j.id, idx: old.length + i + 1, data: await b64(b), h: b._h || "" });
            const ent = { ...r.file, ...(b._h ? { h: b._h } : {}), ...(b._t ? { t: b._t } : {}) }; files.push(ent); fresh[i].uploaded = ent;
          }
          msg("Đang lưu…");
          const res = await rpc("job_submit", { p_id: j.id, p_photos: files, p_checks: checks, p_note: $("#jbNote", body).value.trim(), p_links: links });
          if (susWhy.length) await rpc("job_shot_flag", { p_job: j.id, p_reasons: susWhy }).catch(() => {});   // D13d: QL kiểm tra lại ảnh
          toast(res.message || "Đã nộp", 4000);
          $("#jbClose", body).click();
        } catch (x) {
          // ảnh đã tải xong thì giữ lại, lần bấm sau không tải lại
          for (let i = fresh.length - 1; i >= 0; i--) if (fresh[i].uploaded) { old.push(fresh[i].uploaded); fresh.splice(i, 1); }
          draw();
          msg(errMsg(x)); btn.disabled = false;
        }
      });
    },
  });
  fresh.forEach((b) => URL.revokeObjectURL(b._url));
  if (v === "move") return (await import("./work-gate.js")).moveJob(j.id);   // D169
  return v === "ok";
}

// D61 🆓 QL miễn việc (mọi việc chưa xong, kể cả việc tool tự tạo): không tính trễ / bỏ lỡ, hoàn sao đã trừ. Trả về true nếu đã miễn.
export async function excuseJob(j) {
  let note = "", all = false;
  const v = await modal(`<h3>🆓 Miễn việc “${esc(j.title)}”?</h3>
    <p class="small muted">${esc(staffById(j.staff_id)?.name || j.staff_id)} · việc không bị tính trễ / bỏ lỡ${j.penalty ? `, hoàn ${j.penalty}⭐ đã trừ` : ""}. Việc của cả ca thì miễn cho cả ca.</p>
    <label>Lý do (không bắt buộc)<input id="exNote" maxlength="200" placeholder="VD: NV chưa có thẻ BI, máy lỗi…"></label>
    ${j.batch ? `<label class="small" style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" id="exAll"> Miễn cả lần giao này (mọi NV / mọi ngày chưa xong)</label>` : ""}
    <div class="modal-actions"><button class="btn" data-v="cancel">Huỷ</button><button class="btn primary" data-v="ok" id="exOk">🆓 Miễn</button></div>`,
  { onOpen(bd) { $("#exOk", bd).addEventListener("click", () => { note = $("#exNote", bd).value.trim(); all = !!$("#exAll", bd)?.checked; }, { capture: true }); } });
  if (v !== "ok") return false;
  try { const r = await rpc("job_excuse", { p_id: j.id, p_note: note, p_all: all }); toast(r.message); return true; }
  catch (x) { toast(errMsg(x), 4500); return false; }
}

// Hộp chi tiết cho QL: xem ảnh, nộp hộ, đổi hạn / người, mở lại, miễn, xoá, nhắc qua thông báo đẩy
export async function openManage(j, folders = {}) {
  await loadTypes();
  const st = stateOf(j), [ic, lb, cls] = STATE[st], s = staffById(j.staff_id), due = vnAt(j.due_at);
  const photos = Array.isArray(j.photos) ? j.photos : [];
  const html = `<h3>${typeOf(j.type_id)?.icon || "📌"} ${esc(j.title)}</h3>
    <p class="small muted" style="margin:-4px 0 8px">${esc(s?.name || j.staff_id)} · ${esc(typeLabel(j.type_id))} · <span class="pill ${cls}">${ic} ${lb}</span></p>
    ${scopeHtml(j)}${splitDetail(j.detail).req}${isShotJob(j) ? `<div class="jb-shot">⚠️ Chỉ nhận ẢNH CHỤP MÀN HÌNH</div>` : ""}
    <div class="small" style="display:grid;gap:4px;margin:8px 0">
      <span>⏰ Hạn: <b>${whenTxt(j.due_at)}</b>${j.done_at ? ` · nộp lúc <b>${whenTxt(j.done_at)}</b>${j.late_min ? ` (trễ ${minsTxt(j.late_min)})` : ""}` : ""}</span>
      <span>⭐ Trừ khi trễ: ${j.pen_late} · khi bỏ lỡ: ${j.pen_miss}${j.penalty ? ` · <b style="color:var(--bad)">đã trừ ${j.penalty}</b>` : ""}</span>
      ${j.note ? `<span>📝 ${esc(j.note)}</span>` : ""}
      ${folders[j.staff_id] ? `<span>📁 <a href="${esc(folders[j.staff_id])}" target="_blank" rel="noopener">Thư mục ảnh của ${esc(shortName(s?.name || ""))} trên Drive</a></span>` : ""}
    </div>
    ${photos.length ? `<div class="jb-photos">${photos.map((f, i) => `<span class="jb-th"><a href="${esc(f.url)}" target="_blank" rel="noopener"><img src="${thumb(f)}" alt="Ảnh ${i + 1}" loading="lazy"></a></span>`).join("")}</div>` : ""}
    ${j.links?.length ? `<div class="small" style="margin-top:6px">🔗 ${j.links.map((l) => `<a href="${esc(l)}" target="_blank" rel="noopener">${esc(l.length > 40 ? l.slice(0, 39) + "…" : l)}</a>`).join("<br>")}</div>` : ""}
    ${splitDetail(j.detail).notes}
    <div id="mgPush" style="margin-top:10px"></div>
    ${j.status === "todo" ? `<details style="margin-top:10px"><summary class="linkish">✏️ Đổi hạn / người làm</summary>
      <div class="fields" style="margin-top:8px"><label>Ngày hạn<input type="date" id="mgD" value="${due.date}"></label><label>Giờ hạn<input type="time" id="mgH" value="${due.hm}"></label>
      <label>Người làm<select id="mgS">${S.staff.filter((x) => !x.hidden).map((x) => `<option value="${esc(x.id)}" ${x.id === j.staff_id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label></div>
      <label class="small" style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" id="mgAll"> Dời giờ hạn cho cả lần giao này (mọi NV / mọi ngày chưa nộp)</label>
      <div class="row" style="margin-top:8px"><button class="btn small primary" type="button" id="mgSave">💾 Lưu thay đổi</button></div></details>` : ""}
    <div class="modal-actions wrap">
      <button class="btn danger" data-v="del">🗑️ Xoá</button>
      ${(j.status === "todo" || j.status === "missed") && !j.excused ? `<button class="btn" data-v="excuse">🆓 Miễn</button>` : ""}
      ${j.status !== "todo" ? `<button class="btn" data-v="reopen">↩️ Mở lại${j.penalty ? ` (hoàn ${j.penalty}⭐)` : ""}</button>` : `<button class="btn" data-v="nudge">🔔 Nhắc NV</button>`}
      <button class="btn" data-v="submit2">${j.status === "done" ? "📷 Sửa ảnh" : "📤 Nộp hộ"}</button>
      <button class="btn" data-v="cancel">Đóng</button><button data-v="saved" hidden id="mgDone">x</button></div>`;
  const v = await modal(html, {
    onOpen(body) {
      import("./push-track.js").then((m) => m.fillPushTrack($("#mgPush", body), j)).catch(() => {});
      $("#mgSave", body)?.addEventListener("click", async () => {
        const p = { due_date: $("#mgD", body).value, due_hm: $("#mgH", body).value };
        if ($("#mgS", body).value !== j.staff_id) p.staff_id = $("#mgS", body).value;
        try { const r = await rpc("job_update", { p_id: j.id, p, p_all: $("#mgAll", body).checked }); toast(r.message); $("#mgDone", body).click(); } catch (x) { toast(errMsg(x), 4500); }
      });
    },
  });
  try {
    if (v === "submit2") return openSubmit(j);
    if (v === "excuse") return excuseJob(j);
    if (v === "del") {
      const all = await modal(`<h3>Xoá việc “${esc(j.title)}”?</h3><p class="muted">Ảnh đã nộp vẫn giữ trên Google Drive. Sao đã trừ (nếu có) được hoàn lại.</p>
        <div class="modal-actions wrap"><button class="btn" data-v="cancel">Huỷ</button><button class="btn danger" data-v="one">Xoá việc này</button><button class="btn danger" data-v="all">Xoá cả lần giao (mọi NV / ngày)</button></div>`);
      if (!all) return false;
      const r = await rpc("job_delete", { p_id: j.id, p_all: all === "all" }); toast(r.message); return true;
    }
    if (v === "reopen") {
      const today = vnToday();
      const nd = Date.parse(j.due_at) < Date.now() ? { p_due_date: today, p_due_hm: "21:00" } : {};
      if (!(await confirmBox("Mở lại việc?", `NV sẽ thấy lại việc này để nộp${nd.p_due_date ? " (hạn mới 21:00 hôm nay)" : ""}.${j.penalty ? ` Hoàn lại ${j.penalty}⭐ đã trừ.` : ""}`, "Mở lại"))) return false;
      const r = await rpc("job_reopen", { p_id: j.id, ...nd }); toast(r.message); return true;
    }
    if (v === "nudge") {
      const r = await callFn("push", { mode: "send", ids: [j.staff_id], title: "🔔 Nhắc việc: " + j.title, body: `Hạn ${whenTxt(j.due_at)} · mở tool để nộp ảnh`, tag: "job-" + j.id, jobs: [j.id] });
      toast(r.message, 4000); return false;
    }
  } catch (x) { toast(errMsg(x), 4500); }
  return v === "saved";
}

// Mở đúng chức năng cũ của CV (tab ẩn trên menu NV vẫn mở được từ trang Hôm nay)
export function openCv(go, sub) {
  // D46: QL mở mục CV trong 📋 Giao việc → 🗂️ CV (trang CV đã bỏ khỏi menu); NV mở trang CV 1 chức năng như cũ
  if (isManager() && sub === "busy") return go("busy");   // D117: Lịch bận nằm ở 🗓️ Ca làm việc
  if (isManager()) { try { localStorage.setItem("thidua-v2-jobs", "cv:" + sub); } catch { /* bỏ qua */ } return go("jobs"); }
  try { localStorage.setItem("thidua-v2-cv", sub); localStorage.setItem("thidua-v2-cv-from", "today"); } catch { /* bỏ qua */ }
  go("cv");
}
export { addDays };
