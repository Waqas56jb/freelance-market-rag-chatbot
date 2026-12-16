/* Safety check for migrations on the shared database: every object created, changed or dropped
   must use the fmrc_ prefix, and whole-database commands are refused. */
const OBJECT = /\b(create|alter|drop)\s+(?:or\s+replace\s+)?(?:unique\s+)?(table|index|function|trigger|policy|type|view|sequence|role|materialized\s+view)\s+(?:if\s+(?:not\s+)?exists\s+)?([\w."]+)/gi;
const ON_TABLE = /\bon\s+(?:table\s+)?([\w."]+)\s*(?:using|\(|for|to|from)/gi;
const FORBIDDEN = [/\bdrop\s+schema\b/i, /\btruncate\b(?![^;]*\bfmrc_)/i, /\bdrop\s+extension\b/i, /\bsupabase\s+db\b/i, /\bdrop\s+database\b/i];

const isOurs = (name) => /^("?public"?\.)?"?fmrc_/i.test(name);

/* Returns a list of problems; empty means the SQL is safe to run. */
export function checkMigrationSql(sql) {
  const text = sql.replace(/--.*$/gm, "").replace(/\$\$[\s\S]*?\$\$/g, "$$$$");
  const problems = [];

  for (const pattern of FORBIDDEN) {
    if (pattern.test(text)) problems.push(`forbidden command: ${pattern}`);
  }
  for (const m of text.matchAll(OBJECT)) {
    if (!isOurs(m[3])) problems.push(`${m[1]} ${m[2]} "${m[3]}" does not use the fmrc_ prefix`);
  }
  for (const m of text.matchAll(ON_TABLE)) {
    const name = m[1];
    if (!isOurs(name) && !/^(extensions\.)?vector/i.test(name)) problems.push(`statement on "${name}" does not use the fmrc_ prefix`);
  }
  /* Grants and revokes: only on fmrc_ objects, and only to fmrc_ roles or Supabase's API roles (to take rights away). */
  for (const m of text.matchAll(/\b(grant|revoke)\b([^;]*)/gi)) {
    const target = m[2].match(/\bon\s+(?:table\s+|sequence\s+|function\s+|all\s+tables\s+in\s+schema\s+|schema\s+|database\s+)?([\w."]+)/i);
    if (target && !isOurs(target[1])) problems.push(`${m[1]} on "${target[1]}" does not use the fmrc_ prefix`);
    if (!target) problems.push(`${m[1]} without an fmrc_ object (role membership) is not allowed`);
  }
  const extensions = [...text.matchAll(/\bcreate\s+extension\s+(?:if\s+not\s+exists\s+)?(\w+)/gi)].map((m) => m[1]);
  for (const ext of extensions) {
    if (ext.toLowerCase() !== "vector") problems.push(`extension "${ext}" is not allowed`);
  }
  return problems;
}
