// The 23 project files. Every one is written from something real: the project's code, what the person typed, or what
// was recorded as it happened. Nothing is guessed. A file with nothing to say says so, and says how to fill it in.
// They are made fresh when asked for, so they match the project as it is then. Safe for the browser.

import { buildExpoProject } from '../expo-project'
import { envNames, envExample, routesOf, tablesOf, packagesOf } from '@/lib/project-docs'
import { protectedPatterns } from '@/lib/protected-files'
import { PROJECT_RULES_TEMPLATE } from '@/lib/project-rules-template'
import { scanForExposedSecrets } from '@/lib/security-scan'
import { checkApp, findingsList, CHECKS_NOTE } from '@/lib/app-checks'

export const PROJECT_FILES_DIR = 'docs/wyber/'

export interface ProjectRecords {
  name: string
  files: Record<string, { content?: string } | string>
  /** What the person wrote in project knowledge. */
  knowledge: string
  /** The rolling summary WyberAi keeps of the project. */
  memory: string
  publishedUrl: string | null
  /** The person's own build and change requests, oldest first. */
  requests: { at: string; text: string }[]
  /** What was recorded as changed, oldest first. */
  changes: { at: string; asked: string; files: string[] }[]
  restorePoints: { at: string; label: string }[]
  builds: { at: string; stage: string; model: string }[]
  /** Errors the published app reported. Null when they could not be read, which is different from none. */
  errors: { at: string; message: string; count: number }[] | null
  /** What the first build already knew (brief, plan, data model), written from its own structured data. Shown only where the person has written nothing, and labelled as planned by WyberAi. */
  planned?: { purpose: string; design: string; flows: string; acceptance: string; roadmap: string; decisions: string; rules: string }
  /** A phone app. Its saved files are source only (sometimes with a leftover web page), so the facts are read from the Expo project they become. */
  mobile?: boolean
}

const text = (v: { content?: string } | string): string => (typeof v === 'string' ? v : (v?.content ?? ''))
const CODE = /\.(tsx?|jsx?|mjs|cjs)$/
const day = (iso: string): string => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : 'date not recorded')
const oneLine = (s: string, max = 200): string => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t }
const list = (rows: string[], none: string): string => (rows.length ? rows.join('\n') : none)
const bullets = (rows: string[], none: string): string => list(rows.map(r => `- ${r}`), none)

/** Typed text can hold a pasted key. Any line that looks like one is dropped before it reaches a file. */
export function withoutSecrets(value: string): string {
  return value.split('\n').map(line => (scanForExposedSecrets({ line: { content: line } }).ok ? line : '[a line was removed because it looked like a secret key]')).join('\n')
}

const TEMPLATE_BLANKS = new Set(PROJECT_RULES_TEMPLATE.split('\n').map(l => l.trim()).filter(l => /^-\s*$|^-.*:$/.test(l)))

/** Project knowledge split by its headings. Headings left as the template's empty prompts count as not written. */
export function knowledgeSections(knowledge: string): Map<string, string> {
  const sections = new Map<string, string[]>()
  let current = ''
  for (const line of knowledge.split(/\r?\n/)) {
    const heading = /^#{1,3}\s+(.+?)\s*$/.exec(line)
    if (heading) { current = heading[1].toLowerCase(); if (!sections.has(current)) sections.set(current, []); continue }
    if (TEMPLATE_BLANKS.has(line.trim()) || line.trim() === '-') continue
    if (!sections.has(current)) sections.set(current, [])
    sections.get(current)!.push(line)
  }
  return new Map([...sections].map(([k, v]) => [k, v.join('\n').trim()]).filter(([, v]) => v) as [string, string][])
}

const sectionLike = (sections: Map<string, string>, pattern: RegExp): string =>
  [...sections].filter(([heading]) => pattern.test(heading)).map(([, body]) => body).join('\n\n')

interface Facts {
  paths: string[]
  code: [string, string][]
  routes: string[]
  screens: string[]
  server: string[]
  tables: { table: string; columns: string[] }[]
  secured: Set<string>
  env: string[]
  packages: { name: string; version: string }[]
  devPackages: { name: string; version: string }[]
  scripts: [string, string][]
  hosts: Map<string, string[]>
  browserStorage: string[]
  databaseCalls: Map<string, string[]>
  links: Map<string, string[]>
  todos: string[]
  tests: string[]
  mobile: boolean
}

