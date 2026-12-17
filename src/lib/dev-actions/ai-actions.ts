// The three actions that use a model. The model call is injected, so tests run without one and the route supplies the real one.
// Each writes drafts into the project. Nothing is saved until the person saves the result.
import { tellsIn } from '../pipeline/slop-gate'
import { codeFiles } from './static-checks'
import { finish, fileText, type ProjectFiles, type ActionContext, type ActionResult, type Finding } from './types'

export type Generate = (opts: { system: string; user: string; schema: Record<string, unknown>; model: 'code' | 'cheap'; maxTokens: number }) => Promise<unknown>

/** The project as the model sees it: the paths, and the head of the files that say what it does. Capped so the cost is predictable. */
export function projectDigest(ctx: ActionContext, limit = 24_000): string {
  const out: string[] = [`Project name: ${ctx.name}`, `Files: ${Object.keys(ctx.files).filter(p => !/node_modules|docs\/wyber/.test(p)).slice(0, 80).join(', ')}`]
  let used = out.join('\n').length
  const priority = (p: string) => (/readme|prd|package\.json|schema|\.sql$|types?\.ts|App\.tsx|page\.tsx|layout\.tsx|route\.ts/i.test(p) ? 0 : 1)
  const entries = codeFiles(ctx.files, /\.(tsx?|jsx?|sql|json|md|html)$/).sort((a, b) => priority(a[0]) - priority(b[0]) || a[0].length - b[0].length)
  for (const [path, text] of entries) {
    if (used > limit) break
    if (/(^|\/)(package-lock|pnpm-lock|yarn\.lock)/.test(path)) continue
    const head = text.slice(0, 2500)
    out.push(`\n--- ${path} ---\n${head}`)
    used += head.length + path.length + 12
  }
  return out.join('\n')
}

const NO_INVENTING = 'Use only facts found in the project. Never invent features, prices, numbers, customers, quotes or founder stories. If something is not in the project, leave it out.'

const asRecord = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})
const str = (v: unknown, max = 8000) => (typeof v === 'string' ? v.slice(0, max) : '')

// ── Launch kit ───────────────────────────────────────────────────────────────

const KIT_SCHEMA = { type: 'object', additionalProperties: false, required: ['productHuntTagline', 'productHuntDescription', 'productHuntFirstComment', 'linkedin', 'xThread', 'pressRelease', 'faq'], properties: { productHuntTagline: { type: 'string' }, productHuntDescription: { type: 'string' }, productHuntFirstComment: { type: 'string' }, linkedin: { type: 'string' }, xThread: { type: 'array', items: { type: 'string' } }, pressRelease: { type: 'string' }, faq: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['q', 'a'], properties: { q: { type: 'string' }, a: { type: 'string' } } } } } }

const KIT_SYSTEM = `You write launch copy for an app its maker has just built. The reader is the maker, who will post it.
${NO_INVENTING}
Voice: plain, specific, human, short sentences. No long dashes. No exclamation marks. No emoji. Never use: revolutionary, game-changer, seamless, unlock, elevate, supercharge, cutting-edge, next-level, excited to announce, thrilled.
productHuntTagline under 60 characters. productHuntDescription under 260 characters. productHuntFirstComment 80 to 140 words, written by the maker, saying what it does and one thing they would like feedback on.
linkedin 80 to 140 words, no hashtags beyond two. xThread is 4 to 6 posts, each under 270 characters.
pressRelease is a 250 to 350 word draft with a headline, a first paragraph with who, what and why now, two short paragraphs of detail, and a closing line that says who to contact. Leave the contact as [contact]. Do not invent a quote.
faq is 4 to 6 questions a first-time visitor would ask, answered from the project only.`

