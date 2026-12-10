// D40 🤖 Trợ lý AI — 1 trang gom mọi "con" AI của tool (29/11/2026, chủ quản chốt):
//   QL / chủ quản: danh sách AI (đang bật / tắt, báo cho ai, mở nhanh) · 📊 Tổng kết tuần / tháng (tự viết + bấm viết ngay)
//   · 🚩 Bất thường 7 ngày (ảnh trùng / cũ / AI chấm không khớp / nộp dồn). Chủ quản bật / tắt từng AI.
//   NV: chỉ thấy AI dành cho NV (Trợ Lý top 1, hỏi cách dùng) — không thấy công cụ của QL.
import { $, esc, toast } from "../ui.js";
import { sb, S, callFn, setting, loadSettings, isManager, errMsg, staffById } from "../store.js";

const on = (k, d = true) => { const v = setting(k, d); return v !== false && v !== "false"; };
const AIS = () => [
  { k: "live", ic: "📸", n: "Agent Số liệu trực tiếp", d: "Úp ảnh BI (Doanh thu · Thi đua · Thẻ NV) bất cứ lúc nào trong ngày → AI đọc ngay → bản tin nhanh: trong ngày, lũy kế tháng, môn thi đua cần đẩy; tự cập nhật khi có ảnh mới, cảnh báo số cũ, chép gửi nhóm. Dùng chung lượt AI miễn phí với các AI khác (xem 🩺 Sức khoẻ AI bên dưới).", to: "QL (chép bản tin gửi nhóm)", go: "today", isNew: true },
  { k: "top1", ic: "🏆", n: "Trợ Lý top 1", d: `${esc(setting("TOP1_TIME", "22:00"))} mỗi ngày gửi từng NV: việc đã làm, kết quả, đánh giá, việc quan trọng ngày mai. QL nhận bản tổng hợp đội.`, to: "NV + QL", set: "TOP1_ON", go: "top1" },
  { k: "photo", ic: "📸", n: "Kiểm tra ảnh báo cáo", d: "Bắt ảnh trùng, ảnh cũ (miễn phí, mọi ảnh) + AI xem ảnh có đúng việc (ngẫu nhiên việc quan trọng, có giới hạn mỗi ngày). Sai → 🚩 gắn cờ vào 📥 Duyệt. Tắt = ngừng gắn cờ + ẩn các cờ đang có.", to: "QL quyết ở 📥 Duyệt", set: "PHOTO_FLAG_ON", go: "duyet", isNew: true },
  { k: "fraud", ic: "🚩", n: "Canh bất thường", d: `${esc(setting("FRAUD_TIME", "22:30"))} mỗi ngày gom: ảnh trùng, ảnh cũ, AI chấm không khớp, nộp dồn ≥ 5 việc / 10 phút.`, to: "Chủ quản (Telegram) + QL", set: "FRAUD_ON", isNew: true },
  { k: "review", ic: "📊", n: "Trợ lý họp & tổng kết", d: `Tổng kết tuần (CN ${esc(setting("REVIEW_WEEK_TIME", "21:00"))}) và tháng (ngày cuối tháng ${esc(setting("REVIEW_MONTH_TIME", "17:00"))}, trước họp 20:00): top, cần cải thiện, kỷ luật việc, mục tiêu, nội dung họp.`, to: "Chủ quản (Telegram) + QL", set: "REVIEW_ON", isNew: true },
  { k: "commit", ic: "🎯", n: "Vòng cam kết T2 – T5", d: `QL chọn môn trọng tâm + NV → tool lấy % từ ảnh BI, môn thấp hơn tiến độ thì NV cam kết trước ${esc(setting("COMMIT_DEADLINE_HM", "09:00"))} + tự đưa hành động (học / tăng ca / video / RS) → thẻ việc có hạn; ${esc(setting("COMMIT_SUMMARY_HM", "11:30"))} tổng hợp gửi QL; kỳ sau chấm Đạt / Chưa đạt.`, to: "NV + QL (Telegram)", go: "commit", isNew: true },
  { k: "race", ic: "🏁", n: "Agent Nhắc Nhở Thi Đua", d: `So đầu kỳ → cuối kỳ từng NV All In One × từng môn (số ảnh BI lưu theo ngày), đánh giá cam kết, hành động đã báo cáo LINE + nộp ảnh chưa, NV chưa có số → tạo việc QL úp ảnh BI. Telegram QL ${esc(setting("RACE_TIME", "21:00"))}, nhắc NV ${esc(setting("RACE_NV_TIME", "20:00"))}.`, to: "QL (Telegram) + từng NV", set: "RACE_ON", go: "race", isNew: true },
  { k: "adv", ic: "🧠", n: "Cố vấn Giám đốc", d: "Báo cáo thi đua buổi sáng, công việc cuối ngày, sức khoẻ nhân sự đầu tuần; hỏi đáp bằng lời.", to: "Chủ quản + QL", set: "ADV_ON", go: "advisor" },
  { k: "agent", ic: "🤖", n: "Trợ lý vận hành", d: "Đối soát hết ca, báo việc trễ lên trên, gom mọi việc cần quyết vào 📥 Duyệt, báo nhận việc sau khi giao.", to: "QL", set: "AGENT_ON", go: "duyet" },
  { k: "tg", ic: "💬", n: "Bot Telegram nhắc việc", d: "Nhắn bằng lời → tạo / sửa việc lặp lại, giao việc 1 lần, thông báo, chữ chạy; tự học cách anh giao việc.", to: "Chỉ Admin", go: "admin" },
  { k: "shot", ic: "📱", n: "Duyệt ảnh chụp màn hình", d: "Ảnh nghi không phải ảnh chụp màn hình → AI xem lại, đúng thì tự duyệt.", to: "Tự động" },
  { k: "bi", ic: "📈", n: "Đọc ảnh BI + AI Thống kê", d: "Đọc số từ ảnh chụp BI, phân tích từng NV; hỏi đáp thống kê công việc theo NV / hạng mục.", to: "QL", go: "jobs" },
  { k: "xepca", ic: "🗓️", n: "AI xếp ca", d: "Hiểu rule gõ bằng chữ, xếp giống lịch cũ, xét OFF theo BCNB / top.", to: "QL", go: "jobs" },
];

