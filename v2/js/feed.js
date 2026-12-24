// D149 (24/12/2026) Nguồn dữ liệu của trang nhân viên: mỗi nguồn tải riêng, có giới hạn giờ, lỗi thì tự tải lại (3, 8, 20, 60 giây).
//   feed(): lượt mới thay lượt cũ bị treo · fill(): chỉ vẽ lại ô có thay đổi (giữ mục đang mở), khỏi dựng lại cả trang mỗi phút
export const pause = (ms) => new Promise((r) => setTimeout(r, ms));
export function within(p, ms) {
  let t; const slow = new Promise((_, no) => { t = setTimeout(() => no(new TypeError(`Failed to fetch (quá ${Math.round(ms / 1000)} giây)`)), ms); });
  return Promise.race([Promise.resolve(p), slow]).finally(() => clearTimeout(t));
}
export const rows = async (q) => { const { data, error } = await q; if (error) throw error; return data; };   // câu hỏi Supabase: lỗi thì ném ra
const WAITS = [3, 8, 20, 60];
export function feed(load, paint, { max = 20e3, tries = Infinity } = {}) {
  let seq = 0, timer = null, n = 0, from = 0, again = false;
  const f = {
    busy: false, err: null,
    async run() {
      if (f.busy && Date.now() - from < 10e3) { again = true; return; }   // đang tải: xong thì tải thêm 1 lượt cho mới nhất
      const id = ++seq, live = () => id === seq;
      clearTimeout(timer); f.busy = true; from = Date.now(); again = false;
      try { await within(load(live), max); if (live()) { f.err = null; n = 0; } }
      catch (e) { if (live()) { f.err = e; if (n < tries) timer = setTimeout(f.run, WAITS[Math.min(n++, 3)] * 1000); } }
      if (!live()) return;
      f.busy = false; paint(); if (again) f.run();
    },
    stop() { seq++; clearTimeout(timer); f.busy = false; },
  };
  return f;
}
export function fill(box, k, html) {
  const el = box.querySelector(`[data-s="${k}"]`); if (!el || el._h === html) return;
  const open = new Map([...el.querySelectorAll("details[data-k]")].map((d) => [d.dataset.k, d.open]));
  el.innerHTML = html; el._h = html;
  el.querySelectorAll("details[data-k]").forEach((d) => { if (open.has(d.dataset.k)) d.open = open.get(d.dataset.k); });
}
export const slot = (k) => `<div class="sl" data-s="${k}"></div>`;