export async function launchKit(ctx: ActionContext, gen: Generate): Promise<ActionResult> {
  const raw = asRecord(await gen({ system: KIT_SYSTEM, user: projectDigest(ctx) + (ctx.publishedUrl ? `\nLive address: ${ctx.publishedUrl}` : ''), schema: KIT_SCHEMA, model: 'cheap', maxTokens: 3500 }))
  const thread = (Array.isArray(raw.xThread) ? raw.xThread : []).map(t => str(t, 280)).filter(Boolean)
  const faq = (Array.isArray(raw.faq) ? raw.faq : []).map(f => ({ q: str(asRecord(f).q, 200), a: str(asRecord(f).a, 600) })).filter(f => f.q && f.a)
  const link = ctx.publishedUrl ? `\n\nLive: ${ctx.publishedUrl}` : ''
  const files: Record<string, string> = {
    'docs/launch/PRODUCT_HUNT.md': `# Product Hunt\n\n**Tagline:** ${str(raw.productHuntTagline, 80)}\n\n**Description:** ${str(raw.productHuntDescription, 300)}\n\n## First comment\n\n${str(raw.productHuntFirstComment, 1200)}${link}\n`,
    'docs/launch/LINKEDIN.md': `# LinkedIn post\n\n${str(raw.linkedin, 1500)}${link}\n`,
    'docs/launch/X_THREAD.md': `# X thread\n\n${thread.map((t, i) => `${i + 1}/ ${t}`).join('\n\n')}${link}\n`,
    'docs/launch/PRESS_RELEASE.md': `# Press release draft\n\n${str(raw.pressRelease, 3000)}\n`,
    'docs/launch/FAQ.md': `# FAQ\n\n${faq.map(f => `**${f.q}**\n\n${f.a}`).join('\n\n')}\n`,
  }
  const findings: Finding[] = []
  for (const [path, text] of Object.entries(files)) {
    const tells = tellsIn(text)
    if (tells.length) findings.push({ id: 'copy-tell', severity: 'low', title: `Wording to review in ${path.split('/').pop()}`, where: path, detail: tells.map(t => t.reason).join('; '), fix: 'Rewrite those lines in your own words before you post.' })
  }
  return finish('launch-kit', 'Launch kit', `Five drafts written to docs/launch, built from what the project actually does.${findings.length ? ` ${findings.length} need a second look.` : ''}`, findings, [], ['Whether every claim is true: read each line before you post', 'Anything not in your files, such as pricing, users or press mentions', 'Images and screenshots'], { score: false, files, extra: `## Product Hunt tagline\n\n${str(raw.productHuntTagline, 80)}` })
}

// ── Tests and CI ─────────────────────────────────────────────────────────────

const TEST_SCHEMA = { type: 'object', additionalProperties: false, required: ['files', 'notes'], properties: { files: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['path', 'content'], properties: { path: { type: 'string' }, content: { type: 'string' } } } }, notes: { type: 'array', items: { type: 'string' } } } }

const TEST_SYSTEM = `You write automated tests for a small web project. Write tests with Vitest for plain functions and logic that exist in the files shown, and a React Testing Library smoke test only if the project already uses React.
Rules: test only functions and components that appear in the files you were given, import them by their real path, never invent an export. Prefer a few meaningful cases (normal input, empty input, a clear failure) over many shallow ones. Do not write tests that call a network or a real database. Put tests next to the code as name.test.ts or name.test.tsx. Do not add any dependency other than vitest, @testing-library/react, @testing-library/jest-dom and jsdom. notes lists what you did not cover and why, and the exact devDependencies to install.`

const CI = `name: tests
on:
  push:
  pull_request:
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm test --if-present
      - run: npm run build --if-present
`

const SAFE_PATH = /^(?!\/)(?!.*\.\.)[\w@./-]+\.(test|spec)\.(ts|tsx|js|jsx)$/

