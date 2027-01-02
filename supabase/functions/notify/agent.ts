// D14 🤖 Trợ lý vận hành — chạy trong mỗi lượt (5 phút) của Edge Function "notify", không dùng AI (không tốn lượt Gemini):
//  1. Đi kiểm tra việc trong ngày: việc quá hạn AGENT_ESC_MIN phút (hoặc đã nhắc AGENT_ESC_NAGS lần mà NV không bấm mở)
//     → báo ngay trưởng ca đang trong ca + QL bộ phận (thông báo đẩy) và đưa vào hộp duyệt (cho nộp bù / ghi trễ)
//  2. Hết mỗi ca: đối soát việc của khung ca đó còn chưa nộp → báo trưởng ca / QL
//  3. Canh lỗi hệ thống: chưa có lịch ca ngày mai (AGENT_SHIFT_CHECK), ảnh BI đọc lỗi / chưa có (AGENT_BI_CHECK),
//     đọc trang tính lỗi, NV có việc mà chưa bật thông báo, lịch ca trùng lịch bận, số BI kẹt
//  4. Khung giờ AGENT_TIMES: gom hộp duyệt gửi Giám đốc / QL (thông báo đẩy + Telegram); CN khung cuối kèm phân tích tuần
// Mọi danh sách tên NV chỉ nằm trong thuộc tính không liệt kê (không in ra log công khai).
import { rest, rpc, vnParts, addDays } from "../_shared/common.ts";
import { pushMany, type PushData } from "../_shared/webpush.ts";
import { shotAiCheck } from "../_shared/shotai.ts";

