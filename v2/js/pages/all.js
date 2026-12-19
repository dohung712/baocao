// D74 ▦ Tất cả công cụ (Quản lý / Chủ quản): tìm nhanh + dùng gần đây + 5 nhóm
import { $, esc } from "../ui.js";
import { GROUPS, tools, toolsOff, matchTools, recent, tile, runTool } from "../tools.js";
import { openSearch } from "../search.js";
import { sb, S, setting, loadSettings, errMsg } from "../store.js";
import { toast } from "../ui.js";

export async function render(view, _p, ctx = {}) {
  view.innerHTML = `<div class="mh"><div class="page-h e-ph"><div><h1>▦ Tất cả công cụ</h1></div></div>
    <label class="mh-find mg-filter">🔎 <input id="mgQ" type="search" autocomplete="off" enterkeyhint="go" placeholder="Tìm công cụ: xep ca, quy…"></label>
    <div id="mgBody"></div></div>`;
  const inp = $("#mgQ"), body = $("#mgBody");
  const grid = (l) => `<div class="mg-grid">${l.map(tile).join("")}</div>`;
  const draw = () => {
    const q = inp.value.trim();
    if (q) {
      const hit = matchTools(q);
      body.innerHTML = `${hit.length ? grid(hit) : `<div class="empty small">Không có công cụ tên này.</div>`}
        <button type="button" class="btn block mg-data" data-data style="margin-top:12px">🔎 Tìm “${esc(q)}” trong dữ liệu (việc, lịch ca, nhân viên…)</button>`;
      return;
    }
    const all = tools(), rec = recent().slice(0, 4), off = S.me?.role === "owner" ? toolsOff() : [];
    body.innerHTML = `${rec.length ? `<div class="mh-h"><h2>🕘 Dùng gần đây</h2></div>${grid(rec)}` : ""}
      ${GROUPS.map((g) => { const l = all.filter((t) => t.group === g); return l.length ? `<div class="mh-h"><h2>${g}</h2></div>${grid(l)}` : ""; }).join("")}
      ${off.length ? `<details class="mg-off"><summary>Đang cất ${off.length} công cụ ít dùng · dữ liệu vẫn còn</summary>${off.map((t) => `<div class="mg-offrow"><span>${t.ic} ${esc(t.name)}</span><button type="button" class="btn small" data-on="${t.id}">Hiện lại</button></div>`).join("")}</details>` : ""}`;
  };
  inp.oninput = draw;
  inp.onkeydown = (e) => { if (e.key === "Enter") { const t = matchTools(inp.value)[0]; if (t) runTool(t.id, ctx.go); else if (inp.value.trim()) openSearch(inp.value.trim()); } };
  view.onclick = async (e) => {
    const on = e.target.closest("[data-on]");
    if (on) {   // D124 đưa 1 công cụ đang cất trở lại menu
      on.disabled = true; const cur = setting("TOOLS_ON", []), value = [...new Set([...(Array.isArray(cur) ? cur : []), on.dataset.on])];
      const { error } = await sb.from("settings").upsert({ key: "TOOLS_ON", value, updated_by: S.me.email, updated_at: new Date().toISOString() });
      if (error) { on.disabled = false; return toast(errMsg(error), 4500); }
      await loadSettings(); toast("Đã hiện lại"); return draw();
    }
    const t = e.target.closest("[data-tool]"); if (t) return runTool(t.dataset.tool, ctx.go);
    if (e.target.closest("[data-data]")) openSearch(inp.value.trim());
  };
  draw();
  if (matchMedia("(min-width:861px)").matches) inp.focus();
  return () => { view.onclick = null; };
}
