// "Data readiness": says in plain words what an app's data really is, and checks the parts that make it real.
// An app that looks finished but keeps its records in the browser tab is the most common way a prototype lets someone down,
// so the first thing this does is name which of five cases the project is in. Reads the files only: no network, no model.
import { splitStatements } from '../sql-safety'
import { codeFiles } from './static-checks'
import { finish, fileText, type ActionContext, type ActionResult, type Finding } from './types'

import { dataModeOf, REAL_AUTH, SUPABASE_USED, SEED_ARRAY, type DataMode } from '../data-mode'
export type { DataMode }

export const DATA_MODE_TEXT: Record<DataMode, string> = {
  'database-with-login': 'a real database with sign-in',
  'database-no-login': 'a real database, but no sign-in',
  'insert-only': 'a form that sends records in, with no way to read them back',
  'browser-only': 'the visitor\'s own browser, on that one device',
  'in-memory': 'sample data typed into the code, forgotten when the page reloads',
}

const SUPABASE_QUERY = /\bsupabase\w*\s*\.\s*from\(\s*['"`]([\w.]+)['"`]\s*\)/g
const FAKE_PASSWORD = /\b(password|pass|pin)\s*={2,3}\s*['"`][^'"`]{2,}['"`]|['"`]admin123['"`]|\bpassword\s*:\s*['"`](admin|password|1234|12345|demo)['"`]/i

interface Table { name: string; rls: boolean; policies: string[]; hasOwner: boolean; ownerNeedsValue: boolean; file: string; columns: string[]; revoked: string[] }

/** Columns that give a person power: whoever can write their own value can promote themselves. */
/** A policy that says "true" matches every row. One limited to the service role is not a hole: that role skips row-level security anyway. */
export const isOpenPolicy = (p: string): boolean =>
  /using\s*\(\s*true\s*\)|with\s+check\s*\(\s*true\s*\)/i.test(p) && !(/\bto\s+service_role\b/i.test(p) && !/\bto\s+[^;]*\b(anon|authenticated|public)\b/i.test(p))

export const POWER_COLUMNS =/^(role|roles|user_role|is_admin|is_staff|is_superuser|is_owner|is_premium|is_paid|plan|tier|credits|balance)$/i

/**
 * The tables a project ends up with, with whether row-level security is on, which policies are left and whether rows have an owner.
 * Files are read in name order, statement by statement, the way a database would run them, so a policy that a later migration drops or
 * replaces, a table it drops and a security switch it turns off all count. Reading each file on its own reported rules that were
 * already gone (22 stale "open policy" warnings on a project whose later migrations had locked them down).
 */
export function readSchema(sources: [string, string][]): Table[] {
  const tables = new Map<string, Table>()
  const policies = new Map<string, Map<string, string>>()
  const ident = /(?:public\.)?["`]?(\w+)["`]?/.source
  const polName = /(?:"([^"]+)"|[`']?([\w-]+)[`']?)/.source
  const re = {
    create: new RegExp(String.raw`create\s+table\s+(?:if\s+not\s+exists\s+)?${ident}\s*\(([\s\S]*)\)`, 'i'),
    dropTable: new RegExp(String.raw`drop\s+table\s+(?:if\s+exists\s+)?${ident}`, 'i'),
    rls: new RegExp(String.raw`alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?${ident}\s+(enable|disable)\s+row\s+level\s+security`, 'i'),
    addColumn: new RegExp(String.raw`alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?${ident}\s+add\s+column`, 'i'),
    column: /add\s+column\s+(?:if\s+not\s+exists\s+)?["`]?(\w+)["`]?([^,]*)/gi,
    policy: new RegExp(String.raw`create\s+policy\s+${polName}\s+on\s+${ident}([\s\S]*)`, 'i'),
    dropPolicy: new RegExp(String.raw`drop\s+policy\s+(?:if\s+exists\s+)?${polName}\s+on\s+${ident}`, 'i'),
    revoke: new RegExp(String.raw`revoke\s+update\s*\(([^)]*)\)\s+on\s+(?:table\s+)?${ident}`, 'i'),
  }
  const ordered = [...sources].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
  for (const [file, text] of ordered) {
    // A .sql file is split the way a database reads it. Anywhere else (a code file or a document the builder wrote the schema into) the SQL sits
    // inside comments, so the text is split on semicolons without removing them.
    for (const stmt of /\.sql$/i.test(file) ? splitStatements(text) : text.split(';')) {
      let m: RegExpExecArray | null
      if ((m = re.create.exec(stmt))) {
        const key = m[1].toLowerCase()
        if (/if\s+not\s+exists/i.test(stmt) && tables.has(key)) continue
        const body = m[2]
        const owner = /\b(user_id|owner_id|created_by)\b[^,\n]*/i.exec(body)
        tables.set(key, { name: m[1], rls: false, policies: [], hasOwner: !!owner, ownerNeedsValue: !!owner && /not\s+null/i.test(owner[0]) && !/default\s+auth\.uid\(\)/i.test(owner[0]), file, columns: body.split('\n').map(l => (/^\s*["`]?(\w+)["`]?\s+\w/).exec(l)?.[1]?.toLowerCase()).filter((c): c is string => !!c), revoked: [] })
        policies.set(key, new Map())
      } else if ((m = re.dropTable.exec(stmt))) {
        tables.delete(m[1].toLowerCase()); policies.delete(m[1].toLowerCase())
      } else if ((m = re.rls.exec(stmt))) {
        const t = tables.get(m[1].toLowerCase()); if (t) t.rls = m[2].toLowerCase() === 'enable'
      } else if ((m = re.addColumn.exec(stmt))) {
        const t = tables.get(m[1].toLowerCase())
        if (t) for (const c of stmt.matchAll(re.column)) {
          t.columns.push(c[1].toLowerCase())
          if (/^(user_id|owner_id|created_by)$/i.test(c[1])) { t.hasOwner = true; t.ownerNeedsValue = /not\s+null/i.test(c[2]) && !/default\s+auth\.uid\(\)/i.test(c[2]) }
        }
      } else if ((m = re.policy.exec(stmt))) {
        policies.get(m[3].toLowerCase())?.set(m[1] ?? m[2], m[4])
      } else if ((m = re.dropPolicy.exec(stmt))) {
        policies.get(m[3].toLowerCase())?.delete(m[1] ?? m[2])
      } else if ((m = re.revoke.exec(stmt))) {
        const t = tables.get(m[2].toLowerCase()); if (t) t.revoked.push(...m[1].split(',').map(c => c.replace(/["`\s]/g, '').toLowerCase()))
      }
    }
  }
  for (const [key, t] of tables) t.policies = [...(policies.get(key)?.values() ?? [])]
  return [...tables.values()]
}

const SQL_FILE = /\.sql$/i

/** Files people upload: are they kept anywhere real, and are they kept safely? Reads the code only; it cannot see the live storage bucket. */
export function uploadFindings(code: string, sql: string, findings: Finding[], passed: string[]): void {
  const takesFiles = /type\s*=\s*['"{`]+file\b|type:\s*['"]file['"]|\bFileReader\b|\bdataTransfer\.files\b|\be\.target\.files\b|\.files\?\.\[0\]|\.files\[0\]/.test(code)
  if (!takesFiles) return
  const toStorage = /\.storage\s*\.\s*from\(/.test(code) || /\/api\/public\/|cloud-insert|FormData\(\)/.test(code) && /\bfetch\(/.test(code)
  const asText = /readAsDataURL|btoa\(/.test(code)
  // A link made from text the app wrote (a CSV or file download) is not a kept upload, and a data-file import is read, not uploaded.
  const browserOnly = /createObjectURL\((?!\s*(new\s+Blob|blob\b))/i.test(code) || asText
  const fileInputs = code.match(/<input[^\n]*type=["']file["'][^\n]*/g) ?? []
  if (fileInputs.length && fileInputs.every(i => /accept=["'][^"']*\.(csv|json|xlsx?)/i.test(i))) return
  if (!toStorage && browserOnly) findings.push({ id: 'upload-not-saved', severity: 'medium', title: 'Uploaded files are not saved anywhere', detail: asText && /localStorage|sessionStorage/.test(code) ? 'Files are turned into text and kept in this one browser, which holds only a few megabytes and is lost if the person clears it.' : 'Files are shown on the page but never sent to storage, so they disappear on reload and nobody else can open them.', fix: 'Connect a database and ask the AI to upload files to its storage and keep each file\'s link with the record.' })
  else if (toStorage && asText && /\.from\(\s*['"`][\w.]+['"`]\s*\)\s*\.\s*(insert|upsert|update)\(/.test(code)) findings.push({ id: 'upload-in-database', severity: 'low', title: 'A file is stored as text inside a database row', detail: 'Large rows make every list slower and the database bigger and dearer.', fix: 'Upload the file to storage and save only its link in the row.' })
  if (/\.storage\s*\.\s*from\(/.test(code)) {
    if (sql && !/storage\.objects/i.test(sql)) findings.push({ id: 'storage-no-policy', severity: 'medium', title: 'The project does not say who may read or add files in storage', detail: 'No file here sets rules on storage.objects. Either uploads will be refused, or the bucket was made public by hand and anyone can open every file.', fix: 'Add storage policies for the signed-in user, and keep the bucket private unless the files are meant to be public.' })
    if (/getPublicUrl\(/.test(code) && /\b(invoice|passport|id.?card|aadhaar|contract|resume|cv|medical|kyc|statement)\b/i.test(code)) findings.push({ id: 'private-file-public-link', severity: 'high', title: 'Documents that look private are shared by a public link', detail: 'getPublicUrl gives a link that works for anyone who has it, with no sign-in.', fix: 'Keep that bucket private and use signed links that expire (createSignedUrl).' })
  }
  if (!/\.size\b/.test(code) && !/\baccept\s*=/.test(code)) findings.push({ id: 'upload-unchecked', severity: 'low', title: 'Uploads are not limited by type or size', detail: 'Nothing checks the file before it is sent, so a very large or unexpected file can be uploaded.', fix: 'Limit the types with accept and refuse files over a set size before uploading.' })
  else passed.push('Uploads check the file type or size')
}

export function dataReadiness(ctx: ActionContext): ActionResult {
  const code = codeFiles(ctx.files, /\.(tsx?|jsx?|mjs|vue|svelte)$/)
  const all = code.map(([, t]) => t).join('\n')
  const sqlSources = Object.entries(ctx.files || {}).filter(([p]) => SQL_FILE.test(p) || /(^|\/)(schema|migrations?|supabase)\b/i.test(p)).map(([p, v]) => [p, fileText(v)] as [string, string])
  // Schema also commonly sits in a comment block of the generated code or in a markdown file.
  const inlineSql = [...Object.entries(ctx.files || {})].filter(([p]) => /\.(md|tsx?|ts)$/.test(p)).map(([p, v]) => [p, fileText(v)] as [string, string]).filter(([, t]) => /create\s+table/i.test(t))
  const sources = [...new Map([...sqlSources, ...inlineSql]).entries()]
  const tables = readSchema(sources)

  const usesSupabase = SUPABASE_USED.test(all)
  // A table with security on and no policy is the right way to keep it server-only, which an app using the all-access key on its server does on purpose.
  const serverUses = /service_role|SERVICE_ROLE|createAdminClient|createServiceClient/.test(all)
  const realAuth = REAL_AUTH.test(all)
  const seeded = SEED_ARRAY.test(all)
  const mode: DataMode = dataModeOf(all)

  const findings: Finding[] = []
  const passed: string[] = []
  const queried = new Set<string>()
  for (const m of all.matchAll(SUPABASE_QUERY)) queried.add(m[1].toLowerCase().replace(/^public\./, ''))

  if (mode === 'in-memory') findings.push({ id: 'data-in-memory', severity: 'medium', title: 'Records are not saved anywhere', detail: `Your data is ${DATA_MODE_TEXT[mode]}${seeded ? ' (a list of sample records in the code)' : ''}. Add, edit or delete something, reload the page, and it is back to how it started. Nobody else can see what one person enters.`, fix: 'Connect a database and ask the AI to store these records in it. If this is only a design preview, you can leave it.' })
  if (mode === 'browser-only') findings.push({ id: 'data-browser-only', severity: 'medium', title: 'Records live only in this one browser', detail: `Your data is saved in ${DATA_MODE_TEXT[mode]}. It will not appear on another phone or computer, and it is lost if the person clears their browser data.`, fix: 'Connect a database if more than one person or device needs the same records.' })
  if (mode === 'insert-only') findings.push({ id: 'data-insert-only', severity: 'medium', title: 'Records can be sent in but not read back', detail: `Your data is ${DATA_MODE_TEXT[mode]}. That suits a contact or sign-up form, but not an app where people see their own records.`, fix: 'Connect a database with sign-in if people need to see, edit or delete what they entered.' })
  if (mode === 'database-no-login') findings.push({ id: 'no-login', severity: 'high', title: 'A database with no sign-in', detail: `Your app reads and writes a real database but nothing signs people in. Either everyone shares the same records, or the database is open to anyone who finds its address.`, fix: 'Ask the AI to add sign-up and sign-in with the database\'s own login, and to store each record against the person who made it.' })
  if (mode === 'database-with-login') passed.push('Real database and real sign-in: the app uses the database\'s own login, not a made-up one')

  for (const [path, text] of code) {
    if (FAKE_PASSWORD.test(text) && /\b(login|signin|sign.?in|auth)/i.test(path + text.slice(0, 4000))) findings.push({ id: 'fake-login', severity: 'high', title: 'Sign-in compares against a password written in the code', where: path, detail: 'Anyone who opens the page source can read it, so this protects nothing.', fix: 'Replace it with real sign-in from your database, checked on the server.' })
  }

  if (usesSupabase) {
    if (!tables.length) findings.push({ id: 'no-schema', severity: 'medium', title: 'The project does not contain the tables it reads', where: [...queried].slice(0, 3).join(', ') || undefined, detail: 'The code talks to a database, but no file here creates the tables. If your database does not have them already, every request will fail.', fix: 'Ask the AI to write the schema as a SQL file in the project, then run it in your database.' })
    for (const t of tables) {
      const where = `${t.file} (${t.name})`
      if (!t.rls) findings.push({ id: 'rls-off', severity: 'critical', title: `Table "${t.name}" has no row-level security`, where, detail: 'Without it, anyone with your public key can read and change every row in this table from their own browser.', fix: `Add: alter table ${t.name} enable row level security; and a policy that lets people reach only their own rows.` })
      else if (!t.policies.length) findings.push({ id: 'rls-no-policy', severity: serverUses ? 'low' : 'medium', title: `Table "${t.name}" blocks everyone`, where, detail: 'Row-level security is on but there is no policy, so the app itself cannot read or write it either.' + (serverUses ? ' If only your server code uses this table, that is the safe way to keep it.' : ''), fix: 'Add a policy for the signed-in user.' })
      else if (t.policies.some(isOpenPolicy) && t.hasOwner) findings.push({ id: 'policy-open', severity: 'high', title: `Table "${t.name}" holds people's records but its policy lets everyone in`, where, detail: 'A policy that says "true" matches every row, so one person can read another\'s records.', fix: 'Change it to compare the row owner with auth.uid().' })
      else passed.push(`"${t.name}": row-level security on, with a policy`)
      // The usual way a sign-in app is taken over: a table of people with a power column (role, plan, credits), and a policy that lets each person edit
      // their own row. That policy covers every column, so anyone can set their own role to admin from the browser.
      const ownerCanWrite = t.policies.some(pol => (/for\s+(all|update)\b/i.test(pol) || !/\bfor\s+(select|insert|delete)\b/i.test(pol)) && (/auth\.uid\(\)\s*=\s*(?:id|user_id|owner_id)\b|\b(?:id|user_id|owner_id)\s*=\s*auth\.uid\(\)/i).test(pol))
      for (const col of t.columns.filter(c => POWER_COLUMNS.test(c))) {
        if (ownerCanWrite && !t.revoked.includes(col)) findings.push({ id: 'role-self-escalation', severity: 'high', title: `People can change their own "${col}" on "${t.name}"`, where, detail: 'The rule that lets someone edit their own record also lets them edit this column, so anyone can give themselves an admin role, a paid plan or more credits from their browser.', fix: `Keep "${col}" out of the browser's reach: run revoke update (${col}) on ${t.name} from authenticated, and change it only from a server function or a table only the server can write.` })
      }
      if (!t.hasOwner && realAuth && !/\bpublic_|settings|categories|plans|products|config/i.test(t.name)) findings.push({ id: 'no-owner-column', severity: 'low', title: `Table "${t.name}" does not record who owns each row`, where, detail: 'With sign-in, a table of personal records normally has a user_id column so each person only reaches their own.', fix: 'Add user_id uuid references auth.users and a policy that uses it, unless this table is meant to be shared.' })
      if (t.ownerNeedsValue) {
        const re = new RegExp(`\\.from\\(\\s*['"\`]${t.name}['"\`]\\s*\\)\\s*\\.insert\\(([\\s\\S]{0,300}?)\\)`, 'gi')
        for (const m of all.matchAll(re)) if (!/user_id|owner_id|created_by/.test(m[1])) { findings.push({ id: 'insert-no-owner', severity: 'medium', title: `Saving to "${t.name}" does not set the owner`, where: t.name, detail: 'The table needs a user_id on every row, but this save does not send one, so it will be refused.', fix: 'Send the signed-in user\'s id with each new record, or give the column a default of auth.uid().' }); break }
      }
    }
    for (const q of queried) if (tables.length && !tables.some(t => t.name.toLowerCase() === q)) findings.push({ id: 'table-missing', severity: 'medium', title: `The code reads "${q}" but no file creates it`, detail: 'Either the table exists only in your database and is missing from the project, or the name is wrong.', fix: 'Add its schema to the project so a copy of the app can be set up from scratch.' })
  }

  uploadFindings(all, sources.map(([, t]) => t).join('\n'), findings, passed)

  const summary = `Your app keeps its data in ${DATA_MODE_TEXT[mode]}.${findings.length ? ` ${findings.length} thing${findings.length === 1 ? '' : 's'} to look at.` : ' Nothing to fix in the files read.'}`
  const extra = ['## Where your data lives', '', `- ${DATA_MODE_TEXT[mode][0].toUpperCase()}${DATA_MODE_TEXT[mode].slice(1)}`, `- Tables found in the project: ${tables.length ? tables.map(t => t.name).join(', ') : 'none'}`, `- Real sign-in in the code: ${realAuth ? 'yes' : 'no'}`].join('\n')
  return finish('data-ready', 'Data readiness', summary, findings, passed, ['Whether your live database matches these files: the policies may not have been applied (use the row-level security scan against the connected database)', 'Whether records really survive a reload: that needs the app opened in a browser', 'Email confirmation, password rules and rate limits set in your database dashboard'], { extra })
}