const APP = "https://dohung712.github.io/baocao/v2/";
const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const short = (n: string) => String(n || "").trim().split(/\s+/).slice(-2).join(" ");
const dayStart = (d: string) => encodeURIComponent(`${d}T00:00:00+07:00`);
const toMin = (hm: string) => { const m = String(hm || "").match(/^(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : -1; };
const hmOf = (iso: string) => vnParts(new Date(iso)).hm;
const inList = (ids: string[]) => ids.map((x) => encodeURIComponent('"' + String(x).replace(/"/g, "") + '"')).join(",");
const norm = (s: string) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();

type Item = { key: string; kind: string; urgent?: boolean; needs_decision?: boolean; staff_id?: string | null; job_id?: number | null; title: string; detail?: string; data?: unknown };
async function addItems(list: Item[]) {
  if (!list.length) return [] as any[];
  return await rest("agent_items?on_conflict=key&select=id,key,kind,urgent,title", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
    body: JSON.stringify(list.map((x) => ({ urgent: false, needs_decision: true, staff_id: null, job_id: null, detail: "", data: {}, ...x }))) }) as any[];
}
async function once(d: string, kind: string) {   // true = lần đầu (đánh dấu luôn)
  const r: any[] = await rest("job_nudges?on_conflict=staff_id,d,kind&select=kind", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" }, body: JSON.stringify([{ staff_id: "_agent", d, kind }]) });
  return r.length > 0;
}

// Người nhận: trưởng ca đang trong ca (slot) + QL phụ trách bộ phận của NV; không có ai → chủ quản
async function bosses(date: string, staffIds: string[], slot: number | null) {
  const [mem, staff, sh] = await Promise.all([
    rest("memberships?select=staff_id,role,stores&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null") as Promise<any[]>,
    staffIds.length ? rest(`staff?select=id,dept&id=in.(${inList(staffIds)})`) as Promise<any[]> : Promise.resolve([] as any[]),
    rest(`shifts?select=staff_id,slots,pos&d=eq.${date}&pos=not.is.null`) as Promise<any[]>,
  ]);
  const depts = new Set(staff.map((s) => s.dept));
  const tc = sh.filter((x) => /truong ca/.test(norm(x.pos)) && slot !== null && (x.slots || []).includes(slot)).map((x) => x.staff_id);
  const mgr = mem.filter((m) => m.role === "manager" && (!(m.stores || []).length || (m.stores || []).some((s: string) => depts.has(s)))).map((m) => m.staff_id);
  let out = [...new Set([...tc, ...mgr])].filter((id) => !staffIds.includes(id));
  if (!out.length) out = mem.filter((m) => m.role === "owner").map((m) => m.staff_id);
  return out;
}
async function leaders() {   // Giám đốc / QL nhận hộp duyệt
  const mem: any[] = await rest("memberships?select=staff_id&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null");
  return [...new Set(mem.map((m) => m.staff_id))];
}
function curSlot(slots: string[], hm: string) {
  const n = toMin(hm);
  const i = slots.findIndex((s) => { const [a, b] = String(s).split("-"); return n >= toMin(a) && n < toMin(b); });
  return i >= 0 ? i + 1 : null;
}

const digestTimes = (cfg: Record<string, any>) => (Array.isArray(cfg.AGENT_TIMES) ? cfg.AGENT_TIMES : ["12:00", "17:00", "21:30"]).map(String).filter((t: string) => /^\d{2}:\d{2}$/.test(t)).sort() as string[];
const lastSlot = (cfg: Record<string, any>) => digestTimes(cfg).at(-1);
export async function agentTick(cfg: Record<string, any>, ctx: { rtError?: string } = {}) {
  const out: Record<string, unknown> = {};
  if (cfg.AGENT_ON === false) return null;
  const vn = vnParts(), now = Date.now(), nowIso = new Date(now).toISOString();
  if (vn.hm < "06:00") return null;
  const quiet = vn.hm >= String(cfg.RT_NAG_UNTIL || "22:15");
  const slots: string[] = (Array.isArray(cfg.SHIFT_SLOTS) ? cfg.SHIFT_SLOTS : []).map(String);
  const staffAll: any[] = await rest("staff?select=id,name,dept");
  const nm = new Map(staffAll.map((s) => [s.id, s.name]));
  const name = (id: string) => short(nm.get(id) || id);
  // 01/12: báo cáo ghi rõ ai (họ tên đủ · mã · bộ phận), bỏ tài khoản thử nghiệm (tên / mã bắt đầu "Test")
  const dep = new Map(staffAll.map((s) => [s.id, s.dept]));
  const isTest = (id: string) => /^test/i.test(String(id || "")) || /^test/i.test(String(nm.get(id) || ""));
  const full = (id: string) => `${nm.get(id) || id} (${id}${dep.get(id) ? " · " + dep.get(id) : ""})`;
  const dm = (d: string) => `${String(d).slice(8, 10)}/${String(d).slice(5, 7)}`;
  const DOW = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  let alerts: string[] = [];

  // ---------- 1. Việc quá hạn → báo lên trên + hộp duyệt ----------
  if (!quiet) try {
    const escMin = Math.max(5, Number(cfg.AGENT_ESC_MIN ?? 30) || 30), escNags = Math.max(1, Number(cfg.AGENT_ESC_NAGS ?? 3) || 3);
    const over: any[] = await rest(`jobs?select=id,staff_id,title,due_at,group_key,combo&status=eq.todo&excused=eq.false&info=eq.false&escalated_at=is.null&due_at=gte.${dayStart(vn.date)}&due_at=lt.${encodeURIComponent(nowIso)}&order=due_at&limit=500`);
    if (over.length) {
      const pl: any[] = await rest(`push_log?select=job_ids,clicked_at&kind=in.(over,nag)&sent=gt.0&at=gte.${dayStart(vn.date)}&limit=5000`);
      const nag = new Map<number, number>();
      for (const p of pl) if (!p.clicked_at) for (const id of p.job_ids || []) nag.set(id, (nag.get(id) || 0) + 1);
      const hit = over.filter((j) => now - Date.parse(j.due_at) >= escMin * 60000 || (nag.get(j.id) || 0) >= escNags);
      // gộp việc của cả ca
      const groups = new Map<string, any[]>();
      // D122 thẻ gộp: các dòng còn thiếu của 1 thẻ (NV + loại + ngày) → 1 mục "🌙 Cuối ca — còn 2 mục: …"; không báo việc nhắc đăng ký vệ sinh
      const CBN: Record<string, string> = { dau: "🌅 Đầu ca", tt: "📣 Truyền thông", td: "🎯 Thi đua", vs: "🧹 Vệ sinh tuần", cuoi: "🌙 Cuối ca", vscn: "🧽 Vệ sinh cuối ngày" };
      for (const j of hit) {
        if (j.combo?.k === "nhac") continue;
        const k = j.combo?.k && CBN[j.combo.k] ? `c:${j.staff_id}:${j.combo.k}:${vn.date}` : j.group_key || "j" + j.id;
        groups.set(k, [...(groups.get(k) || []), j]);
      }
      const items: Item[] = [], lines: { staff: string[]; text: string }[] = [];
      for (const [k, l] of groups) {
        const cb = k.startsWith("c:") ? CBN[l[0].combo.k] : "";
        if (cb) l.splice(0, l.length, { ...l[0], title: `${cb} — còn ${l.length} mục: ${l.map((x) => String(x.title).slice(0, 40)).join(", ")}`.slice(0, 200) });
        const j = l[0], who = l.map((x) => x.staff_id), late = Math.floor((now - Date.parse(j.due_at)) / 60000);
        const n = Math.max(...l.map((x) => nag.get(x.id) || 0));
        const whoTxt = who.length > 1 ? `Ca (${who.map(name).join(", ")})` : name(j.staff_id);
        items.push({ key: "late:" + k, kind: "late", staff_id: j.staff_id, job_id: j.id, title: j.title,
          detail: `${who.length > 1 ? whoTxt : full(j.staff_id)} · hạn ${hmOf(j.due_at)} · trễ ${late} phút${n ? ` · đã nhắc ${n} lần chưa mở` : ""}`, data: { staff: who, due: j.due_at } });
        lines.push({ staff: who, text: `• ${whoTxt}: ${j.title} (hạn ${hmOf(j.due_at)}${n ? `, nhắc ${n} lần chưa mở` : ""})` });
      }
      await addItems(items);
      const slot = curSlot(slots, vn.hm);
      const by = new Map<string, string[]>();
      for (const ln of lines) for (const b of await bosses(vn.date, ln.staff, slot)) by.set(b, [...(by.get(b) || []), ln.text]);
      if (by.size) await pushMany([...by.entries()].map(([staff_id, l]) => ({ staff_id, data: { title: `🚨 ${l.length} việc quá hạn chưa nộp`, body: l.slice(0, 5).join("\n"), url: APP + "#duyet", tag: "agent-late", kind: "escalate", jobs: hit.map((j) => j.id) } as PushData })));
      for (let i = 0; i < hit.length; i += 150) await rest(`jobs?id=in.(${hit.slice(i, i + 150).map((j) => j.id).join(",")})`, { method: "PATCH", body: JSON.stringify({ escalated_at: nowIso }) });
      out.escalated = hit.length;
    }
    // việc trễ đã nộp / đã xử lý → tự đóng mục trong hộp duyệt
    const open: any[] = await rest("agent_items?select=id,job_id&status=eq.open&kind=eq.late&job_id=not.is.null&limit=500");
    if (open.length) {
      const js: any[] = await rest(`jobs?select=id,status&id=in.(${open.map((x) => x.job_id).join(",")})`);
      const fin = open.filter((x) => js.find((j) => j.id === x.job_id)?.status === "done").map((x) => x.id);
      if (fin.length) await rest(`agent_items?id=in.(${fin.join(",")})`, { method: "PATCH", body: JSON.stringify({ status: "done", note: "NV đã nộp", decided_at: nowIso, decided_by: "tro-ly", updated_at: nowIso }) });
    }
  } catch (e) { out.lateError = String((e as Error).message).slice(0, 160); }

  // ---------- 1b. D13d: ảnh NV cam kết là ảnh chụp màn hình (tool nghi) → báo ngay trưởng ca / QL bấm vào kiểm tra ----------
  if (!quiet) try {
    // D28: AI xem ảnh trước (cả mục đang mở đã báo mà chưa qua AI) — đúng ảnh chụp màn hình thì tự duyệt (tối đa 4 mục / lượt), còn lại mới báo QL kèm nhận xét của AI
    let sc: any[] = await rest("agent_items?select=id,staff_id,job_id,title,data,detail,alerted_at&kind=eq.shot_check&status=eq.open&order=id&limit=80");
    const keep: any[] = []; let aiOk = 0, aiN = 0;
    for (const x of sc) {
      if (aiN >= 4 || String(x.detail || "").includes("🤖 AI")) { if (!x.alerted_at) keep.push(x); continue; }
      aiN++;
      const r = await shotAiCheck(x.data?.photos || []).catch((e) => ({ ok: false, why: "AI lỗi: " + String((e as Error).message).slice(0, 80) }));
      if (r.ok) {
        await rest(`agent_items?id=eq.${x.id}`, { method: "PATCH", body: JSON.stringify({ status: "done", note: "🤖 AI xem ảnh: đúng ảnh chụp màn hình — tự duyệt. " + r.why.slice(0, 300), decided_at: nowIso, decided_by: "tro-ly", alerted_at: nowIso, updated_at: nowIso }) });
        aiOk++;
      } else {
        await rest(`agent_items?id=eq.${x.id}`, { method: "PATCH", body: JSON.stringify({ detail: `${x.detail || ""} · 🤖 AI: ${r.why}`.slice(0, 900) }) });
        if (!x.alerted_at) keep.push(x);
      }
    }
    if (aiOk) out.shotAiOk = aiOk;
    sc = keep;
    if (sc.length) {
      const by = new Map<string, any[]>(), slot = curSlot(slots, vn.hm);
      for (const x of sc) for (const b of await bosses(vn.date, [x.staff_id], slot)) by.set(b, [...(by.get(b) || []), x]);
      await pushMany([...by.entries()].map(([staff_id, l]) => ({ staff_id, data: { title: `📱 ${l.length} ảnh báo cáo cần kiểm tra`, body: l.slice(0, 4).map((x) => `• ${name(x.staff_id)}: ${x.title}`).join("\n") + "\nNV cam kết đã báo cáo LINE — bấm để xem ảnh", url: APP + "#duyet", tag: "agent-shot", kind: "escalate", jobs: l.map((x) => x.job_id).filter(Boolean) } as PushData })));
      await rest(`agent_items?id=in.(${sc.map((x) => x.id).join(",")})`, { method: "PATCH", body: JSON.stringify({ alerted_at: nowIso }) });
      out.shotCheck = sc.length;
    }
  } catch (e) { out.shotError = String((e as Error).message).slice(0, 160); }

  // ---------- 1c. D32: NV xin dời Roadshow / dời hạn / miễn việc → báo ngay trưởng ca / QL vào 📥 Duyệt ----------
  if (!quiet) try {
    const rq: any[] = await rest("agent_items?select=id,staff_id,kind,title,detail&kind=in.(rs_move,req_delay,req_excuse,shift_fix,busy_ok)&status=eq.open&alerted_at=is.null&limit=50");
    if (rq.length) {
      const by = new Map<string, any[]>(), slot = curSlot(slots, vn.hm);
      for (const x of rq) for (const b of await bosses(vn.date, [x.staff_id], slot)) by.set(b, [...(by.get(b) || []), x]);
      const KN: Record<string, string> = { rs_move: "xin dời Roadshow", req_delay: "xin dời hạn", req_excuse: "xin miễn", shift_fix: "xin sửa ca", busy_ok: "xin bận / OFF" };
      await pushMany([...by.entries()].map(([staff_id, l]) => ({ staff_id, data: { title: `🙋 ${l.length} yêu cầu chờ duyệt`, body: l.slice(0, 4).map((x) => `• ${name(x.staff_id)} ${KN[x.kind] || ""}: ${x.detail || x.title}`.slice(0, 120)).join("\n"), url: APP + "#duyet", tag: "agent-req", kind: "escalate" } as PushData })));
      await rest(`agent_items?id=in.(${rq.map((x) => x.id).join(",")})`, { method: "PATCH", body: JSON.stringify({ alerted_at: nowIso }) });
      out.requests = rq.length;
    }
  } catch (e) { out.reqError = String((e as Error).message).slice(0, 160); }

  // ---------- 2. Hết ca: đối soát việc của khung ca ----------
  if (!quiet) try {
    for (const [i, s] of slots.entries()) {
      const [a, b] = String(s).split("-"), end = toMin(b), n = toMin(vn.hm);
      if (end < 0 || n < end || n >= end + 10) continue;
      if (!(await once(vn.date, "slotend-" + (i + 1)))) continue;
      const hh = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
      if (toMin(a) < 0) continue;
      const from = `${vn.date}T${hh(toMin(a))}:00+07:00`, to = `${vn.date}T${hh(end)}:00+07:00`;
      const left: any[] = await rest(`jobs?select=id,staff_id,title,due_at,group_key&status=eq.todo&excused=eq.false&info=eq.false&due_at=gte.${encodeURIComponent(from)}&due_at=lte.${encodeURIComponent(to)}&limit=300`);
      if (!left.length) continue;
      const seen = new Set<string>(), lines: string[] = [];
      for (const j of left) { const k = j.group_key || "j" + j.id; if (seen.has(k)) continue; seen.add(k); const who = left.filter((x) => (x.group_key || "j" + x.id) === k).map((x) => x.staff_id); lines.push(`• ${who.length > 1 ? "Ca (" + who.map(name).join(", ") + ")" : name(j.staff_id)}: ${j.title} (hạn ${hmOf(j.due_at)})`); }
      const to2 = await bosses(vn.date, [...new Set(left.map((j) => j.staff_id))], i + 1);
      await pushMany(to2.map((staff_id) => ({ staff_id, data: { title: `🔚 Hết ca ${i + 1}: còn ${lines.length} việc chưa nộp`, body: lines.slice(0, 5).join("\n"), url: APP + "#jobs", tag: "agent-slot", kind: "slotend", jobs: left.map((j) => j.id) } as PushData })));
      out.slotEnd = (out.slotEnd as number || 0) + lines.length;
    }
  } catch (e) { out.slotError = String((e as Error).message).slice(0, 160); }

  // ---------- 3. Canh lỗi hệ thống (15 phút 1 lần) ----------
  if (Number(vn.hm.slice(3)) % 15 < 5) try {
    const items: Item[] = [], tomorrow = addDays(vn.date, 1);
    if (vn.hm >= String(cfg.AGENT_SHIFT_CHECK || "20:00")) {
      const [sh, tpl]: any[][] = await Promise.all([rest(`shifts?select=staff_id&d=eq.${tomorrow}&limit=1`), rest("job_templates?select=id&active=eq.true&limit=1")]);
      if (!sh.length && tpl.length) items.push({ key: "no_shift:" + tomorrow, kind: "no_shift", urgent: true, needs_decision: false, title: `Chưa có lịch ca ngày mai (${tomorrow.slice(8)}/${tomorrow.slice(5, 7)})`, detail: "Chưa có lịch ca thì ngày mai tool không giao được việc lặp lại theo ca. Lịch phân ca theo tuần: bỏ file tuần sau vào Drive thư mục 02 trước 20:00 Chủ nhật (hoặc 🗓️ Ca làm việc → 📥 Lấy file)." });
    }
    // lịch ca đã có → đóng cảnh báo cũ
    const ns: any[] = await rest("agent_items?select=id,key&status=eq.open&kind=eq.no_shift");
    for (const x of ns) { const d = x.key.split(":")[1]; const h: any[] = await rest(`shifts?select=staff_id&d=eq.${d}&limit=1`); if (h.length) await rest(`agent_items?id=eq.${x.id}`, { method: "PATCH", body: JSON.stringify({ status: "done", note: "Đã có lịch ca", decided_at: nowIso, decided_by: "tro-ly" }) }); }
    const ran = new Set<string>();   // nhóm đã kiểm tra lượt này → mục cũ cùng nhóm không còn đúng thì tự đóng
    if (vn.hm >= String(cfg.AGENT_BI_CHECK || "09:30")) try {
      const BK: Record<string, string> = { store_revenue: "📈 Doanh thu siêu thị", store_contest: "🏆 Thi đua siêu thị", staff_card: "🪪 Thẻ NV" };
      const bi: any[] = await rest(`bi_files?select=status,name,kind,error,processed_at&processed_at=gte.${dayStart(vn.date)}&limit=200`);
      const bad = bi.filter((x) => x.status === "error");
      const bj: any[] = await rest(`jobs?select=staff_id,title,status,due_at&title=ilike.*${encodeURIComponent("ảnh BI")}*&due_at=gte.${dayStart(vn.date)}&due_at=lt.${dayStart(tomorrow)}&limit=50`).catch(() => []);
      const ST: Record<string, string> = { todo: "chưa nộp", done: "đã nộp", missed: "bỏ lỡ" };
      const jobLines = bj.filter((j) => !isTest(j.staff_id)).map((j) => `• ${full(j.staff_id)}: ${j.title} — hạn ${hmOf(j.due_at)}, ${ST[j.status] || j.status}`);
      if (!bi.length) {
        const last: any[] = await rest("bi_files?select=kind,processed_at&status=neq.error&processed_at=not.is.null&order=processed_at.desc&limit=200");
        const lk = Object.keys(BK).map((k) => { const x = last.find((r) => r.kind === k); return `${BK[k]}: ${x ? `${dm(vnParts(new Date(x.processed_at)).date)} ${hmOf(x.processed_at)}` : "chưa từng"}`; });
        items.push({ key: "bi:none:" + vn.date, kind: "bi", needs_decision: false, title: "Chưa có ảnh BI nào được đọc hôm nay",
          detail: [`Thư mục 00 chưa có ảnh mới nào đọc được hôm nay (kiểm tra lúc ${vn.hm}).`, `Lần đọc gần nhất — ${lk.join(" · ")}`,
            ...(jobLines.length ? ["Việc úp ảnh BI hôm nay:", ...jobLines] : ["Hôm nay không giao việc úp ảnh BI cho ai → QL tự úp ảnh doanh thu / thi đua / thẻ NV vào thư mục 00."])].join("\n") });
      } else if (bad.length)
        items.push({ key: "bi:err:" + vn.date, kind: "bi", needs_decision: false, title: `${bad.length} ảnh BI đọc lỗi hôm nay`,
          detail: [...bad.slice(0, 10).map((x) => `• ${x.name}${BK[x.kind] ? ` (${BK[x.kind]})` : ""}: ${String(x.error || "lỗi đọc").slice(0, 120)}`), "→ Mở Siêu thị → công cụ BI → Đọc lại, hoặc nhập tay."].join("\n") });
      ran.add("bi");
    } catch { /* bỏ qua */ }
    if (ctx.rtError) items.push({ key: "rt:" + vn.date, kind: "rt", urgent: true, needs_decision: false, title: "Không đọc được trang tính việc lặp lại", detail: ctx.rtError.slice(0, 300) });
    const todo: any[] = await rest(`jobs?select=staff_id,title,due_at&status=eq.todo&excused=eq.false&due_at=gte.${dayStart(vn.date)}&due_at=lt.${dayStart(tomorrow)}&order=due_at&limit=2000`);
    const ids = [...new Set(todo.map((x) => x.staff_id))].filter((id) => !isTest(id));
    if (ids.length) {
      const subs = new Set(((await rest(`push_subs?select=staff_id&staff_id=in.(${inList(ids)})`)) as any[]).map((x) => x.staff_id));
      const off = ids.filter((id) => !subs.has(id));
      if (off.length) items.push({ key: "no_push:" + vn.date, kind: "no_push", needs_decision: false, title: `${off.length} NV có việc nhưng chưa bật thông báo`,
        detail: [...off.map((id) => { const tl = [...new Set(todo.filter((j) => j.staff_id === id).map((j) => `${j.title} (${hmOf(j.due_at)})`))]; return `• ${full(id)}: ${tl.length} việc chưa nộp hôm nay — ${tl.slice(0, 3).join("; ")}${tl.length > 3 ? "; …" : ""}`; }),
          "→ Nhắc NV mở tool trên điện thoại → bấm 🔔 Bật thông báo (không bật thì nhắc việc không tới máy)."].join("\n"), data: { staff: off } });
    }
    ran.add("no_push");
    try {
      const cf = await rpc("_shift_conflicts", { p_from: vn.date, p_to: addDays(vn.date, 6) });
      const list = (Array.isArray(cf) ? cf : []).filter((c: any) => !isTest(c.staff_id));
      const hrs = (ss: number[]) => (ss || []).map((s) => slots[s - 1] || "ca " + s).join(", ");
      if (list.length) items.push({ key: `shift_conflict:${vn.date}`, kind: "shift_conflict", needs_decision: false, title: `${list.length} chỗ lịch ca trùng lịch bận / OFF (7 ngày tới)`,
        detail: [...list.slice(0, 15).map((c: any) => { const d = new Date(c.d + "T00:00:00Z"); return `• ${c.name || nm.get(c.staff_id) || c.staff_id} (${c.staff_id}): ${DOW[d.getUTCDay()]} ${dm(c.d)} xếp ca ${hrs(c.overlap?.length ? c.overlap : c.slots)} nhưng ${c.kind === "off" ? "đã đăng ký OFF" : "đăng ký bận" + (c.busy?.length ? " " + c.busy.join(", ") : "")}`; }),
          "→ Giao việc → 🗓️ Lịch ca (ô tô đỏ): đổi người hoặc xác nhận với NV."].join("\n") });
      ran.add("shift_conflict");
    } catch { /* bỏ qua */ }
    try {
      const st: any[] = await rest("bi_proposals?select=*&status=eq.pending&limit=50");
      const sl = st.filter((x) => !isTest(x.staff_id));
      if (sl.length) items.push({ key: `bi_stuck:${vn.date}`, kind: "bi_stuck", needs_decision: false, title: `${sl.length} thẻ số BI của NV đang kẹt chưa áp dụng`,
        detail: [...sl.slice(0, 12).map((x) => `• ${x.staff_id ? full(x.staff_id) : "Chưa nhận ra NV"}${x.month ? ` — tháng ${x.month}` : ""}${x.created_at ? ` — đọc ${dm(vnParts(new Date(x.created_at)).date)}` : ""}`), "→ Mở Quản lý → Duyệt số NV."].join("\n") });
      ran.add("bi_stuck");
    } catch { /* bỏ qua */ }
    // D19/D76: lịch làm việc PG tuần sau — T7, CN từ 18:00 nhắc PG chưa điền (hạn tự sửa 22:00 CN); quá hạn → Cần biết cho QL
    try {
      const pgDepts: string[] = (Array.isArray(cfg.PG_DEPTS) ? cfg.PG_DEPTS : ["PG"]).map(String);
      const pgs = staffAll.filter((s) => pgDepts.includes(s.dept));
      if (pgs.length && [6, 0, 1].includes(vn.dow)) {
        const mon = addDays(vn.date, vn.dow === 6 ? 2 : vn.dow === 0 ? 1 : 0);
        const have = new Set(((await rest(`pg_schedule?select=staff_id&d=gte.${mon}&d=lte.${addDays(mon, 6)}&limit=2000`)) as any[]).map((x) => x.staff_id));
        const miss = pgs.filter((s) => !have.has(s.id) && !isTest(s.id));
        if (miss.length && [6, 0].includes(vn.dow) && vn.hm >= "18:00" && vn.hm < "22:00" && (await once(vn.date, "pgweek-remind")))
          await pushMany(miss.map((s) => ({ staff_id: s.id, data: { title: "🗓️ Điền lịch làm việc tuần sau", body: `Hạn tự điền trước 22:00 Chủ nhật — Báo cáo → 🗓️ Lịch làm việc tuần sau (tuần ${mon.slice(8)}/${mon.slice(5, 7)})`, url: APP + "#report", tag: "pg-week", kind: "manual" } as PushData })));
        if (miss.length && ((vn.dow === 0 && vn.hm >= "22:00") || vn.dow === 1))
          items.push({ key: "pg_week:" + mon, kind: "pg_week", needs_decision: false, title: `${miss.length} PG chưa điền lịch làm việc tuần ${mon.slice(8)}/${mon.slice(5, 7)}`, detail: [...miss.map((s) => `• ${full(s.id)}: chưa điền lịch làm việc tuần ${mon.slice(8)}/${mon.slice(5, 7)}`), "→ Quá hạn 22:00 Chủ nhật (điền sau hạn phải QL duyệt). Xem: Giao việc → 🗓️ Lịch ca → 🗓️ Lịch PG tuần."].join("\n") });
      }
    } catch { /* bỏ qua */ }
    // D16: ai chưa đọc "Có gì mới" quá 2 ngày / chưa xong Nhập môn sau 3 ngày kể từ lần đầu mở tool
    if (vn.hm >= "09:00") try {
      const g = (await rest("guide_content?select=data&id=eq.1"))[0]?.data;
      if (!g) throw new Error("no guide");
      const [mem, gp]: any[][] = await Promise.all([rest("memberships?select=email,role,staff_id&active=eq.true"), rest("guide_progress?select=email,kind,item&limit=20000")]);
      const has = (e: string, k: string, i: string) => gp.some((x) => x.email === e && x.kind === k && x.item === i);
      const first = (e: string) => gp.find((x) => x.email === e && x.kind === "seen" && x.item === "first");
      const rk = (r: string) => (r === "owner" ? "gd" : r === "manager" ? "ql" : "nv");
      const RL: Record<string, string> = { owner: "Giám đốc", manager: "QL", staff: "NV" };
      const who = (m: any) => m.staff_id ? full(m.staff_id) : `${String(m.email).split("@")[0]} (${RL[m.role] || m.role}, chưa gắn mã NV)`;
      const d2 = addDays(vn.date, -2), d21 = addDays(vn.date, -21);
      const real = mem.filter((m) => !isTest(m.staff_id) && !/^test/i.test(String(m.email)));
      const unreadOf = (m: any) => (g.news || []).filter((n: any) => n.roles.includes(rk(m.role)) && n.date <= d2 && n.date >= d21 && !has(m.email, "news", n.id));
      const unread = real.filter((m) => first(m.email) && unreadOf(m).length);
      const noOb = real.filter((m) => { const f = first(m.email); return f && Date.parse(f.at) < now - 3 * 864e5 && !has(m.email, "onboard", "done"); });
      if (unread.length) items.push({ key: "guide_news:" + vn.date, kind: "guide", needs_decision: false, title: `${unread.length} người chưa đọc "Có gì mới" (quá 2 ngày)`,
        detail: [...unread.map((m) => `• ${who(m)}: chưa đọc ${unreadOf(m).map((n: any) => `"${n.title}" (${dm(n.date)})`).join(", ")}`), "→ Nhắc mở tool → 📖 Có gì mới → bấm ✅ Đã hiểu."].join("\n") });
      if (noOb.length) items.push({ key: "guide_onboard:" + vn.date, kind: "guide", needs_decision: false, title: `${noOb.length} người chưa xong bài Nhập môn`,
        detail: [...noOb.map((m) => `• ${who(m)}: mở tool lần đầu ${dm(vnParts(new Date(first(m.email).at)).date)}, chưa xong Nhập môn`), "→ 📖 Hướng dẫn → ✅ Nhập môn."].join("\n") });
      ran.add("guide");
    } catch { /* bỏ qua */ }
    const added = await addItems(items);
    // 01/12: mục "cần biết" đã có → cập nhật danh sách mới nhất; nhóm đã kiểm tra mà mục cũ không còn đúng (đã úp ảnh BI, NV đã bật thông báo, đã đọc…) → tự đóng
    const newKeys = new Set(added.map((x) => x.key));
    for (const x of items) if (!x.urgent && !newKeys.has(x.key) && ran.has(x.kind))
      await rest(`agent_items?key=eq.${encodeURIComponent(x.key)}&status=eq.open`, { method: "PATCH", body: JSON.stringify({ title: x.title, detail: x.detail || "", data: x.data || {}, updated_at: nowIso }) }).catch(() => {});
    if (ran.size) {
      const keys = new Set(items.map((x) => x.key));
      const stale: any[] = await rest(`agent_items?select=id,key&status=eq.open&kind=in.(${[...ran].join(",")})&limit=200`).catch(() => []);
      const ids2 = stale.filter((x) => !keys.has(x.key)).map((x) => x.id);
      if (ids2.length) await rest(`agent_items?id=in.(${ids2.join(",")})`, { method: "PATCH", body: JSON.stringify({ status: "done", note: "Đã xử lý (trợ lý kiểm tra lại, tự đóng)", decided_at: nowIso, decided_by: "tro-ly", updated_at: nowIso }) });
      out.autoClosed = ids2.length;
    }
    const urgent = added.filter((x) => x.urgent);
    if (urgent.length) {
      const to = await leaders();
      await pushMany(to.map((staff_id) => ({ staff_id, data: { title: "⚠️ Trợ lý vận hành: cần xử lý gấp", body: urgent.map((x) => "• " + x.title).join("\n"), url: APP + "#duyet", tag: "agent-urgent", kind: "agent" } as PushData })));
      await rest(`agent_items?id=in.(${urgent.map((x) => x.id).join(",")})`, { method: "PATCH", body: JSON.stringify({ alerted_at: nowIso }) });
      alerts = urgent.map((x) => x.title);
    }
    out.health = added.length;
  } catch (e) { out.healthError = String((e as Error).message).slice(0, 160); }

  // ---------- 4. Hộp duyệt theo khung giờ ----------
  let digest: string | null = null;
  try {
    const times = digestTimes(cfg);
    const t = times.find((x) => toMin(vn.hm) >= toMin(x) && toMin(vn.hm) < toMin(x) + 15);
    if (t && (await once(vn.date, "digest-" + t))) {
      const pfOff = (await rest("settings?select=value&key=eq.PHOTO_FLAG_ON"))[0]?.value === false;   // tạm ẩn 🚩 gắn cờ ảnh
  const open: any[] = await rest("agent_items?select=id,kind,title,detail,urgent,needs_decision,digest_at,created_at&status=eq.open" + (pfOff ? "&kind=neq.photo_flag" : "") + "&order=urgent.desc,created_at&limit=300");
      const LABEL: Record<string, string> = { star_day: "⭐ Bot sao — sao kiếm / bị trừ trong ngày", clean_late: "🧹 Báo cáo vệ sinh trễ (NV phải đăng ký bổ sung 2 ngày — duyệt / miễn)", photo_flag: "🚩 Ảnh báo cáo bị gắn cờ (trùng / cũ / AI chấm không khớp)", shot_check: "📱 Ảnh báo cáo cần kiểm tra (NV cam kết)", guide: "📖 Hướng dẫn", sys: "🛠️ Lỗi chạy tự động", late: "⏰ Việc trễ — cho nộp bù / ghi trễ", req_delay: "🙋 NV xin dời hạn", rs_move: "🏃 NV xin dời Roadshow", req_excuse: "🙋 NV xin miễn việc", no_shift: "🗓️ Lịch ca", rt: "📄 Trang tính việc", bi: "📊 Ảnh BI", bi_stuck: "📊 Số BI kẹt", no_push: "🔕 Chưa bật thông báo", shift_conflict: "⚠️ Lịch ca trùng bận", weekly: "📈 Phân tích tuần" };
      // D14b: thưởng nóng / thưởng bán thêm / sửa báo cáo chờ duyệt (trước nằm riêng ở Quản lý) → cùng 1 hộp
      const [hb, xp, cr]: any[][] = await Promise.all([
        rest(`hot_bonuses?select=staff_id,item_name&status=eq.${encodeURIComponent("Chờ duyệt")}&limit=100`).catch(() => []),
        rest(`extra_proposals?select=staff_id,content&status=eq.${encodeURIComponent("Chờ duyệt")}&limit=100`).catch(() => []),
        rest("change_requests?select=staff_id,report_date&status=eq.pending&limit=100").catch(() => []),
      ]);
      const ql = [...hb.map((x) => ({ kind: "ql", needs_decision: true, title: `🔥 Thưởng nóng: ${name(x.staff_id)} · ${x.item_name}` })),
        ...xp.map((x) => ({ kind: "ql", needs_decision: true, title: `🎁 Bán thêm: ${name(x.staff_id)} · ${String(x.content || "").slice(0, 60)}` })),
        ...cr.map((x) => ({ kind: "ql", needs_decision: true, title: `✏️ Sửa báo cáo: ${name(x.staff_id)} · ${String(x.report_date).slice(8)}/${String(x.report_date).slice(5, 7)}` }))];
      LABEL.ql = "🛂 Thưởng nóng / bán thêm / sửa báo cáo";
      open.push(...ql);
      const need = open.filter((x) => x.needs_decision), info = open.filter((x) => !x.needs_decision);
      const L = [`📥 <b>TRỢ LÝ VẬN HÀNH · ${t} ${vn.date.slice(8)}/${vn.date.slice(5, 7)}</b>`, esc(String(cfg.STORE_NAME || "")), "",
        need.length ? `Cần anh/chị duyệt: <b>${need.length}</b> mục${info.length ? ` · cần biết: ${info.length}` : ""}` : `✅ Không có mục nào cần duyệt${info.length ? ` · cần biết: ${info.length}` : ""}`];
      const kinds = [...new Set(open.map((x) => x.kind))];
      for (const k of kinds) {
        const l = open.filter((x) => x.kind === k);
        // chi tiết nhiều dòng (ai · việc gì) → in đủ từng dòng dưới tiêu đề
        L.push("", `<b>${esc(LABEL[k] || k)}</b> (${l.length})`, ...l.slice(0, 8).flatMap((x) => {
          const d = x.detail && x.kind !== "weekly" ? String(x.detail) : "", dl = d.split("\n").filter((s) => s.trim());
          if (dl.length > 1) return [`${x.urgent ? "❗" : "•"} <b>${esc(x.title)}</b>`, ...dl.slice(0, 15).map((s) => "   " + esc(s.slice(0, 220))), ...(dl.length > 15 ? [`   … và ${dl.length - 15} dòng khác`] : [])];
          return [`${x.urgent ? "❗" : "•"} ${esc(x.title)}${d ? " — " + esc(d.slice(0, 300)) : ""}`];
        }));
        if (l.length > 8) L.push(`… và ${l.length - 8} mục khác`);
      }
      // CN, khung cuối: phân tích tuần
      if (vn.dow === 0 && t === times[times.length - 1]) {
        const wk = await weekly(vn.date, name);
        if (wk) { L.push("", ...wk.lines); await addItems([{ key: "weekly:" + vn.date, kind: "weekly", needs_decision: false, title: `Phân tích công việc tuần ${addDays(vn.date, -6).slice(8)}/${addDays(vn.date, -6).slice(5, 7)}–${vn.date.slice(8)}/${vn.date.slice(5, 7)}`, detail: wk.plain }]); }
      }
      L.push("", `Duyệt nhanh: ${APP}#duyet`);
      digest = L.join("\n");
      if (digest.length > 3900) digest = digest.slice(0, 3700).replace(/\n[^\n]*$/, "") + `\n… (còn nữa — xem đủ ở ${APP}#duyet)`;
      const ids = open.filter((x) => x.id).map((x) => x.id);
      if (ids.length) await rest(`agent_items?id=in.(${ids.join(",")})&digest_at=is.null`, { method: "PATCH", body: JSON.stringify({ digest_at: nowIso }) });
      if (need.length) {
        const to = await leaders();
        await pushMany(to.map((staff_id) => ({ staff_id, data: { title: `📥 ${need.length} mục chờ duyệt (${t})`, body: need.slice(0, 5).map((x) => "• " + x.title).join("\n"), url: APP + "#duyet", tag: "agent-digest", kind: "agent" } as PushData })));
      }
      out.digest = t;
    }
  } catch (e) { out.digestError = String((e as Error).message).slice(0, 160); }

  // ---------- 5. D115 tin tóm tắt cho QL: sáng QL_BRIEF_AM (08:30) · cuối ngày QL_BRIEF_PM (21:45) — kèm "🔔 Nên nhắc ai" (_remind_rank) ----------
  if (cfg.QL_BRIEF_ON !== false) try {
    const am = String(cfg.QL_BRIEF_AM || "08:30"), pm = String(cfg.QL_BRIEF_PM || "21:45");
    const inWin = (x: string) => toMin(vn.hm) >= toMin(x) && toMin(vn.hm) < toMin(x) + 15;
    const kind = inWin(am) ? "am" : inWin(pm) ? "pm" : null;
    if (kind && (await once(vn.date, "qlbrief-" + kind))) {
      const b = await qlBrief(kind, vn.date, nowIso, name, isTest);
      const to = await leaders();
      if (b && to.length) await pushMany(to.map((staff_id) => ({ staff_id, data: { title: b.title, body: b.body, url: APP + (kind === "am" ? "#today" : "#jobs"), tag: "ql-brief-" + kind, kind: "agent" } as PushData })));
      out.brief = kind;
    }
  } catch (e) { out.briefError = String((e as Error).message).slice(0, 160); }

  // D175: Telegram chỉ nhận hộp duyệt 1 lần, ở khung cuối ngày; các khung khác vẫn có thông báo đẩy
  Object.defineProperty(out, "digestText", { value: out.digest === lastSlot(cfg) ? digest : null, enumerable: false });
  Object.defineProperty(out, "alertText", { value: alerts.length ? `⚠️ <b>TRỢ LÝ VẬN HÀNH: CẦN XỬ LÝ GẤP</b>\n${alerts.map((a) => "• " + esc(a)).join("\n")}\n\nXem: ${APP}#duyet` : null, enumerable: false });
  return out;
}

// D115 nội dung tin tóm tắt QL (sáng: hôm nay + hôm qua; tối: hôm nay) — tên NV chỉ nằm trong nội dung thông báo, không in log
async function qlBrief(kind: "am" | "pm", date: string, nowIso: string, name: (id: string) => string, isTest: (id: string) => boolean) {
  const d0 = kind === "am" ? addDays(date, -1) : date;
  const [today, past, rank] = await Promise.all([
    rest(`jobs?select=staff_id,status,info&excused=eq.false&info=eq.false&due_at=gte.${dayStart(date)}&due_at=lt.${dayStart(addDays(date, 1))}&limit=3000`) as Promise<any[]>,
    rest(`jobs?select=staff_id,status,late_min,info,done_staff,group_key&excused=eq.false&info=eq.false&due_at=gte.${dayStart(d0)}&due_at=lt.${dayStart(addDays(d0, 1))}&limit=3000`) as Promise<any[]>,
    rpc("_remind_rank", { p_date: date }).catch(() => []) as Promise<any[]>,
  ]);
  const real = (l: any[]) => l.filter((j) => !isTest(j.staff_id));
  const P = real(past), T = real(today);
  const onTime = P.filter((j) => j.status === "done" && !Number(j.late_min)).length, late = P.filter((j) => j.status === "done" && Number(j.late_min) > 0).length;
  const miss = P.filter((j) => j.status === "missed"), open = P.filter((j) => j.status === "todo");
  const per = new Map<string, number>(); for (const j of [...miss, ...open]) per.set(j.staff_id, (per.get(j.staff_id) || 0) + 1);
  const bad = [...per.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id, n]) => `${name(id)} ${n}`).join(" · ");
  const cm = await commitColors(date).catch(() => null);
  const top = (Array.isArray(rank) ? rank : []).filter((r: any) => !isTest(r.staff_id)).slice(0, 3)
    .map((r: any) => `• ${short(r.name || r.staff_id)}: ${String((r.reasons || [])[0] || "").slice(0, 70)}`);
  const L: string[] = [];
  if (kind === "am") {
    L.push(`Hôm nay ${T.length} việc · ${new Set(T.map((j) => j.staff_id)).size} NV`);
    if (P.length) L.push(`Hôm qua: đúng hạn ${onTime}/${P.length}${late ? ` · trễ ${late}` : ""}${miss.length + open.length ? ` · bỏ lỡ ${miss.length + open.length}` : ""}${bad ? ` (${bad})` : ""}`);
  } else {
    const done = P.filter((j) => j.status === "done").length;
    L.push(`Đã nộp ${done}/${P.length}${late ? ` · trễ ${late}` : ""}${miss.length ? ` · bỏ lỡ ${miss.length}` : ""}${open.length ? ` · còn ${open.length} chưa nộp` : ""}`);
    if (bad) L.push(`Chưa xong: ${bad}`);
  }
  if (cm && cm.total) L.push(`🎯 Cam kết: 🟢${cm.g} 🟡${cm.y} 🔴${cm.r}${cm.none ? ` · chưa cam kết ${cm.none}` : ""}`);
  if (top.length) L.push(kind === "am" ? "🔔 Nên nhắc:" : "🔔 Nên nhắc mai:", ...top);
  if (!P.length && !T.length && !top.length) return null;
  return { title: kind === "am" ? `☀️ Sáng ${date.slice(8)}/${date.slice(5, 7)}: ${T.length} việc hôm nay` : `🌙 Cuối ngày ${date.slice(8)}/${date.slice(5, 7)}: nộp ${P.filter((j) => j.status === "done").length}/${P.length} việc`, body: L.join("\n") };
}
// Màu cam kết vòng đang chạy (giống bảng cam kết D113): 🟢 đạt · 🟡 gần (thiếu ≤ 30 điểm % hoặc dự kiến ≥ 75% mức cam kết) · 🔴 còn xa
async function commitColors(date: string) {
  const rd: any[] = await rest(`commit_rounds?select=id,next_date&round_date=lte.${date}&next_date=gte.${date}&order=round_date.desc,id.desc&limit=1`);
  if (!rd.length) return null;
  const rows: any[] = await rest(`commitments?select=status,target_pct,cur_pct,pct_now,cur_through,achieved_at&round_id=eq.${rd[0].id}&limit=2000`);
  const o = { total: rows.length, g: 0, y: 0, r: 0, none: 0 };
  for (const c of rows) {
    if (c.status === "pending" || c.status === "none") { o.none++; continue; }
    const tg = Number(c.target_pct), cur = c.cur_pct ?? c.pct_now;
    if (!(tg > 0) || cur == null) continue;
    if (c.achieved_at || Number(cur) >= tg) { o.g++; continue; }
    let pj = Number(cur);
    if (c.cur_through) { const day = Number(String(c.cur_through).slice(8, 10)), gap = Math.round((Date.parse(rd[0].next_date) - Date.parse(c.cur_through)) / 864e5); pj = pj + (pj / day) * Math.max(0, gap - 1); }
    if (tg - pj <= 30 || pj / tg >= 0.75) o.y++; else o.r++;
  }
  return o;
}

// Phân tích tuần (7 ngày tới hôm nay): ai hay trễ, việc nào hay trễ, khung giờ nào hay trễ → gợi ý
async function weekly(date: string, name: (id: string) => string) {
  const from = addDays(date, -6);
  const jobs: any[] = await rest(`jobs?select=staff_id,title,due_at,status,late_min,excused,group_key,done_staff&excused=eq.false&due_at=gte.${dayStart(from)}&due_at=lt.${dayStart(addDays(date, 1))}&limit=5000`);
  if (!jobs.length) return null;
  const bad = (j: any) => j.status === "missed" || (j.status === "done" && Number(j.late_min) > 0) || (j.status === "todo" && j.due_at < new Date().toISOString());
  const per = new Map<string, { n: number; b: number }>(), task = new Map<string, { n: number; b: number }>(), hour = new Map<string, { n: number; b: number }>();
  const add = (m: Map<string, { n: number; b: number }>, k: string, b: boolean) => { const x = m.get(k) || { n: 0, b: 0 }; x.n++; if (b) x.b++; m.set(k, x); };
  const seenG = new Set<string>();
  for (const j of jobs) {
    const b = bad(j);
    // việc cả ca đã nộp: chỉ tính cho người nộp; chưa nộp: tính cho cả ca
    if (!(j.group_key && j.status === "done" && j.done_staff && j.done_staff !== j.staff_id)) add(per, j.staff_id, b);
    const gk = j.group_key ? j.group_key : "j" + j.staff_id + j.due_at + j.title;
    if (seenG.has(gk)) continue; seenG.add(gk);
    add(task, j.title.replace(/^(Nộp bù: )/, ""), b);
    add(hour, vnParts(new Date(j.due_at)).hm.slice(0, 2) + "h", b);
  }
  const pct = (x: { n: number; b: number }) => Math.round((x.b * 100) / x.n);
  const topStaff = [...per.entries()].filter(([, x]) => x.b >= 2).sort((a, b) => b[1].b - a[1].b).slice(0, 5);
  const topTask = [...task.entries()].filter(([, x]) => x.n >= 2 && x.b >= 2).sort((a, b) => pct(b[1]) - pct(a[1])).slice(0, 5);
  const topHour = [...hour.entries()].filter(([, x]) => x.n >= 3 && x.b > 0).sort((a, b) => pct(b[1]) - pct(a[1])).slice(0, 3);
  const all = [...task.values()].reduce((a, x) => ({ n: a.n + x.n, b: a.b + x.b }), { n: 0, b: 0 });
  const tips: string[] = [];
  for (const [t, x] of topTask) if (pct(x) >= 50) tips.push(`"${t}" trễ ${pct(x)}% số lần → cân nhắc dời giờ hạn hoặc giao người khác (sửa trang tính)`);
  for (const [id, x] of topStaff) if (x.b >= 3) tips.push(`${name(id)} trễ ${x.b}/${x.n} việc → nhắc riêng / xem lại ca`);
  const lines = [`📈 <b>Phân tích tuần</b>: ${all.n} việc · trễ / bỏ lỡ ${all.b} (${pct(all)}%)`];
  if (topStaff.length) lines.push("Hay trễ: " + topStaff.map(([id, x]) => `${esc(name(id))} ${x.b}/${x.n}`).join(" · "));
  if (topTask.length) lines.push("Việc hay trễ: " + topTask.map(([t, x]) => `${esc(t)} ${pct(x)}%`).join(" · "));
  if (topHour.length) lines.push("Giờ hạn hay trễ: " + topHour.map(([h, x]) => `${h} ${pct(x)}%`).join(" · "));
  if (tips.length) lines.push("💡 Gợi ý:", ...tips.map((x) => "• " + esc(x)));
  const plain = lines.join("\n").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  return { lines, plain };
}
