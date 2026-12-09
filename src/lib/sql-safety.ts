// A guard for the SQL a build or an edit wants to run against someone's live database. Every build used to run its SQL
// automatically, so one edit that renamed a table or dropped a column could wipe customer records with no warning.
// Anything that destroys data or switches off protection is held back and explained; the normal additive SQL a build
// writes (create table if not exists, add column, enable row level security, create policy) runs as before.

export interface SqlRisk { statement: string; kind: 'destroys-data' | 'weakens-security'; reason: string }

/** Splits on semicolons that are not inside quotes, dollar-quoted bodies or comments. Comments are dropped. */
export function splitStatements(sql: string): string[] {
  const out: string[] = []
  let cur = ''
  let i = 0
  const n = sql.length
  while (i < n) {
    const c = sql[i]
    const two = sql.slice(i, i + 2)
    if (two === '--') { while (i < n && sql[i] !== '\n') i++; continue }
    if (two === '/*') { const end = sql.indexOf('*/', i + 2); i = end < 0 ? n : end + 2; cur += ' '; continue }
    if (c === "'" || c === '"') {
      const q = c; cur += c; i++
      while (i < n) { cur += sql[i]; if (sql[i] === q) { if (sql[i + 1] === q) { cur += sql[i + 1]; i += 2; continue } i++; break } i++ }
      continue
    }
    if (c === '$') {
      const m = /^\$[A-Za-z_]*\$/.exec(sql.slice(i))
      if (m) { const end = sql.indexOf(m[0], i + m[0].length); const stop = end < 0 ? n : end + m[0].length; cur += sql.slice(i, stop); i = stop; continue }
    }
    if (c === ';') { if (cur.trim()) out.push(cur.trim()); cur = ''; i++; continue }
    cur += c; i++
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

const ident = String.raw`(?:"[^"]+"|[\w.]+)`
const name = (s: string | undefined) => (s ?? '').replace(/"/g, '').replace(/^public\./, '')
const PROTECTED_SCHEMA = /\b(auth|storage|supabase_[a-z_]+|vault|extensions)\./

/** The statements in this SQL that would destroy data or weaken protection. Empty means it is safe to run automatically. */
export function sqlRisks(sql: string): SqlRisk[] {
  const risks: SqlRisk[] = []
  for (const raw of splitStatements(sql)) {
    const s = raw.replace(/\s+/g, ' ').trim()
    const l = s.toLowerCase()
    const short = s.length > 140 ? s.slice(0, 137) + '...' : s
    const add = (kind: SqlRisk['kind'], reason: string) => risks.push({ statement: short, kind, reason })
    let m: RegExpExecArray | null
    if ((m = new RegExp(`^drop\\s+(table|schema|database)\\s+(?:if\\s+exists\\s+)?(${ident})`, 'i').exec(s))) {
      add('destroys-data', m[1].toLowerCase() === 'table' ? `Deletes the table "${name(m[2])}" and every record in it.` : `Deletes the whole ${m[1].toLowerCase()} "${name(m[2])}" and everything in it.`)
    } else if ((m = new RegExp(`^truncate\\s+(?:table\\s+)?(?:only\\s+)?(${ident})`, 'i').exec(s))) {
      add('destroys-data', `Empties the table "${name(m[1])}": every record is deleted.`)
    } else if ((m = new RegExp(`^delete\\s+from\\s+(?:only\\s+)?(${ident})`, 'i').exec(s)) && !/\bwhere\b/i.test(s)) {
      add('destroys-data', `Deletes every record in "${name(m[1])}", with no condition.`)
    } else if ((m = new RegExp(`^update\\s+(?:only\\s+)?(${ident})`, 'i').exec(s)) && !/\bwhere\b/i.test(s)) {
      add('destroys-data', `Changes every record in "${name(m[1])}", with no condition.`)
    } else if ((m = new RegExp(`^alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?(${ident})\\s+(.*)$`, 'i').exec(s))) {
      const rest = m[2]
      for (const d of rest.matchAll(new RegExp(`\\bdrop\\s+column\\s+(?:if\\s+exists\\s+)?(${ident})`, 'gi'))) add('destroys-data', `Removes the column "${name(d[1])}" from "${name(m[1])}" and everything stored in it.`)
      for (const d of rest.matchAll(new RegExp(`\\balter\\s+column\\s+(${ident})\\s+(?:set\\s+data\\s+)?type\\b`, 'gi'))) add('destroys-data', `Changes the type of "${name(d[1])}" in "${name(m[1])}", which can lose or reject existing values.`)
      if (/\bdisable\s+row\s+level\s+security\b/i.test(rest)) add('weakens-security', `Turns off the protection that keeps people out of each other's records on "${name(m[1])}".`)
      if (/\bno\s+force\s+row\s+level\s+security\b/i.test(rest)) add('weakens-security', `Weakens row-level protection on "${name(m[1])}".`)
    } else if ((m = new RegExp(`^create\\s+policy\\s+(?:"[^"]*"|\\S+)\\s+on\\s+(${ident})\\s*(.*)$`, 'i').exec(s))) {
      const rest = m[2]
      const writes = /\bfor\s+(all|insert|update|delete)\b/i.test(rest) || !/\bfor\s+select\b/i.test(rest)
      if (writes && /\b(using|with\s+check)\s*\(\s*true\s*\)/i.test(rest)) add('weakens-security', `Lets anyone, signed in or not, change records in "${name(m[1])}".`)
    } else if (/^grant\b/i.test(s) && /\b(insert|update|delete|all)\b/i.test(s) && /\bto\s+[^;]*\b(anon|public)\b/i.test(s)) {
      add('weakens-security', 'Lets anyone on the internet change records, not just signed-in people.')
    }
    if (PROTECTED_SCHEMA.test(l) && /^(drop|alter|truncate|delete|update)\b/.test(l) && !risks.some(r => r.statement === short)) add('destroys-data', 'Changes the sign-in or file-storage system itself, which would affect every user.')
  }
  return risks
}

/** The message shown instead of running risky SQL. Plain words, what was and was not done. */
export function riskMessage(risks: SqlRisk[]): string {
  const lines = risks.slice(0, 8).map(r => `- ${r.reason}`)
  return [
    'I did not run the database changes from this edit, because some of them could destroy data or weaken protection:',
    '',
    ...lines,
    ...(risks.length > 8 ? [`- and ${risks.length - 8} more`] : []),
    '',
    'Nothing in your database was changed. If you really want these changes, back up your data first (Supabase dashboard, Database, Backups), then run the SQL below yourself in the SQL editor. If you did not expect this, tell me to keep the existing data and make the change without deleting anything.',
  ].join('\n')
}