export async function render(view) {
  if (!isManager()) return nvView(view);
  const owner = S.me?.role === "owner";
  view.innerHTML = `<div class="page-h"><div><h1>🤖 Trợ lý AI</h1><p>Mọi AI của tool ở 1 chỗ: đang làm gì, báo cho ai, bật / tắt${owner ? "" : " (chủ quản bật / tắt)"}</p></div></div>
    <div id="aiList" class="grid2" style="margin-bottom:14px"></div>
    <div class="card" style="margin-bottom:14px"><div class="card-h"><h3>📊 Tổng kết & nội dung họp</h3>
      <div class="row"><button class="btn small primary" type="button" data-rv="week">✍️ Tổng kết tuần này</button><button class="btn small" type="button" data-rv="month">✍️ Tổng kết tháng này</button></div></div>
      <div id="aiRv"><p class="small muted">Đang tải…</p></div></div>
    <div class="card" style="margin-bottom:14px"><div class="card-h"><h3>🩺 Sức khoẻ AI</h3></div>
      <p class="tiny muted" style="margin:0 0 6px">Số lượt gọi Gemini từ 15:00 (giờ làm mới hạn mức, bản miễn phí chỉ ~20 lượt / mô hình / ngày). Mô hình hết lượt thì tool tự chuyển sang mô hình khác.</p>
      <div id="aiHealth"><p class="small muted">Đang tải…</p></div></div>
    <div class="card"><div class="card-h"><h3>🚩 Bất thường 7 ngày</h3><button class="btn small" type="button" id="aiFraudNow">🔎 Quét hôm nay ngay</button></div>
      <p class="tiny muted" style="margin:0 0 6px">Dấu hiệu để kiểm tra, chưa phải kết luận vi phạm. Ảnh bị gắn cờ xử lý ở 📥 Duyệt (✅ Ảnh đạt / ↩️ Bắt nộp lại).</p>
      <div id="aiFd"><p class="small muted">Đang tải…</p></div></div>`;
  drawList(owner);
  loadReviews(); loadFindings(); loadHealth();
  view.onclick = async (e) => {
    const go = e.target.closest("[data-go]"); if (go) { location.hash = "#" + go.dataset.go; return; }
    const rv = e.target.closest("[data-rv]");
    if (rv) {
      rv.disabled = true; const t = rv.textContent; rv.textContent = "🤖 AI đang viết… (≈ 30 giây)";
      try { await callFn("advisor", { mode: "review", kind: rv.dataset.rv }); toast("✅ Đã viết xong bản tổng kết", 3000); await loadReviews(); } catch (x) { toast(errMsg(x), 5000); }
      rv.disabled = false; rv.textContent = t; return;
    }
    if (e.target.closest("#aiFraudNow")) {
      const b = e.target.closest("#aiFraudNow"); b.disabled = true;
      try { const r = await callFn("advisor", { mode: "fraud_now" }); toast(r.findings ? `🚩 ${r.findings} dấu hiệu hôm nay` : "✅ Hôm nay chưa thấy bất thường", 3500); await loadFindings(); } catch (x) { toast(errMsg(x), 5000); }
      b.disabled = false; return;
    }
  };
  view.onchange = async (e) => {
    const t = e.target.closest("[data-tg]"); if (!t || !owner) return;
    const { error } = await sb.from("settings").upsert({ key: t.dataset.tg, value: t.checked, updated_by: S.me.email, updated_at: new Date().toISOString() });
    if (error) { toast(errMsg(error), 4000); t.checked = !t.checked; return; }
    await loadSettings(); toast(t.checked ? "Đã bật" : "Đã tắt", 2000); drawList(owner);
  };
}

