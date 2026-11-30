// 30/11/2026 Đọc ảnh BI ít lỗi — Tesseract.js chạy NGAY TRÊN MÁY QL (miễn phí, không giới hạn, không cần tài khoản):
//  • Lấy mọi con số trên ảnh chụp màn hình BI → máy chủ so với số AI (Gemini) đọc: thiếu số chính → giữ lại, chờ QL bấm ✅ Số đúng
//  • Dùng khi QL "📷 Chọn ảnh từ máy" (so trước khi ghi) và khi QL mở trang Siêu thị (so các ảnh bỏ thẳng vào Drive mấy ngày gần đây)
const LIB = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
let loading = null, worker = null;

function loadLib() {
  if (window.Tesseract) return Promise.resolve();
  return (loading ||= new Promise((res, rej) => {
    const s = document.createElement("script"); s.src = LIB; s.async = true;
    s.onload = () => res(); s.onerror = () => { loading = null; rej(new Error("Không tải được Tesseract")); };
    document.head.appendChild(s);
  }));
}
async function getWorker() {
  await loadLib();
  if (!worker) {
    worker = await window.Tesseract.createWorker("eng");
    await worker.setParameters({ tessedit_char_whitelist: "0123456789.,%/-:() " });   // chỉ cần chữ số → đọc số chuẩn hơn
  }
  return worker;
}

// Chữ Tesseract đọc → danh sách số (thử cả 2 cách hiểu dấu phẩy / chấm: "1,192.08", "2,299", "1.192", "12,5")
export function numsFromText(text) {
  const out = new Set();
  for (let tok of String(text || "").match(/\d[\d.,]*/g) || []) {
    tok = tok.replace(/[.,]+$/, "");
    const add = (s) => { const v = Number(s); if (s !== "" && isFinite(v)) out.add(v); };
    const hasC = tok.includes(","), hasD = tok.includes(".");
    if (hasC && hasD) { add(tok.replace(/,/g, "")); add(tok.replace(/\./g, "").replace(",", ".")); }
    else if (hasC) { add(tok.replace(/,/g, "")); if ((tok.match(/,/g) || []).length === 1) add(tok.replace(",", ".")); }
    else if (hasD) { if ((tok.match(/\./g) || []).length === 1) add(tok); add(tok.replace(/\./g, "")); }
    else add(tok);
  }
  return [...out].slice(0, 1500);
}

// Ảnh (Blob / File) → số
export async function ocrNums(img) {
  const w = await getWorker();
  const { data } = await w.recognize(img);
  return numsFromText(data?.text || "");
}

const b64ToBlob = (b64, mime) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: mime || "image/jpeg" }); };

// Ảnh đã đọc (bỏ thẳng vào Drive) chưa so Tesseract → so ngầm từng ảnh (mỗi lần mở trang ≤ max ảnh, mỗi ảnh 1 lần / phiên)
export async function verifyPending(rows, callFn, max = 3) {
  let seen = []; try { seen = JSON.parse(sessionStorage.getItem("bi-ocr-done") || "[]"); } catch { /* bỏ qua */ }
  const todo = rows.filter((r) => !seen.includes(r.file_id)).slice(0, max);
  let held = 0, done = 0;
  for (const r of todo) {
    seen.push(r.file_id); try { sessionStorage.setItem("bi-ocr-done", JSON.stringify(seen.slice(-300))); } catch { /* bỏ qua */ }
    try {
      const img = await callFn("bi", { mode: "img", file_id: r.file_id });
      const nums = await ocrNums(b64ToBlob(img.data, img.mime));
      const res = await callFn("bi", { mode: "ocr", file_id: r.file_id, ocr: nums });
      done++; if (res.newHold) held++;
    } catch { /* ảnh không lấy được / Tesseract lỗi → bỏ qua, lần sau thử lại */ }
  }
  return { done, held };
}
