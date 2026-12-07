// "Data readiness": says in plain words what an app's data really is, and checks the parts that make it real.
// An app that looks finished but keeps its records in the browser tab is the most common way a prototype lets someone down,
// so the first thing this does is name which of five cases the project is in. Reads the files only: no network, no model.
import { codeFiles } from './static-checks'
import { finish, fileText, type ActionContext, type ActionResult, type Finding } from './types'

export type DataMode = 'database-with-login' | 'database-no-login' | 'insert-only' | 'browser-only' | 'in-memory'

export const DATA_MODE_TEXT: Record<DataMode, string> = {
  'database-with-login': 'a real database with sign-in',
  'database-no-login': 'a real database, but no sign-in',
  'insert-only': 'a form that sends records in, with no way to read them back',
  'browser-only': 'the visitor\'s own browser, on that one device',
  'in-memory': 'sample data typed into the code, forgotten when the page reloads',
}

const SUPABASE_QUERY = /\bsupabase\w*\s*\.\s*from\(\s*['"`]([\w.]+)['"`]\s*\)/g
const SUPABASE_USED = /@supabase\/supabase-js|createClient\(\s*[^)]*supabase|\bsupabase\w*\s*\.\s*(from|auth)\b/
const REAL_AUTH = /\.auth\s*\.\s*(signInWithPassword|signUp|signInWithOtp|signInWithOAuth|getSession|getUser|onAuthStateChange)\b/
const INSERT_ONLY = /\/api\/(cloud|public)\/[\w/-]*|\bpublic_[a-z][a-z0-9_]*/
const BROWSER_STORE = /\b(localStorage|sessionStorage)\s*\.\s*setItem\(|\bindexedDB\b|\buse(Local|Session)Storage\b/
const SEED_ARRAY = /useState(?:<[^>]*>)?\(\s*\[\s*\{[\s\S]{0,400}?\bid\s*:/
const FAKE_PASSWORD = /\b(password|pass|pin)\s*={2,3}\s*['"`][^'"`]{2,}['"`]|['"`]admin123['"`]|\bpassword\s*:\s*['"`](admin|password|1234|12345|demo)['"`]/i

interface Table { name: string; rls: boolean; policies: string[]; hasOwner: boolean; ownerNeedsValue: boolean; file: string }

/** Every create table in the project, with whether row-level security is switched on, which policies exist and whether rows have an owner. */
export function readSchema(sources: [string, string][]): Table[] {
  const tables = new Map<string, Table>()
  for (const [file, text] of sources) {
    for (const m of text.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?["`]?(\w+)["`]?\s*\(([\s\S]*?)\)\s*;/gi)) {
      const body = m[2]
      const owner = /\b(user_id|owner_id|created_by)\b[^,\n]*/i.exec(body)
      tables.set(m[1].toLowerCase(), { name: m[1], rls: false, policies: [], hasOwner: !!owner, ownerNeedsValue: !!owner && /not\s+null/i.test(owner[0]) && !/default\s+auth\.uid\(\)/i.test(owner[0]), file })
    }
  }
  for (const [, text] of sources) {
    for (const m of text.matchAll(/alter\s+table\s+(?:public\.)?["`]?(\w+)["`]?\s+enable\s+row\s+level\s+security/gi)) { const t = tables.get(m[1].toLowerCase()); if (t) t.rls = true }
    for (const m of text.matchAll(/create\s+policy\s+["`]?[^"`]*?["`]?\s+on\s+(?:public\.)?["`]?(\w+)["`]?([\s\S]*?);/gi)) { const t = tables.get(m[1].toLowerCase()); if (t) t.policies.push(m[2]) }
  }
  return [...tables.values()]
}

const SQL_FILE = /\.sql$/i

export function dataReadiness(ctx: ActionContext): ActionResult {
  const code = codeFiles(ctx.files, /\.(tsx?|jsx?|mjs|vue|svelte)$/).filter(([p]) => !/(^|\/)(supabase\/functions|api|server|scripts)\//.test(p) || /supabase/i.test(p))
  const all = code.map(([, t]) => t).join('\n')
  const sqlSources = Object.entries(ctx.files || {}).filter(([p]) => SQL_FILE.test(p) || /(^|\/)(schema|migrations?|supabase)\b/i.test(p)).map(([p, v]) => [p, fileText(v)] as [string, string])
  // Schema also commonly sits in a comment block of the generated code or in a markdown file.
  const inlineSql = [...Object.entries(ctx.files || {})].filter(([p]) => /\.(md|tsx?|ts)$/.test(p)).map(([p, v]) => [p, fileText(v)] as [string, string]).filter(([, t]) => /create\s+table/i.test(t))
  const sources = [...new Map([...sqlSources, ...inlineSql]).entries()]
  const tables = readSchema(sources)

  const usesSupabase = SUPABASE_USED.test(all)
  const realAuth = REAL_AUTH.test(all)
  const insertOnly = INSERT_ONLY.test(all) && /fetch\(|axios|\.post\(/.test(all)
  const browserOnly = BROWSER_STORE.test(all)
  const seeded = SEED_ARRAY.test(all)
  const mode: DataMode = usesSupabase ? (realAuth ? 'database-with-login' : 'database-no-login') : insertOnly ? 'insert-only' : browserOnly ? 'browser-only' : 'in-memory'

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
      else if (!t.policies.length) findings.push({ id: 'rls-no-policy', severity: 'medium', title: `Table "${t.name}" blocks everyone`, where, detail: 'Row-level security is on but there is no policy, so the app itself cannot read or write it either.', fix: 'Add a policy for the signed-in user.' })
      else if (t.policies.some(p => /using\s*\(\s*true\s*\)|with\s+check\s*\(\s*true\s*\)/i.test(p)) && t.hasOwner) findings.push({ id: 'policy-open', severity: 'high', title: `Table "${t.name}" holds people's records but its policy lets everyone in`, where, detail: 'A policy that says "true" matches every row, so one person can read another\'s records.', fix: 'Change it to compare the row owner with auth.uid().' })
      else passed.push(`"${t.name}": row-level security on, with a policy`)
      if (!t.hasOwner && realAuth && !/\bpublic_|settings|categories|plans|products|config/i.test(t.name)) findings.push({ id: 'no-owner-column', severity: 'low', title: `Table "${t.name}" does not record who owns each row`, where, detail: 'With sign-in, a table of personal records normally has a user_id column so each person only reaches their own.', fix: 'Add user_id uuid references auth.users and a policy that uses it, unless this table is meant to be shared.' })
      if (t.ownerNeedsValue) {
        const re = new RegExp(`\\.from\\(\\s*['"\`]${t.name}['"\`]\\s*\\)\\s*\\.insert\\(([\\s\\S]{0,300}?)\\)`, 'gi')
        for (const m of all.matchAll(re)) if (!/user_id|owner_id|created_by/.test(m[1])) { findings.push({ id: 'insert-no-owner', severity: 'medium', title: `Saving to "${t.name}" does not set the owner`, where: t.name, detail: 'The table needs a user_id on every row, but this save does not send one, so it will be refused.', fix: 'Send the signed-in user\'s id with each new record, or give the column a default of auth.uid().' }); break }
      }
    }
    for (const q of queried) if (tables.length && !tables.some(t => t.name.toLowerCase() === q)) findings.push({ id: 'table-missing', severity: 'medium', title: `The code reads "${q}" but no file creates it`, detail: 'Either the table exists only in your database and is missing from the project, or the name is wrong.', fix: 'Add its schema to the project so a copy of the app can be set up from scratch.' })
  }

  const summary = `Your app keeps its data in ${DATA_MODE_TEXT[mode]}.${findings.length ? ` ${findings.length} thing${findings.length === 1 ? '' : 's'} to look at.` : ' Nothing to fix in the files read.'}`
  const extra = ['## Where your data lives', '', `- ${DATA_MODE_TEXT[mode][0].toUpperCase()}${DATA_MODE_TEXT[mode].slice(1)}`, `- Tables found in the project: ${tables.length ? tables.map(t => t.name).join(', ') : 'none'}`, `- Real sign-in in the code: ${realAuth ? 'yes' : 'no'}`].join('\n')
  return finish('data-ready', 'Data readiness', summary, findings, passed, ['Whether your live database matches these files: the policies may not have been applied (use the row-level security scan against the connected database)', 'Whether records really survive a reload: that needs the app opened in a browser', 'Email confirmation, password rules and rate limits set in your database dashboard'], { extra })
}