function drawList(owner) {
  const el = $("#aiList"); if (!el) return;
  const cnt = setting("PHOTO_AI_COUNT", null), today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  el.innerHTML = AIS().map((a) => {
    const st = a.set ? on(a.set) : true;
    const extra = a.k === "photo" ? `<div class="tiny muted">AI đã xem hôm nay: ${cnt?.d === today ? cnt.n : 0}/${esc(setting("PHOTO_AI_DAILY", 15))} việc · lấy mẫu ${esc(setting("PHOTO_AI_RATE", 30))}% việc quan trọng</div>` : "";
    return `<div class="card" style="${st ? "" : "opacity:.6"}"><div class="row" style="justify-content:space-between;flex-wrap:nowrap;gap:8px">
        <b>${a.ic} ${esc(a.n)}${a.isNew ? ' <span class="pill ok">mới</span>' : ""}</b>
        ${a.set ? `<label class="chk small" title="${owner ? "Bật / tắt" : "Chủ quản bật / tắt"}"><input type="checkbox" data-tg="${a.set}" ${st ? "checked" : ""} ${owner ? "" : "disabled"}> ${st ? "Đang bật" : "Đang tắt"}</label>` : `<span class="small muted">Luôn bật</span>`}</div>
      <p class="small" style="margin:6px 0 4px">${a.d}</p>${extra}
      <div class="row" style="justify-content:space-between"><span class="tiny muted">📨 ${esc(a.to)}</span>${a.go ? `<button class="btn small ghost" type="button" data-go="${a.go}">Mở ›</button>` : ""}</div></div>`;
  }).join("");
}

async function loadHealth() {
  const el = $("#aiHealth"); if (!el) return;
  const n = new Date(), since = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), 8, 0, 0)); if (since > n) since.setUTCDate(since.getUTCDate() - 1);   // 15:00 giờ VN = 08:00 UTC
  const { data, error } = await sb.from("ai_usage").select("at,use,model,ok,status,err").gte("at", since.toISOString()).order("at", { ascending: false }).limit(2000);
  if (!$("#aiHealth")) return;
  if (error) { el.innerHTML = `<p class="small muted">Chưa có số liệu (${esc(errMsg(error))}).</p>`; return; }
  const empty = setting("AI_EMPTY", {}) || {}, hm = (t) => new Date(Number(t)).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
  const by = new Map(); for (const r of data || []) { const x = by.get(r.model) || { ok: 0, bad: 0, err: "" }; r.ok ? x.ok++ : (x.bad++, x.err ||= `${r.status || "lỗi mạng"}: ${r.err || ""}`); by.set(r.model, x); }
  for (const m of Object.keys(empty)) if (Number(empty[m]) > Date.now() && !by.has(m)) by.set(m, { ok: 0, bad: 0, err: "" });
  if (!by.size) { el.innerHTML = `<p class="small muted">Chưa có lượt gọi AI nào được ghi từ 15:00.</p>`; return; }
  const use = new Map(); for (const r of data || []) { const x = use.get(r.use) || { ok: 0, bad: 0 }; r.ok ? x.ok++ : x.bad++; use.set(r.use, x); }
  const UL = { bi: "Đọc ảnh BI", bi2: "Đọc thẻ NV", bulk: "Việc hàng loạt", text: "Hỏi đáp / báo cáo" };
  el.innerHTML = `<table class="small" style="width:100%"><thead><tr><th align="left">Mô hình</th><th>Đã chạy</th><th>Lỗi</th><th align="left">Tình trạng</th></tr></thead><tbody>${[...by].sort((a, b) => (b[1].ok + b[1].bad) - (a[1].ok + a[1].bad)).map(([m, x]) => {
      const out = Number(empty[m]) > Date.now();
      return `<tr><td>${esc(m)}</td><td align="center">${x.ok}</td><td align="center">${x.bad}</td><td>${out ? `<span class="pill bad">Hết lượt · làm mới ${hm(empty[m])}</span>` : x.bad && !x.ok ? `<span class="pill warn">${esc(x.err.slice(0, 60))}</span>` : '<span class="pill ok">Đang dùng được</span>'}</td></tr>`; }).join("")}</tbody></table>
    <p class="tiny muted" style="margin:8px 0 0">Theo việc: ${[...use].map(([k, x]) => `${UL[k] || esc(k)} ${x.ok}${x.bad ? ` (lỗi ${x.bad})` : ""}`).join(" · ")}</p>`;
}