export async function writeTests(ctx: ActionContext, gen: Generate): Promise<ActionResult> {
  const raw = asRecord(await gen({ system: TEST_SYSTEM, user: projectDigest(ctx, 40_000), schema: TEST_SCHEMA, model: 'code', maxTokens: 8000 }))
  const files: Record<string, string> = {}
  const dropped: string[] = []
  for (const f of Array.isArray(raw.files) ? raw.files : []) {
    const path = str(asRecord(f).path, 200)
    const content = str(asRecord(f).content, 20_000)
    if (SAFE_PATH.test(path) && content.trim() && !(path in ctx.files)) files[path] = content
    else if (path) dropped.push(path)
  }
  if (!ctx.files['.github/workflows/tests.yml']) files['.github/workflows/tests.yml'] = CI
  const notes = (Array.isArray(raw.notes) ? raw.notes : []).map(n => str(n, 300)).filter(Boolean)
  const findings: Finding[] = []
  const testCount = Object.keys(files).filter(p => /\.(test|spec)\./.test(p)).length
  if (!testCount) findings.push({ id: 'no-tests', severity: 'medium', title: 'No usable tests came back', detail: 'The project may have no plain logic to test, or the model\'s files were rejected.', fix: 'Add logic in functions you can import, then run this again.' })
  if (dropped.length) findings.push({ id: 'tests-dropped', severity: 'info', title: `${dropped.length} file${dropped.length === 1 ? '' : 's'} not kept`, detail: `Rejected because the path was unsafe or would overwrite an existing file: ${dropped.slice(0, 3).join(', ')}.` })
  const extra = ['## To run these', '', '1. Download the project or push it to GitHub.', '2. Run `npm install -D vitest @testing-library/react @testing-library/jest-dom jsdom`.', '3. Add `"test": "vitest run"` to the scripts in package.json.', '4. Run `npm test`.', '', notes.length ? '## Model notes\n\n' + notes.map(n => `- ${n}`).join('\n') : ''].join('\n')
  return finish('tests-gen', 'Write tests and CI', `${testCount} test file${testCount === 1 ? '' : 's'} and a CI workflow ready to add.`, findings, [], ['The tests were not run. Run them yourself, and expect to fix some', 'Whether the tests cover the cases that matter most to you', 'End-to-end flows in a real browser'], { score: false, files, extra })
}

// ── Sample data ──────────────────────────────────────────────────────────────

const SEED_SCHEMA = { type: 'object', additionalProperties: false, required: ['tables', 'notes'], properties: { tables: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'rowsJson'], properties: { name: { type: 'string' }, rowsJson: { type: 'string' } } } }, notes: { type: 'array', items: { type: 'string' } } } }

const SEED_SYSTEM = `You write realistic sample data for a web app so it does not open empty.
Read the data shapes in the project (SQL, types, schema files, or the way the code reads and writes records) and produce 6 to 10 rows per table, with the exact column names the project uses. Make values plausible for the app's subject and varied: names, dates within the last 90 days, amounts that make sense. Use fake people only: example.com emails, no real phone numbers. If a table has foreign keys, reuse ids from the rows you wrote for the other table. If you cannot tell the columns of a table, leave that table out and say so in notes. For each table, rowsJson is the rows written as one JSON array of objects, as text.`

const rowsOf = (table: Record<string, unknown>): unknown[] => {
  if (Array.isArray(table.rows)) return table.rows
  try { const parsed = JSON.parse(String(table.rowsJson ?? '')); return Array.isArray(parsed) ? parsed : [] } catch { return [] }
}

