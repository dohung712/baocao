// D34 "⚡ Nhập ca tool" — dấu trang chạy trên trang Phân ca ngày (newinsite.thegioididong.com/office/phan-ca-ngay), trong trình duyệt đã đăng nhập HRM.
// Lấy lịch đã duyệt từ tool bằng mã (#toolca=… do nút 🚀 Sắp ca lên HRM mở), chọn siêu thị, nhập 7 ngày cho NV trong lịch (chỉ All In One),
// kiểm tra lại rồi bấm Cập nhật từng ngày; ô khoá / đã chấm công bỏ qua và liệt kê. Sai lệch sau khi nhập → dừng, không lưu ngày đó.
(async () => {
  if (window.__toolca) { window.__toolcaBox?.scrollIntoView(); return; }
  window.__toolca = true;
  const API = "https://iauxgnnybhzqeirnqaen.supabase.co/functions/v1/hrm";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const dmy = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;z-index:99999;right:16px;bottom:16px;width:360px;max-height:70vh;overflow:auto;background:#fff;color:#111;border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.3);font:14px/1.45 system-ui,sans-serif;padding:14px 16px;border-top:6px solid #1d56a6";
  box.innerHTML = `<b style="font-size:15px">⚡ Nhập ca từ tool</b><div id="tcLog" style="margin-top:8px"></div>`;
  document.body.appendChild(box); window.__toolcaBox = box;
  const logEl = box.querySelector("#tcLog");
  const log = (t, color) => { const p = document.createElement("div"); p.textContent = t; if (color) p.style.color = color; logEl.appendChild(p); box.scrollTop = box.scrollHeight; };
  const post = async (body) => { const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const j = await r.json(); if (j.status !== "success") throw new Error(j.message || "Lỗi máy chủ tool"); return j; };
  const finish = (ok) => { const b = document.createElement("button"); b.textContent = "Đóng"; b.style.cssText = "margin-top:10px;padding:6px 14px;border-radius:8px;border:1px solid #ccc;background:#f4f6fa;cursor:pointer"; b.onclick = () => { box.remove(); window.__toolca = false; }; box.appendChild(b); if (ok) box.style.borderTopColor = "#0f9d63"; };

  let token = (location.hash.match(/toolca=([a-f0-9]{40})/) || [])[1];
  try { token = token || sessionStorage.getItem("toolca") || ""; } catch { /* bỏ qua */ }
  if (!token) token = (prompt("Dán mã từ tool (nút 🚀 Sắp ca lên HRM):") || "").trim();
  if (!/^[a-f0-9]{40}$/.test(token)) { log("❌ Chưa có mã. Mở tool → Giao việc → 🤖 Xếp ca → 🚀 Sắp ca lên HRM.", "#c00"); return finish(false); }
  try { sessionStorage.setItem("toolca", token); } catch { /* bỏ qua */ }

  const result = { ok: false, saved: 0, cells: 0, skipped: [], missing: [], error: "" };
  try {
    if (!window.angular) throw new Error("Trang này không phải Phân ca ngày của HRM.");
    log("Đang lấy lịch đã duyệt…");
    const plan = (await post({ mode: "plan", token })).plan;
    const ids = Object.keys(plan.staff || {});
    log(`Siêu thị ${plan.store} · tuần ${dmy(plan.week)} · ${ids.length} NV All In One`);

    // 1. Chọn siêu thị
    const c = document.querySelector(".ui-select-container:not(.ui-select-multiple)");
    const ctrl = c && angular.element(c).controller("uiSelect");
    const item = ctrl?.items?.find((x) => String(x.STOREID) === String(plan.store));
    if (!item) throw new Error(`Tài khoản HRM này không có siêu thị ${plan.store}.`);
    if (String(ctrl.selected?.STOREID) !== String(plan.store)) { ctrl.select(item); try { angular.element(c).scope().$applyAsync(); } catch { /* bỏ qua */ } await sleep(900); log(`Đã chọn siêu thị ${plan.store}`); }

    const dateInput = () => [...document.querySelectorAll("input")].find((i) => /^\d{2}\/\d{2}\/\d{4}$/.test(i.value));
    const toISO = (s) => s.split("/").reverse().join("-");
    const cellDate = () => [...document.querySelectorAll("td a[title]")].map((a) => a.title).find((x) => /^\d{2}\/\d{2}\/\d{4}$/.test(x));
    const read = () => { const out = {}; for (const tr of document.querySelectorAll("tr")) { const tds = [...tr.children]; const i = tds.findIndex((td) => /^\s*\d{4,7}\s*-\s*/.test(td.innerText)); if (i < 0) continue; out[tds[i].innerText.trim().match(/^(\d+)/)[1]] = tds.slice(i + 2, i + 8); } return out; };
    const snap = () => { const r = read(); return Object.fromEntries(Object.entries(r).map(([id, cs]) => [id, cs.map((td) => (td.querySelector("i.fa-check") ? 1 : 0)).join("")])); };
    const want = (id, d) => [1, 2, 3, 4, 5, 6].map((k) => ((plan.staff[id].days[d] || []).includes(k) ? 1 : 0)).join("");
    const clickXem = () => [...document.querySelectorAll("a,button")].find((a) => a.innerText.trim() === "Xem")?.click();
    async function go(target) {
      const inp = dateInput(); if (!inp) throw new Error("Không thấy ô Ngày.");
      for (let k = 0; k < 40 && inp.value !== target; k++) { document.querySelector(`a[title="${toISO(inp.value) < toISO(target) ? "Ngày sau" : "Ngày trước"}"]`)?.click(); await sleep(350); }
      if (inp.value !== target) throw new Error(`Không chuyển được tới ngày ${target}.`);
      clickXem();
      for (let k = 0; k < 60 && cellDate() !== target; k++) await sleep(300);
      if (cellDate() !== target) throw new Error(`Bảng ngày ${target} chưa tải.`);
      let prev = "", same = 0;   // chờ bảng vẽ xong hẳn (2 lần đọc giống nhau)
      for (let k = 0; k < 20 && same < 2; k++) { await sleep(600); const s = JSON.stringify(snap()); same = s === prev ? same + 1 : 0; prev = s; }
    }
    async function save() {
      const before = document.body.innerText.split("Cập nhật phân ca thành công").length;
      [...document.querySelectorAll("a,button")].find((a) => /Cập nhật/.test(a.innerText) && a.offsetParent)?.click();
      for (let k = 0; k < 40; k++) { await sleep(400); if (document.body.innerText.split("Cập nhật phân ca thành công").length > before) return true;
        const err = [...document.querySelectorAll(".toast-error,.alert-danger,.toast-message")].map((e) => e.innerText).find((t) => /lỗi|không/i.test(t)); if (err) throw new Error("HRM báo: " + err.slice(0, 120)); }
      throw new Error("Không thấy thông báo 'Cập nhật phân ca thành công'.");
    }

    // 2. Từng ngày
    for (const d of plan.days) {
      const target = dmy(d);
      await go(target);
      let rows = read(), changed = 0;
      for (const id of ids) {
        const cs = rows[id];
        if (!cs) { const nm = plan.staff[id].name || id; if (!result.missing.includes(nm)) result.missing.push(nm); continue; }
        const w = want(id, d);
        for (let k = 0; k < 6; k++) {
          const on = !!cs[k].querySelector("i.fa-check");
          if (on === (w[k] === "1")) continue;
          if (cs[k].classList.contains("disabled") || !cs[k].querySelector("a")) { result.skipped.push(`${target.slice(0, 5)} ${plan.staff[id].name || id} ca ${k + 1}`); continue; }
          cs[k].querySelector("a").click(); changed++; await sleep(180);
        }
      }
      if (!changed) { log(`• ${target}: đã khớp, không cần đổi`); continue; }
      await sleep(1200);
      let s = snap(), bad = ids.filter((id) => s[id] && s[id] !== want(id, d) && !result.skipped.some((x) => x.startsWith(target.slice(0, 5)) && x.includes(plan.staff[id].name || id)));
      if (bad.length) {   // thử lại 1 lần cho ô chưa ăn
        rows = read();
        for (const id of bad) { const w = want(id, d); rows[id].forEach((td, k) => { const on = !!td.querySelector("i.fa-check"); if (on !== (w[k] === "1") && !td.classList.contains("disabled")) td.querySelector("a")?.click(); }); }
        await sleep(1500); s = snap(); bad = bad.filter((id) => s[id] !== want(id, d));
      }
      if (bad.length) throw new Error(`Ngày ${target}: ${bad.length} NV chưa khớp sau khi nhập — DỪNG, chưa lưu ngày này (các ngày trước đã lưu).`);
      await save();
      result.saved++; result.cells += changed;
      log(`✅ ${target}: đổi ${changed} ô · đã Cập nhật`, "#0a7a4a");
      await sleep(1000);
    }
    result.ok = true;
    log(`🎉 Xong: lưu ${result.saved} ngày, ${result.cells} ô.`, "#0a7a4a");
    if (result.skipped.length) log(`⚠️ Ô khoá / đã chấm công, không sửa (${result.skipped.length}): ${result.skipped.slice(0, 8).join("; ")}${result.skipped.length > 8 ? "…" : ""}`, "#b26a00");
    if (result.missing.length) log(`⚠️ Không thấy dòng của: ${result.missing.join(", ")} — kiểm tra bộ phận hiển thị trên HRM`, "#b26a00");
    log("Trang tuần 'Quản lý phân ca' sẽ hiện đúng lịch này. Tool đã đánh dấu 🏢 Đã nhập HRM.");
  } catch (e) {
    result.error = String(e.message || e);
    log("❌ " + result.error, "#c00");
  }
  try { await post({ mode: "done", token, result }); } catch { /* bỏ qua */ }
  finish(result.ok);
})();