async function loadReviews() {
  const el = $("#aiRv"); if (!el) return;
  const { data, error } = await sb.from("advisor_reports").select("id,kind,text,created_at,by").in("kind", ["week", "month"]).order("created_at", { ascending: false }).limit(8);
  if (error) { el.innerHTML = `<div class="banner bad"><div>${esc(errMsg(error))}</div></div>`; return; }
  if (!data?.length) { el.innerHTML = `<p class="small muted">Chưa có bản tổng kết. Tự viết tối CN và ngày cuối tháng, hoặc bấm ✍️ ở trên.</p>`; return; }
  el.innerHTML = data.map((r, i) => { const first = r.text.split("\n")[0];
    return `<details ${i === 0 ? "open" : ""} style="border-top:1px solid var(--line);padding:6px 0"><summary class="small"><b>${esc(first)}</b> <span class="muted">· ${new Date(r.created_at).toLocaleString("vi-VN")}${r.by === "tu-dong" ? " · tự động" : ""}</span></summary>
      <div class="small" style="white-space:pre-wrap;margin-top:6px">${esc(r.text.split("\n").slice(1).join("\n").trim())}</div></details>`; }).join("");
}

const KIND = { dup: "🔁 Ảnh trùng", old: "🕰️ Ảnh cũ", ai: "🤖 Ảnh không khớp việc", batch: "⏱️ Nộp dồn" };
async function loadFindings() {
  const el = $("#aiFd"); if (!el) return;
  const from = new Date(Date.now() + 7 * 3600e3 - 6 * 864e5).toISOString().slice(0, 10);
  const { data, error } = await sb.from("ai_findings").select("d,kind,staff_id,title,detail").gte("d", from).order("d", { ascending: false }).order("staff_id").limit(300);
  if (error) { el.innerHTML = `<div class="banner bad"><div>${esc(errMsg(error))}</div></div>`; return; }
  if (!data?.length) { el.innerHTML = `<p class="small">✅ 7 ngày qua chưa thấy dấu hiệu bất thường.</p>`; return; }
  const days = [...new Set(data.map((x) => x.d))];
  el.innerHTML = days.map((d) => `<div style="margin-bottom:8px"><b class="small">${d.slice(8, 10)}/${d.slice(5, 7)}</b><ul class="small" style="margin:2px 0 0 18px">${data.filter((x) => x.d === d).map((x) =>
    `<li><b>${esc(staffById(x.staff_id)?.name || x.staff_id || "")}</b> — ${KIND[x.kind] || esc(x.kind)}: ${x.kind === "batch" ? esc(x.detail) : `"${esc(x.title)}" · ${esc(x.detail)}`}</li>`).join("")}</ul></div>`).join("");
}

function nvView(view) {
  view.innerHTML = `<div class="page-h"><div><h1>🤖 Trợ lý AI</h1><p>Các trợ lý giúp bạn làm việc</p></div></div>
    <div class="grid2">
      <div class="card"><b>🏆 Trợ Lý top 1</b><p class="small">${esc(setting("TOP1_TIME", "22:00"))} mỗi ngày gửi bạn: việc đã làm, kết quả, đánh giá và việc quan trọng ngày mai.</p><button class="btn small" type="button" data-go="top1">Mở ›</button></div>
      <div class="card"><b>🎯 Cam kết của tôi</b><p class="small">Môn đang yếu: cam kết mục tiêu + hành động thứ 2 và thứ 5 trước 9:00, kỳ sau báo cáo kết quả.</p><button class="btn small" type="button" data-go="commit">Mở ›</button></div>
      <div class="card"><b>📖 Hỏi cách dùng tool</b><p class="small">Hỏi bằng lời, AI chỉ từng bước bấm.</p><button class="btn small" type="button" data-go="guide">Mở ›</button></div>
    </div>`;
  view.onclick = (e) => { const go = e.target.closest("[data-go]"); if (go) location.hash = "#" + go.dataset.go; };
}
