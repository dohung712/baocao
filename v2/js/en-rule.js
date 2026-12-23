// D137 Tiếng Anh Topzone: ai được học (tách riêng cho nhẹ, app.js nạp ngay lúc mở tool)
import { S, setting, staffById, isManager } from "./store.js";

export const enRule = () => ({ on: true, from: "2026-12-24", hm: "23:00", dept: "Topzone", days: 30, pass: 80, ...(setting("EN_RULE", {}) || {}) });
export const isLearner = () => { const r = enRule(); return r.on !== false && !isManager() && staffById(S.me?.staff_id)?.dept === r.dept; };
export const enPage = () => (isManager() ? enRule().on !== false : isLearner());