export async function seedData(ctx: ActionContext, gen: Generate): Promise<ActionResult> {
  const raw = asRecord(await gen({ system: SEED_SYSTEM, user: projectDigest(ctx, 30_000), schema: SEED_SCHEMA, model: 'cheap', maxTokens: 6000 }))
  const tables = (Array.isArray(raw.tables) ? raw.tables : []).map(t => ({ name: str(asRecord(t).name, 60).replace(/[^\w]/g, ''), rows: rowsOf(asRecord(t)).slice(0, 12) })).filter(t => t.name && t.rows.length)
  const notes = (Array.isArray(raw.notes) ? raw.notes : []).map(n => str(n, 300)).filter(Boolean)
  const findings: Finding[] = []
  if (!tables.length) findings.push({ id: 'no-shape', severity: 'medium', title: 'Could not tell what records this app stores', detail: 'No schema, types or clear data reads were found.', fix: 'Add a schema, or connect a database, then run this again.' })
  const lit = (v: unknown): string => v === null || v === undefined ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? String(v) : typeof v === 'object' ? `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb` : `'${String(v).replace(/'/g, "''")}'`
  const ident = (s: string) => /^[A-Za-z_]\w*$/.test(s) ? s : ''
  const sql = tables.map(t => {
    const cols = [...new Set(t.rows.flatMap(r => Object.keys(asRecord(r)).filter(ident)))]
    if (!cols.length) return ''
    return `insert into ${t.name} (${cols.join(', ')}) values\n${t.rows.map(r => `  (${cols.map(c => lit(asRecord(r)[c])).join(', ')})`).join(',\n')};`
  }).filter(Boolean).join('\n\n')
  const files: Record<string, string> = {}
  if (tables.length) {
    files['seed/seed.json'] = JSON.stringify(Object.fromEntries(tables.map(t => [t.name, t.rows])), null, 2) + '\n'
    if (sql) files['seed/seed.sql'] = `-- Sample data, all made up. Run in the SQL editor of a test database, never on real data.\n${sql}\n`
  }
  return finish('seed-data', 'Realistic sample data', tables.length ? `${tables.length} table${tables.length === 1 ? '' : 's'} of sample rows written to the seed folder.` : 'No sample data could be written.', findings, [], ['Whether the columns match your live database exactly. Check before you run the SQL', 'Anything the app needs that is not a plain record, such as files', ...notes], { score: false, files })
}

// ── Release notes ────────────────────────────────────────────────────────────

export interface FileDiff { added: string[]; removed: string[]; changed: { path: string; plus: number; minus: number }[] }

const NOISE = /(^|\/)(node_modules|\.next|dist|docs\/wyber)\/|(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|CHANGELOG\.md)$/

/** Which files are new, gone or different between two versions of a project, with rough line counts for the different ones. */
export function diffFiles(before: ProjectFiles, after: ProjectFiles): FileDiff {
  const keep = (p: string) => !NOISE.test(p)
  const out: FileDiff = { added: [], removed: [], changed: [] }
  for (const p of Object.keys(after).filter(keep)) {
    if (!(p in before)) { out.added.push(p); continue }
    const a = fileText(before[p]); const b = fileText(after[p])
    if (a === b) continue
    const old = new Map<string, number>()
    for (const l of a.split('\n')) old.set(l, (old.get(l) ?? 0) + 1)
    let plus = 0
    for (const l of b.split('\n')) { const n = old.get(l) ?? 0; if (n > 0) old.set(l, n - 1); else plus++ }
    let minus = 0
    for (const n of old.values()) minus += n
    out.changed.push({ path: p, plus, minus })
  }
  for (const p of Object.keys(before).filter(keep)) if (!(p in after)) out.removed.push(p)
  return out
}

const NOTES_SCHEMA = { type: 'object', additionalProperties: false, required: ['title', 'added', 'changed', 'fixed', 'removed'], properties: { title: { type: 'string' }, added: { type: 'array', items: { type: 'string' } }, changed: { type: 'array', items: { type: 'string' } }, fixed: { type: 'array', items: { type: 'string' } }, removed: { type: 'array', items: { type: 'string' } } } }

