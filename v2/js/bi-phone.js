// D152 (24/12/2026) 📱 Gõ lưng iPhone gửi ảnh BI (QL): tạo mã cho từng máy + hướng dẫn cài Phím tắt.
//  Mã chỉ gửi được ảnh, không xem được số. Mã thật chỉ hiện 1 lần, máy chủ chỉ giữ dấu vân tay. Nhận ảnh: Edge Function biphone.
import { esc, toast, modal, copyText, dm } from "./ui.js";
import { callFn, errMsg, isManager, SUPABASE_URL } from "./store.js";

const URL_IN = SUPABASE_URL + "/functions/v1/biphone";
const at = (iso) => { const t = new Date(Date.parse(iso) + 7 * 36e5).toISOString(); return `${t.slice(11, 16)} ${dm(t.slice(0, 10))}`; };

export async function openBiPhone() {
  if (!isManager()) return toast("Chỉ quản lý dùng được");
  let phones = null, key = "", busy = false, sure = 0, err = "";
  const copy = (k, label, v) => `<div class="bp-copy"><span><small>${label}</small><code>${esc(v)}</code></span><button class="btn small" type="button" data-bp="${k}">Chép</button></div>`;
  const list = () => (phones === null ? `<p class="small muted">${err ? esc(err) : "Đang tải…"}</p>` : phones.length ? phones.map((p) => `<div class="bp-dev"><span><b>${esc(p.label || "iPhone")}</b><small>${p.last_at ? `Gửi lần cuối ${at(p.last_at)}` : "Chưa gửi ảnh nào"}</small>${p.last_msg ? `<small class="bp-msg">${esc(p.last_msg)}</small>` : ""}</span><button class="btn small ${sure === p.id ? "danger" : "ghost"}" type="button" data-off="${p.id}">${sure === p.id ? "Bấm lần nữa để xoá" : "Xoá"}</button></div>`).join("") : `<p class="small muted">Chưa có máy nào.</p>`);
  const html = `<div id="bpWrap" class="bp"><h3>Gõ lưng iPhone để gửi số BI</h3>
    <p class="small muted">Đang mở số trong DMXWork, gõ vào lưng máy: iPhone tự chụp, gửi thẳng vào tool và báo số vừa đọc. Cài 1 lần, nên mở trang này ngay trên iPhone để chép cho nhanh.</p>
    <h4>1. Lấy mã cho máy này</h4><div data-k="key"></div><div data-k="list"></div>
    <h4>2. Tạo phím tắt "Gửi BI"</h4>
    <ol><li>Mở ứng dụng <b>Phím tắt</b>, bấm <b>+</b>, đặt tên <b>Gửi BI</b>.</li>
      <li>Thêm tác vụ <b>Chụp ảnh màn hình</b> (Take Screenshot).</li>
      <li>Thêm tác vụ <b>Lấy nội dung của URL</b> (Get Contents of URL), dán địa chỉ ở trên vào ô URL.</li>
      <li>Mở rộng tác vụ đó: Phương thức chọn <b>POST</b>. Mục Tiêu đề (Headers) thêm 1 dòng: khoá gõ <b>ma</b>, ô bên cạnh dán mã. Nội dung yêu cầu (Request Body) chọn <b>Tệp</b> (File), ô Tệp chọn biến <b>Ảnh chụp màn hình</b>.</li>
      <li>Thêm tác vụ <b>Hiển thị thông báo</b> (Show Notification), nội dung chọn biến <b>Nội dung của URL</b>.</li>
      <li>Bấm chạy thử. iPhone hỏi quyền thì chọn <b>Luôn cho phép</b>.</li></ol>
    <h4>3. Gắn vào gõ lưng</h4>
    <p class="small">Cài đặt → Trợ năng → Cảm ứng → Chạm vào mặt sau → <b>Chạm ba lần</b> → chọn <b>Gửi BI</b>. Chạm hai lần cũng được nhưng dễ gõ nhầm, mà gõ nhầm là màn hình lúc đó bị gửi vào thư mục BI.</p>
    <h4>4. Phím tắt cho bảng Thi đua</h4>
    <p class="small">Bảng Thi đua dài hơn màn hình nên gửi bằng nút Chia sẻ. Nhân đôi phím tắt Gửi BI, đặt tên <b>Gửi ảnh BI</b>, xoá tác vụ chụp màn hình, bật <b>Hiện trong bảng chia sẻ</b>, ô Tệp đổi thành <b>Đầu vào phím tắt</b>. Khi dùng: bấm nút tải ⬇ trong DMXWork, chọn <b>Gửi ảnh BI</b>.</p>
    <h4>Mở màn nào để gửi</h4>
    <ul><li><b>Doanh thu hôm nay:</b> Doanh thu hợp nhất, xem trong ngày, cấp Siêu thị, bật Target, thấy đủ cả TGDĐ và Topzone.</li>
      <li><b>Thi đua:</b> bảng <b>Lũy kế</b> của từng siêu thị. Bảng Realtime tool chưa dùng.</li></ul>
    <h4>Nhắc giờ chụp</h4>
    <p class="small">Phím tắt → Tự động hoá → + → Thời gian trong ngày → 12:00, chọn <b>Chạy ngay</b> → thêm tác vụ Hiển thị thông báo "Chụp BI". Làm lại cho 15:00 và 18:00.</p>
    <div class="modal-actions"><button class="btn" type="button" data-v="cancel">Đóng</button></div></div>`;
  await modal(html, { onOpen(mb) {
    const w = mb.querySelector("#bpWrap"), q = (k) => w.querySelector(`[data-k="${k}"]`), live = () => w.isConnected;
    const draw = () => {
      if (!live()) return;
      q("key").innerHTML = key ? `${copy("url", "Địa chỉ", URL_IN)}${copy("key", "Mã của máy, chỉ hiện lần này", key)}<p class="small muted">Đừng gửi mã cho người khác. Lộ mã thì bấm Xoá máy rồi tạo mã mới.</p>`
        : `<div class="bp-new"><input id="bpName" maxlength="40" placeholder="Tên máy, ví dụ iPhone của tôi" aria-label="Tên máy"><button class="btn primary" type="button" data-bp="new" ${busy ? "disabled" : ""}>${busy ? "Đang tạo…" : "Tạo mã"}</button></div>`;
      q("list").innerHTML = list();
    };
    const call = async (body) => { const r = await callFn("bi", body); phones = r.phones || []; return r; };
    w.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-bp],[data-off]"); if (!b || busy) return;
      if (b.dataset.off) {
        const id = Number(b.dataset.off); if (sure !== id) { sure = id; q("list").innerHTML = list(); return; }
        busy = true; try { await call({ mode: "phone_off", id }); toast("Đã xoá, mã cũ hết tác dụng"); } catch (x) { toast(errMsg(x)); } busy = false; sure = 0; q("list") && (q("list").innerHTML = list()); return;
      }
      const k = b.dataset.bp;
      if (k === "new") { const label = w.querySelector("#bpName").value.trim() || "iPhone"; busy = true; draw(); try { key = (await call({ mode: "phone_new", label })).key || ""; } catch (x) { toast(errMsg(x)); } busy = false; draw(); return; }
      toast((await copyText(k === "url" ? URL_IN : key)) ? "Đã chép" : "Chưa chép được, bấm giữ để chép tay");
    });
    draw(); call({ mode: "phone_list" }).then(draw).catch((x) => { err = errMsg(x); draw(); });
  } });
}