const addTo = (map: Map<string, string[]>, key: string, value: string) => {
  const all = map.get(key) ?? []
  if (!all.includes(value)) all.push(value)
  map.set(key, all)
}

/** Files WyberAi adds to every app. Their contents say nothing about this project in particular. */
const SUPPORT = /(^|\/)(wyber-[\w-]+\.(tsx?|jsx?)|WyberErrorBoundary\.jsx)$/

function factsOf(files: ProjectRecords['files']): Facts {
  const paths = Object.keys(files).sort()
  const code = paths.filter(p => CODE.test(p) && !SUPPORT.test(p)).map(p => [p, text(files[p])] as [string, string])
  const hosts = new Map<string, string[]>(), databaseCalls = new Map<string, string[]>(), links = new Map<string, string[]>()
  const browserStorage: string[] = [], todos: string[] = []
  for (const [path, source] of code) {
    for (const m of source.matchAll(/\b(?:fetch|axios(?:\.\w+)?)\(\s*[`'"]https?:\/\/([^/`'"$\s]+)/g)) addTo(hosts, m[1], path)
    if (/\b(localStorage|sessionStorage|indexedDB|AsyncStorage)\b|wyber-store/.test(source)) browserStorage.push(path)
    for (const m of source.matchAll(/\bsupabase\w*\s*\.\s*from\(\s*['"]([\w.]+)['"]/gi)) addTo(databaseCalls, m[1], path)
    for (const m of source.matchAll(/(?:<(?:Link|NavLink)\s[^>]*\bto=|\bnavigate\(\s*|\brouter\.push\(\s*)["']([^"'{}]+)["']/g)) addTo(links, path, m[1])
    for (const m of source.matchAll(/(?:\/\/|\/\*)\s*(?:TODO|FIXME)\b:?\s*(.*?)(?:\*\/)?$/gm)) todos.push(`${oneLine(m[1] || 'no description', 120)} (\`${path}\`)`)
  }
  const secured = new Set<string>()
  for (const path of paths.filter(p => /\.sql(\.txt)?$/.test(p))) {
    for (const m of text(files[path]).matchAll(/alter\s+table\s+(?:if\s+exists\s+)?([\w."]+)\s+enable\s+row\s+level\s+security/gi)) secured.add(m[1].replace(/"/g, '').replace(/^public\./i, ''))
  }
  let pkg: { scripts?: Record<string, string>; devDependencies?: Record<string, string>; dependencies?: Record<string, string> } = {}
  try { pkg = JSON.parse(files['package.json'] ? text(files['package.json']) : '{}') } catch { pkg = {} }
  return {
    paths, code,
    routes: routesOf(files),
    screens: paths.filter(p => /(^|\/)(pages|screens|views)\//i.test(p) && CODE.test(p)),
    server: paths.filter(p => /(^|\/)api\/|(^|\/)supabase\/functions\//.test(p) && CODE.test(p)),
    tables: tablesOf(files), secured,
    env: envNames(files),
    packages: packagesOf(files),
    devPackages: Object.entries(pkg.devDependencies ?? {}).map(([name, version]) => ({ name, version: String(version) })),
    scripts: Object.entries(pkg.scripts ?? {}).map(([k, v]) => [k, String(v)]),
    hosts, browserStorage, databaseCalls, links, todos,
    tests: paths.filter(p => /\.(test|spec)\.(tsx?|jsx?)$|(^|\/)(__tests__|e2e|tests)\//.test(p)),
    mobile: Boolean(pkg.dependencies?.expo || pkg.dependencies?.['react-native']),
  }
}

const doc = (title: string, from: string, ...parts: string[]): string => `# ${title}\n\n_${from}_\n\n${parts.join('\n\n')}\n`
const part = (heading: string, body: string): string => `## ${heading}\n\n${body}`
const FROM_CODE = 'Written by WyberAi from the project’s code. It shows what is in the code, not that any of it works.'
const FROM_YOU = 'Written by WyberAi from what you typed and what is in the code. Nothing is guessed.'
const FROM_RECORD = 'Written by WyberAi from what was recorded as it happened. Nothing is filled in afterwards.'
const writeUnder = (heading: string) => `Not written yet. Add it in the Knowledge tab under a heading called “${heading}”.`

export const PROJECT_FILE_NAMES = [
  'README.md', 'ARCHITECTURE.md', 'TECH_STACK.md', 'DATABASE_SCHEMA.md', 'API_DOCUMENTATION.md', 'DEPENDENCIES.md', '.env.example',
  'PRD.md', 'DESIGN.md', 'USER_FLOWS.md', 'FLOW.md', 'ACCEPTANCE_CRITERIA.md', 'CHECKLIST.md', 'ROADMAP.md', 'MENTAL-MODEL.md',
  'CONSTRAINTS.md', 'AGENTS.md', 'DECISIONS.md', 'HANDOVER.md', 'BUGS.md', 'ROLLBACK.md', 'DIFFS.md', 'MODELS.md',
] as const
export type ProjectFileName = (typeof PROJECT_FILE_NAMES)[number]

export function buildProjectFiles(records: ProjectRecords): Record<ProjectFileName, string> {
  const name = records.name.trim() || 'This project'
  const files = records.mobile ? buildExpoProject(records.files, { name }).files : records.files
  const f = factsOf(files)
  const knowledge = withoutSecrets(records.knowledge)
  const memory = withoutSecrets(records.memory).trim()
  const sections = knowledgeSections(knowledge)
  const requests = records.requests.map(r => ({ at: r.at, text: oneLine(withoutSecrets(r.text), 300) })).filter(r => r.text)
  const purpose = sectionLike(sections, /what (this|the) app must do|purpose|overview|requirements/)
  const design = sectionLike(sections, /design|technology|style|brand/)
  const rules = sectionLike(sections, /rules|constraints|guardrails/)
  const decisions = sectionLike(sections, /decision|known problems/)
  const doneWhen = [...knowledge.matchAll(/^[ \t]*[-*]?[ \t]*(?:it is )?done when:[ \t]*(\S.*)$/gim)].map(m => m[1])
  const acceptance = [sectionLike(sections, /acceptance|definition of done/), ...doneWhen.map(d => `- ${d}`)].filter(Boolean).join('\n\n')
  const plans = [sectionLike(sections, /roadmap|tasks|to ?do|next/), [...knowledge.matchAll(/^[ \t]*[-*][ \t]+\[[ xX]\].*$/gm)].map(m => m[0].trim()).join('\n')].filter(Boolean).join('\n\n')
  const protectedList = protectedPatterns(knowledge)
  const pl = records.planned
  // The person's own words win. With none, the plan the build was made from is shown, and says so.
  const withPlan = (own: string, planned: string | undefined, hint: string): string => own || (planned ? `_Planned by WyberAi from your request and the build plan. Write your own under “${hint}” in the Knowledge tab and it replaces this._\n\n${planned}` : writeUnder(hint))
  const found = checkApp(files)
  const kind = f.mobile ? 'mobile app (Expo / React Native)' : 'web app'
  const runSteps = f.scripts.length
    ? `\`\`\`\nnpm install\n${f.scripts.map(([k]) => (k === 'start' ? 'npm start' : `npm run ${k}`)).join('\n')}\n\`\`\`\n\nThe commands come from package.json. Run the one you need.`
    : 'No run commands are listed in package.json.'
  const whereData = [
    f.databaseCalls.size || f.tables.length ? `A database. Tables named in the code or setup files: ${[...new Set([...f.tables.map(t => t.table), ...f.databaseCalls.keys()])].join(', ')}.` : '',
    f.browserStorage.length ? 'In the visitor’s own browser or phone. Data kept there is not shared between devices and can be lost if it is cleared.' : '',
  ].filter(Boolean)
  const dataSentence = whereData.length ? whereData.join(' ') : 'No code that saves data was found.'
  const openErrors = records.errors ?? []
  const lastChanges = records.changes.slice(-5).reverse()
  const changeRow = (c: ProjectRecords['changes'][number]) => `- ${day(c.at)}: ${oneLine(withoutSecrets(c.asked), 160) || 'request not recorded'} (${c.files.length} file${c.files.length === 1 ? '' : 's'})`

  const out: Record<ProjectFileName, string> = {
    'README.md': doc(name, FROM_YOU,
      part('What it is', purpose || (pl ? pl.purpose : requests[0] ? `The first request was: “${requests[0].text}”` : writeUnder('What this app must do'))),
      part('How to run it', runSteps),
      part('Settings it needs', bullets(f.env.map(n => `\`${n}\``), 'The code reads no settings from the environment.')),
      part('Where to look next', 'Start with MENTAL-MODEL.md for a plain explanation, HANDOVER.md for where things stand, and CONSTRAINTS.md before changing anything.')),
    'ARCHITECTURE.md': doc('How the project is put together', FROM_CODE,
      part('Kind of project', `A ${kind} with ${f.paths.length} files.`),
      part('Screens and pages', bullets([...f.routes.map(r => `Route \`${r}\``), ...f.screens.map(p => `\`${p}\``)], 'No separate routes or screen files were found.')),
      part('Server code', bullets(f.server.map(p => `\`${p}\``), 'None found. Everything runs in the browser or on the phone.')),
      part('Where data is saved', dataSentence),
      part('Outside services called from the code', bullets([...f.hosts].map(([h, where]) => `${h} (from ${where.map(p => `\`${p}\``).join(', ')})`), 'No fixed outside web addresses were found. Addresses built while the app runs are not detected.'))),
    'TECH_STACK.md': doc('Technology used', FROM_CODE,
      part('Kind of project', `A ${kind}, ${f.paths.some(p => /\.tsx?$/.test(p)) ? 'with TypeScript files' : 'written in JavaScript'}.`),
      part('Main packages', bullets(f.packages.map(p => `${p.name} ${p.version}`), 'No package list was found.')),
      part('Building tools', bullets(f.devPackages.map(p => `${p.name} ${p.version}`), 'None listed.'))),
    'DATABASE_SCHEMA.md': doc('Database', FROM_CODE,
      part('Tables defined in the project', list(f.tables.map(t => `### ${t.table}\n\nColumns: ${t.columns.join(', ')}\n\nRow-level security turned on in these files: ${f.secured.has(t.table) ? 'yes' : '**not found**'}`), 'No table definitions were found in the project files.')),
      part('Tables the code reads or writes', bullets([...f.databaseCalls].map(([t, where]) => `${t} (from ${where.map(p => `\`${p}\``).join(', ')})`), 'No database calls were found.')),
      'This describes the files only. It does not check the database that is actually running.'),
    'API_DOCUMENTATION.md': doc('Server addresses and outside services', FROM_CODE,
      part('Server files', list(f.server.map(p => {
        const methods = [...text(files[p]).matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b/g)].map(m => m[1])
        return `- \`${p}\`: ${methods.length ? methods.join(', ') : 'methods not detected'}`
      }), 'This project has no server files, so it offers no addresses of its own.')),
      part('Outside services', bullets([...f.hosts.keys()], 'No fixed outside web addresses were found.'))),
    'DEPENDENCIES.md': doc('Packages this project depends on', FROM_CODE,
      part('Needed to run', bullets(f.packages.map(p => `${p.name} ${p.version}`), 'None listed.')),
      part('Needed to build', bullets(f.devPackages.map(p => `${p.name} ${p.version}`), 'None listed.')),
      'This list is not a security check of these packages.'),
    '.env.example': f.env.length ? envExample(f.env) : '# The code reads no settings from the environment, so no .env file is needed.\n',
    'PRD.md': doc('What the app must do', FROM_YOU,
      part(purpose || !pl ? 'Written by you' : 'Planned by WyberAi', withPlan(purpose, pl?.purpose, 'What this app must do')),
      part('What you asked for, in order', bullets(requests.map(r => `${day(r.at)}: ${r.text}`), 'No requests are recorded.'))),
    'DESIGN.md': doc('Design', FROM_YOU,
      part(design || !pl ? 'Written by you' : 'Planned by WyberAi', withPlan(design, pl?.design, 'Design and technology')),
      part('Style files in the project', bullets(f.paths.filter(p => /\.(css|scss)$|(^|\/)theme\.(tsx?|jsx?)$|tailwind\.config\./.test(p)).map(p => `\`${p}\``), 'No separate style files were found.'))),
    'USER_FLOWS.md': doc('Ways through the app', FROM_CODE,
      part('Screens', bullets([...f.routes.map(r => `Route \`${r}\``), ...f.screens.map(p => `\`${p}\``)], 'No separate screens were found.')),
      part('Links between them', bullets([...f.links].map(([from, to]) => `\`${from}\` leads to ${to.map(t => `\`${t}\``).join(', ')}`), 'No fixed links between screens were found.')),
      part(sectionLike(sections, /flow|journey/) || !pl ? 'Described by you' : 'Planned by WyberAi', withPlan(sectionLike(sections, /flow|journey/), pl?.flows, 'User journeys'))),
    'FLOW.md': doc('How data moves', FROM_CODE,
      part('Saved in the browser or phone', bullets(f.browserStorage.map(p => `\`${p}\``), 'No such code was found.')),
      part('Sent to or read from a database', bullets([...f.databaseCalls].map(([t, where]) => `${t}: ${where.map(p => `\`${p}\``).join(', ')}`), 'No database calls were found.')),
      part('Sent to outside services', bullets([...f.hosts].map(([h, where]) => `${h}: ${where.map(p => `\`${p}\``).join(', ')}`), 'No fixed outside addresses were found.'))),
    'ACCEPTANCE_CRITERIA.md': doc('How to tell it is done', FROM_YOU,
      withPlan(acceptance, pl?.acceptance, 'Acceptance criteria'),
      'WyberAi has not tested the app against these.'),
    'CHECKLIST.md': doc('Checks before real use', 'Only the boxes WyberAi can answer from the files and records are ticked. The rest are for you.',
      [
        `- [${scanForExposedSecrets(records.files).ok ? 'x' : ' '}] No secret key was recognised in the project files (this cannot recognise every kind of key)`,
        `- [${f.tables.length && f.tables.every(t => f.secured.has(t.table)) ? 'x' : ' '}] Row-level security is turned on for every table in the setup files${f.tables.length ? '' : ' (there are no tables)'}`,
        `- [${f.tests.length ? 'x' : ' '}] The project contains test files${f.tests.length ? ' (they have not been run here)' : ''}`,
        `- [${records.publishedUrl ? 'x' : ' '}] The app is published`,
        '- [ ] You have tried the main jobs yourself, on a phone and a computer',
        '- [ ] Someone else cannot see or change data that is not theirs',
        '- [ ] You know how to get your data back if something goes wrong',
        '- [ ] The privacy and legal pages are right for your country',
      ].join('\n'),
      part('Security patterns to fix', findingsList(found, 'security')),
      part('Unfinished parts and controls that do nothing', findingsList(found, 'unfinished')),
      part('Filler text to replace', findingsList(found, 'filler')),
      CHECKS_NOTE),
    'ROADMAP.md': doc('What comes next', FROM_YOU,
      part(plans || !pl ? 'Plans and tasks you wrote' : 'Planned by WyberAi', withPlan(plans, pl?.roadmap, 'Tasks')),
      part('Notes left in the code', bullets(f.todos, 'No TODO or FIXME notes were found.'))),
    'MENTAL-MODEL.md': doc(`${name} in plain words`, FROM_YOU,
      part('What it is for', purpose || (pl ? pl.purpose : requests[0] ? `You first asked for: “${requests[0].text}”` : writeUnder('What this app must do'))),
      part('What it is made of', `It is a ${kind}. It has ${f.routes.length + f.screens.length || 'no separately listed'} screen${f.routes.length + f.screens.length === 1 ? '' : 's'}${f.server.length ? ` and ${f.server.length} server file${f.server.length === 1 ? '' : 's'}` : ' and no server code of its own'}.`),
      part('Where information is kept', dataSentence),
      part('Is it online?', records.publishedUrl ? `Yes, at ${records.publishedUrl}.` : 'No, it is not published.')),
    'CONSTRAINTS.md': doc('Rules that must be kept', FROM_YOU,
      part(rules || !pl ? 'Your rules' : 'Starting rules from WyberAi', withPlan(rules, pl?.rules, 'Project rules')),
      part('Files that must never change', bullets(protectedList.map(p => `\`${p}\``), 'None listed. Add a line “Never change these files:” with the file names.'))),
    'AGENTS.md': doc('Instructions for AI coding tools', 'For any AI tool that works on this code. It repeats the owner’s own rules; follow them.',
      part('Before changing anything', 'Read CONSTRAINTS.md, DECISIONS.md and HANDOVER.md in this folder.'),
      part('Run it', runSteps),
      part('Owner’s rules', rules || 'The owner has not written rules yet.'),
      part('Never change these files', bullets(protectedList.map(p => `\`${p}\``), 'None listed.')),
      part('Always', '- Never commit a .env file or put a secret key in the code.\n- Do not claim something works unless it was run.')),
    'DECISIONS.md': doc('Decisions', FROM_YOU, withPlan(decisions, pl?.decisions, 'Decisions and known problems')),
    'HANDOVER.md': doc('Where things stand', FROM_RECORD,
      part('Latest changes', list(lastChanges.map(changeRow), 'No changes are recorded.')),
      part('What WyberAi remembers about this project', memory || 'Nothing is saved yet.'),
      part('Open problems', records.errors === null ? 'Error reports could not be read when this file was made.' : openErrors.length ? `${openErrors.length} reported error${openErrors.length === 1 ? '' : 's'}. See BUGS.md.` : 'No errors have been reported by the published app.'),
      part('Online', records.publishedUrl ?? 'Not published.')),
    'BUGS.md': doc('Bug log', FROM_RECORD,
      part('Errors the published app reported', records.errors === null ? 'They could not be read when this file was made.' : bullets(openErrors.map(e => `${day(e.at)}: ${oneLine(withoutSecrets(e.message))} (seen ${e.count} time${e.count === 1 ? '' : 's'})`), 'None recorded. That is not proof there are none.')),
      part('Problems you noted', sectionLike(sections, /bug|known problems/) || writeUnder('Known problems'))),
    'ROLLBACK.md': doc('Going back', FROM_RECORD,
      part('How', '- Code: open the History tab and restore a saved point.\n- Published page: History, then “Go back to the previous published version”. One earlier version is kept.\n- A database is not rolled back by either of these.'),
      part('Saved points', bullets(records.restorePoints.map(p => `${day(p.at)}: ${oneLine(withoutSecrets(p.label), 120) || 'no name'}`), 'No restore points are saved.'))),
    'DIFFS.md': doc('Change history', FROM_RECORD,
      list(records.changes.slice().reverse().map(c => `### ${day(c.at)}\n\nAsked: ${oneLine(withoutSecrets(c.asked), 300) || 'not recorded'}\n\nFiles: ${c.files.map(p => `\`${p}\``).join(', ')}`), 'No changes are recorded.'),
      'This lists which files changed, not the changed lines.'),
    'MODELS.md': doc('AI models used', FROM_RECORD,
      bullets(records.builds.slice().reverse().map(b => `${day(b.at)}: ${b.model} (${b.stage})`), 'No AI builds are recorded for this project.')),
  }

  // A last look: a key that reached a document some other way (a file name, a package address) must not leave in it.
  for (const key of PROJECT_FILE_NAMES) {
    if (key !== '.env.example' && !scanForExposedSecrets({ [key]: { content: out[key] } }).ok) out[key] = withoutSecrets(out[key])
  }
  return out
}

/** Written from the code alone: nothing the person typed, and nothing recorded about them. Safe where anyone can read. */
export const CODE_ONLY_FILES: readonly ProjectFileName[] = ['ARCHITECTURE.md', 'TECH_STACK.md', 'DATABASE_SCHEMA.md', 'API_DOCUMENTATION.md', 'DEPENDENCIES.md', 'FLOW.md', '.env.example']

export const codeOnly = (built: Record<ProjectFileName, string>): Partial<Record<ProjectFileName, string>> =>
  Object.fromEntries(CODE_ONLY_FILES.map(name => [name, built[name]]))

/** The files at their paths inside a download or repository. */
export const atProjectPaths = (built: Partial<Record<ProjectFileName, string>>): Record<string, string> =>
  Object.fromEntries(Object.entries(built).map(([name, content]) => [`${PROJECT_FILES_DIR}${name}`, content]))