const NOTES_SYSTEM = `You write a changelog entry for a web app from a list of what changed between two saved versions. The reader is the app's users, not its developers.
${NO_INVENTING}
You are given file paths with line counts and, for changed files, a few of the new lines. Say what a user would notice. If you cannot tell what a change does from what you were given, describe it by area ("updates to the checkout page") and do not guess. Do not mention file names unless there is no other way to say it.
title is 3 to 8 words. Each list item is one short sentence. Leave a list empty when there is nothing for it. Plain words, no long dashes, no exclamation marks, no emoji. Never use: revolutionary, seamless, supercharge, cutting-edge, next-level.`

export async function releaseNotes(ctx: ActionContext, gen: Generate): Promise<ActionResult> {
  if (!ctx.previousFiles) throw new Error('There is no saved version to compare with yet. Save a snapshot or a named restore point, make your changes, then run this again.')
  const prev = ctx.previousFiles
  const diff = diffFiles(prev, ctx.files)
  const total = diff.added.length + diff.removed.length + diff.changed.length
  if (!total) throw new Error('Nothing has changed since your last saved version.')
  const sample = (p: string) => {
    const old = new Set(fileText(prev[p]).split('\n'))
    const fresh = fileText(ctx.files[p]).split('\n').filter(l => l.trim() && !old.has(l)).slice(0, 25)
    return `--- ${p} ---\n${fresh.join('\n').slice(0, 1500)}`
  }
  const user = [
    `App: ${ctx.name}`,
    `Added files: ${diff.added.slice(0, 60).join(', ') || 'none'}`,
    `Removed files: ${diff.removed.slice(0, 60).join(', ') || 'none'}`,
    `Changed files: ${diff.changed.slice(0, 60).map(c => `${c.path} (+${c.plus} -${c.minus})`).join(', ') || 'none'}`,
    '',
    ...[...diff.added.slice(0, 6), ...diff.changed.slice(0, 8).map(c => c.path)].map(sample),
  ].join('\n').slice(0, 20_000)
  const raw = asRecord(await gen({ system: NOTES_SYSTEM, user, schema: NOTES_SCHEMA, model: 'cheap', maxTokens: 1500 }))
  const list = (v: unknown) => (Array.isArray(v) ? v : []).map(x => str(x, 220)).filter(Boolean).slice(0, 12)
  const sections: [string, string[]][] = [['Added', list(raw.added)], ['Changed', list(raw.changed)], ['Fixed', list(raw.fixed)], ['Removed', list(raw.removed)]]
  const date = new Date().toISOString().slice(0, 10)
  const title = str(raw.title, 80) || 'Updates'
  const entry = [`## ${date}: ${title}`, '', ...sections.filter(([, items]) => items.length).flatMap(([h, items]) => [`### ${h}`, ...items.map(i => `- ${i}`), ''])].join('\n')
  const existing = fileText(ctx.files['CHANGELOG.md']).replace(/^# Changelog\s*/i, '').trimStart()
  const files = { 'CHANGELOG.md': `# Changelog\n\n${entry}\n${existing}`.replace(/\n{3,}/g, '\n\n').trimEnd() + '\n' }
  const findings: Finding[] = []
  const tells = tellsIn(entry)
  if (tells.length) findings.push({ id: 'copy-tell', severity: 'low', title: 'Wording to review in the entry', where: 'CHANGELOG.md', detail: tells.map(t => t.reason).join('; '), fix: 'Rewrite those lines in your own words before you publish.' })
  const extra = ['## What changed', '', `- ${diff.added.length} added, ${diff.removed.length} removed, ${diff.changed.length} changed`, ...diff.changed.slice(0, 15).map(c => `- ${c.path}: +${c.plus} -${c.minus}`), '', '## Draft entry', '', entry].join('\n')
  return finish('release-notes', 'Release notes', `${total} file${total === 1 ? ' differs' : 's differ'} from your last saved version. A dated entry is ready to add to CHANGELOG.md.`, findings, [], ['Why a change was made: only the difference in the files was read', 'Changes outside the project files, such as database or settings changes', 'Whether the entry is true: read it before you publish'], { score: false, files, extra })
}
