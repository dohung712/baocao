// Tạo lại TOOL.md (bảng tra ngắn) từ docs/tool/*.md và docs/sql-index.md từ migrations.
// Dùng: node docs/tool-index.mjs      Đừng sửa tay TOOL.md: sửa dòng của mã trong docs/tool/<nhóm>.md rồi chạy lại.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const cut = (s, n) => ([...s].length > n ? [...s].slice(0, n - 1).join("").trimEnd() + "…" : s);
let out = `# Bảng tra chức năng (tự tạo bằng \`node docs/tool-index.mjs\`, đừng sửa tay)

Web: https://dohung712.github.io/baocao/v2/ · \`js/\` = \`v2/js/\`, \`pages/\` = \`v2/js/pages/\`
Lấy đúng 1 mã, không đọc cả file: \`grep -n "^| D11 |" docs/tool/*.md\` · Hàm SQL: \`grep "\\\`tên_hàm\\\`" docs/sql-index.md\`
Chưa biết mã: \`grep -i "từ khoá" TOOL.md\`. Luật tính, cài đặt, kỹ thuật: \`docs/luat-cai-dat.md\`.
`;
let n = 0;
for (const f of readdirSync(at("tool/")).filter((x) => x.endsWith(".md")).sort()) {
  const lines = readFileSync(at("tool/" + f), "utf8").split("\n");
  out += `\n## docs/tool/${f}: ${lines[0].replace(/^# /, "")}\n`;
  for (const l of lines) {
    const m = l.match(/^\|\s*([A-Z]\d+[a-z]?)\s*\|\s*(.*)$/);
    if (!m) continue;
    const bold = m[2].match(/^\*\*(.+?)\*\*/);
    const name = cut((bold ? bold[1] : m[2].split(/[|:(]/)[0]).replace(/[*`]/g, "").trim(), 60);
    const files = [...new Set(m[2].match(/[\w./-]*[\w-]+\.(?:js|ts|html)\b/g) || [])].slice(0, 2).join(", ");
    out += `${m[1]} · ${name}${files ? " · " + files : ""}\n`;
    n++;
  }
}
writeFileSync(at("../TOOL.md"), out);
const sql = execFileSync("node", [at("../supabase/scripts/fn-index.mjs")], { encoding: "utf8" });
writeFileSync(at("sql-index.md"), "# Hàm / bảng SQL → migration mới nhất (chỉ grep, đừng đọc cả file)\n`000720_x.sql` = `supabase/migrations/20261115000720_v2_x.sql`. Tạo lại: `node docs/tool-index.mjs`\n\n" + sql);
console.log(`TOOL.md: ${n} mã, ${[...out].length} ký tự`);
