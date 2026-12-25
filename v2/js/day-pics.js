// D134 (23/12/2026, chủ quản) Nút "Tải tất cả ảnh" (trước là "Tải 5 ảnh") đầu trang Sức khỏe: lấy đủ bộ ảnh sáng về máy đang mở tool, không cần máy ở siêu thị.
//   Máy chủ dựng hình (notify { mode: "export_files" }, cùng bộ với bản tự xuất vào Dropbox) → máy này vẽ PNG → lưu từng file, tên bắt đầu bằng ngày.
//   iPhone / iPad không tải được nhiều file một lúc: mở bảng chia sẻ của máy, chọn "Lưu hình ảnh".
import { toast, modal, vnToday } from "./ui.js";
import { callFn, errMsg } from "./store.js";

const SCALE = 1.5, GAP = 450, SEEN = "thidua-v2-pics";   // cỡ và tên file giống ảnh trong Dropbox · nghỉ giữa 2 file để trình duyệt không bỏ sót
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

async function toPng(f) {
  const w = Math.round(f.w * SCALE), h = Math.round(f.h * SCALE), img = new Image(), bad = new Error("Máy không vẽ được ảnh " + f.name);
  await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(bad); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(f.svg.replace(/ width="\d+" height="\d+"/, ` width="${w}" height="${h}"`)); });
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h; cv.getContext("2d").drawImage(img, 0, 0, w, h);
  const blob = await new Promise((ok) => cv.toBlob(ok, "image/png")); if (!blob) throw bad;
  return new File([blob], f.name + ".png", { type: "image/png" });
}
function save(file) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = file.name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 120e3);   // chờ lâu: lần đầu trình duyệt còn hỏi có cho tải nhiều file không
}
// true = đã mở bảng chia sẻ · false = bạn đóng lại · lỗi NotAllowedError = lượt bấm đã hết hạn (iPhone chỉ cho mở ngay sau khi bấm)
const share = (files) => navigator.share({ files }).then(() => true, (e) => { if (e?.name === "AbortError") return false; throw e; });
async function shareIOS(files) {
  try { return await share(files); } catch (e) { if (e?.name !== "NotAllowedError") throw e; }
  let done = false, err = null;
  await modal(`<h3>Đã có đủ ${files.length} ảnh</h3><p class="muted">Bấm nút dưới rồi chọn "Lưu ${files.length} hình ảnh".</p><div class="modal-actions"><button type="button" class="btn" data-v="cancel">Đóng</button><button type="button" class="btn primary" data-pshare>Lưu ${files.length} ảnh</button></div>`,
    { onOpen: (b) => { b.querySelector("[data-pshare]").onclick = async () => { try { done = await share(files); } catch (e) { err = e; } b.querySelector('[data-v="cancel"]')?.click(); }; } });
  if (err) throw err;
  return done;
}

// D158 (25/12/2026, chủ quản): mỗi phần của trang Sức khỏe có ảnh riêng. sec = phần cần tải, trống = tất cả.
const PICK = { wk: /\d MỤC TIÊU$/, rev: /\d Doanh thu$/, rk: /\d Nhân viên và xếp hạng$/, con: /\d Thi đua (TGDĐ|Topzone)$/ };
async function trackPics(from) {
  const [SK, sv] = await Promise.all([import("./streak.js"), import("./track-svg.js")]); await SK.load();
  return sv.trackFiles(SK.people(), SK.spanTxt(), vnToday(), from);
}
export const saveHealth = (btn, sec = "") => savePics(btn, PICK[sec] || null, sec === "d7" ? "only" : sec ? "" : "add");

// btn = nút đang bấm (khoá lại và hiện tiến độ)
export async function savePics(btn, pick = null, track = "") {   // pick: chỉ lấy ảnh có tên khớp (D137 ảnh Đánh giá Google)
  const old = btn.textContent, say = (t) => { btn.textContent = t; }; btn.disabled = true; say("Đang lấy số…");
  try {
    const r = track === "only" ? { files: [] } : await callFn("notify", { mode: "export_files" }), list = (r.files || []).filter((f) => !pick || pick.test(f.name)), files = [];
    let lost = ""; if (track) try { list.push(...(await trackPics(list.length + 1))); } catch (e) { if (track === "only") throw e; console.warn("Ảnh theo dõi:", e); lost = " Thiếu ảnh phần Theo dõi, bấm lại sau nhé."; }
    const n = list.length; if (!n) throw new Error("Chưa có ảnh để tải.");
    for (const f of list) { say(`Đang vẽ ${files.length + 1}/${n}`); files.push(await toPng(f)); }
    const late = lost + (r.missing?.length ? ` Chưa có số hôm qua: ${r.missing.join(", ")}.` : "");
    if (isIOS() && navigator.canShare?.({ files })) { if (await shareIOS(files)) toast(`Xong ${n} ảnh.${late}`, late ? 7000 : 3500); return; }
    let first = false; try { first = !localStorage.getItem(SEEN); localStorage.setItem(SEEN, "1"); } catch { /* máy chặn lưu */ }
    for (const [i, f] of files.entries()) { say(`Đang lưu ${i + 1}/${n}`); save(f); await wait(GAP); }
    toast(`Đã tải ${n} ảnh vào thư mục Tải xuống.${first ? " Trình duyệt hỏi tải nhiều tệp thì bấm Cho phép để đủ ảnh." : ""}${late}`, first || late ? 9000 : 4000);
  } catch (e) { toast("Chưa tải được ảnh: " + errMsg(e), 6000); }
  finally { btn.disabled = false; say(old); }
}
