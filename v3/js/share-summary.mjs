// Pure aggregation of Fanpage job evidence; no network or personal data.
export const FANPAGE_PREFIX = "[Fanpage]";
export const evidenceCount = j => Array.isArray(j.photos) ? j.photos.length : 0;
export const hasEvidence = j => j?.status === "done" && evidenceCount(j) > 0;
const stateOf = j => Number(j.late_min)>0 ? "late" : "done";
const groups = (note) => {
  const m = String(note || "").match(/^\s*Số nhóm\s*:\s*(\d{1,4})\s*$/im);
  return m ? Number(m[1]) : null;
};
export function shareSummary(jobs, now = Date.now()) {
  const posts = new Map(), people = new Map();
  for (const j of jobs) {
    if (j.excused || !String(j.title || "").toLowerCase().startsWith(FANPAGE_PREFIX.toLowerCase())) continue;
    // Một bài = tên việc + hạn; cùng người và bài chỉ lấy một lần.
    const key = JSON.stringify([String(j.title).trim(), j.due_at]);
    if (!posts.has(key)) posts.set(key, { title: j.title, due: j.due_at, by: new Map() });
    const by = posts.get(key).by, old = by.get(j.staff_id);
    if (!old || (hasEvidence(j) && !hasEvidence(old)) ||
      (hasEvidence(j) === hasEvidence(old) && String(j.done_at || "") > String(old.done_at || ""))) by.set(j.staff_id, j);
  }
  let totalGroups = 0, known = 0, completed = 0, assigned = 0, late = 0;
  const items = [...posts.values()].sort((a,b) => String(a.due).localeCompare(String(b.due))).map(p => {
    let n = 0, g = 0, k = 0, l = 0, o = 0;
    for (const j of p.by.values()) {
      const ok = hasEvidence(j);
      const isLate = ok && stateOf(j, now) === "late";
      const count = ok ? groups(j.note) : null;
      const person = people.get(j.staff_id) || { id: j.staff_id, n: 0, done: 0, groups: 0, known: 0, late: 0 };
      person.n++; if (ok) { n++; person.done++; } if (isLate) { l++; person.late++; }
      if (!ok && Date.parse(j.due_at) < now) o++;
      if (count !== null) { g += count; k++; person.groups += count; person.known++; }
      people.set(j.staff_id, person);
    }
    assigned += p.by.size; completed += n; totalGroups += g; known += k; late += l;
    return { title: p.title.slice(FANPAGE_PREFIX.length).trim(), due: p.due, assigned: p.by.size, done: n,
      groups: g, known: k, late: l, overdue: o, assignments: [...p.by.values()] };
  });
  return { posts: items, people: [...people.values()].sort((a,b) => b.done/b.n-a.done/a.n || b.groups-a.groups || String(a.id).localeCompare(String(b.id))), assigned, completed, totalGroups, known, late };
}
