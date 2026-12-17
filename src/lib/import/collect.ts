// Deciding what an imported project (ZIP or GitHub) brings in, and saying honestly what it leaves out and what will not
// run here. Used by both importers. Nothing here writes anything.

import { sanitizeFiles } from '@/lib/sanitize-files'
import { pictureNotice } from './pictures'
import { scanForExposedSecrets } from '@/lib/security-scan'
import { routesOf, tablesOf, packagesOf } from '@/lib/project-docs'
import { MAX_FILE_CHARS, MAX_TOTAL_CHARS, isImportable, NEVER, extOf, nameOf, isSecretFile, skippedFolder, priority } from './rules'

export { MAX_FILE_CHARS, MAX_TOTAL_CHARS, isSecretFile }


export interface Entry {
  /** Path as it came in, using "/". */
  path: string
  /** Null when the content could not be fetched. */
  read: () => Promise<string | null>
}

export interface LeftOut { path: string; reason: string }

export type ProjectKind = 'react' | 'react-native' | 'next' | 'other-web' | 'static'

export interface ImportReport {
  technology: string
  kept: number
  leftOut: LeftOut[]
  /** Things the person should know before the project is created. */
  notes: string[]
  /** Their files that WyberAi alters so the preview can run. */
  changed: string[]
  /** What was found in the files being imported, in plain words. */
  overview: string[]
}

export interface StoredFile { path: string; content: string; language: string }

export type ImportPlan =
  | { ok: false; error: string; report?: ImportReport }
  | { ok: true; kind: ProjectKind; projectType: 'app' | 'mobile'; framework: string; files: Record<string, unknown>; report: ImportReport }

/** A ZIP whose only folder is one of these has no wrapper folder to remove. */
const SOURCE_FOLDERS = new Set(['src', 'app', 'lib', 'pages', 'components', 'public', 'api', 'supabase', 'assets'])

export function inferLanguage(ext: string): string {
  const map: Record<string, string> = { ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', css: 'css', html: 'html', json: 'json', md: 'markdown', vue: 'vue', svg: 'xml', sql: 'sql' }
  return map[ext] ?? 'plaintext'
}

/** The wrapper folder most ZIP files add ("my-app/..."), or '' when there is none. */
export function wrapperFolder(paths: string[]): string {
  const real = paths.filter(p => !p.startsWith('__MACOSX/') && nameOf(p) !== '.DS_Store')
  if (!real.length) return ''
  const first = real[0].split('/')[0]
  if (SOURCE_FOLDERS.has(first) || !real.every(p => p.startsWith(`${first}/`))) return ''
  return `${first}/`
}

function packageDeps(text: string | undefined): Record<string, string> {
  try { const p = JSON.parse(text ?? ''); return { ...p.dependencies, ...p.devDependencies } } catch { return {} }
}

function detect(paths: string[], files: Record<string, StoredFile>): { kind: ProjectKind; technology: string } | { refuse: string } {
  if (paths.some(p => nameOf(p) === 'pubspec.yaml') || paths.some(p => p.endsWith('.dart'))) {
    return { refuse: 'This is a Flutter app. WyberAi cannot run or edit Flutter projects (its mobile apps use React Native), so it was not imported.' }
  }
  const deps = packageDeps(files['package.json']?.content)
  if (deps['react-native'] || deps.expo) return { kind: 'react-native', technology: 'React Native' }
  if (deps.next || paths.some(p => /^next\.config\.[cm]?[tj]s$/.test(p))) return { kind: 'next', technology: 'Next.js' }
  for (const [dep, label] of [['vue', 'Vue'], ['svelte', 'Svelte'], ['@angular/core', 'Angular'], ['astro', 'Astro']]) if (deps[dep]) return { kind: 'other-web', technology: label }
  if (deps.react) return { kind: 'react', technology: 'React' }
  if (paths.some(p => /\.(tsx|jsx)$/.test(p))) return { kind: 'react', technology: 'React' }
  if (paths.includes('index.html')) return { kind: 'static', technology: 'HTML, CSS and JavaScript' }
  const native = paths.find(p => /(^|\/)(AndroidManifest\.xml|[^/]+\.(swift|kt|java))$/.test(p))
  const language = native ? 'a native mobile app' : paths.some(p => /\.py$/.test(p)) ? 'a Python project' : 'not a web or React Native project WyberAi recognises'
  return { refuse: `This looks like ${language}. WyberAi imports web projects and React Native apps, so it was not imported.` }
}

const NOT_RUNNING: Partial<Record<ProjectKind, string>> = {
  next: 'WyberAi cannot run Next.js. The preview and publishing will not work, including pages and server routes. Your files are kept exactly as they are; changes made here are untested.',
  'other-web': 'WyberAi cannot preview or publish this framework. Your files are kept exactly as they are; changes made here are untested.',
  static: 'This is a plain HTML project. Your files are kept exactly as they are, and the preview may not show it correctly.',
}

/** Read from the files themselves, so it only says what is there. It is not a test that any of it works. */
export function overviewOf(files: Record<string, StoredFile>): string[] {
  const listed = (names: string[], max = 8) => names.slice(0, max).join(', ') + (names.length > max ? ` and ${names.length - max} more` : '')
  const code = Object.keys(files).filter(p => /\.(tsx?|jsx?)$/.test(p) && !/\.(test|spec|d)\.[a-z]+$/.test(p))
  const routes = routesOf(files).filter(r => r !== '*')
  const screens = code.filter(p => /(^|\/)(pages|screens|views)\//i.test(p) && !/(^|\/)api\//.test(p))
  const server = code.filter(p => /(^|\/)(api|functions|server)\//.test(p))
  const tables = tablesOf(files).map(t => t.table)
  const packages = packagesOf(files).map(p => p.name)
  const out: string[] = []
  if (routes.length) out.push(`Page addresses: ${listed(routes)}`)
  if (screens.length) out.push(`Screen files: ${listed(screens.map(p => p.slice(p.lastIndexOf('/') + 1).replace(/\.[a-z]+$/, '')))}`)
  out.push(server.length ? `Server code: ${server.length} file${server.length === 1 ? '' : 's'}` : 'Server code: none found')
  out.push(tables.length ? `Database tables defined: ${listed(tables)}` : 'Database tables defined: none found')
  if (packages.length) out.push(`Packages (${packages.length}): ${listed(packages)}`)
  return out
}

const missingMedia = (count: number) => `${count} picture, font or media file${count === 1 ? ' is' : 's are'} not imported yet, so some images or styles will be missing.`

/** The same report once the pictures the code uses are going to be added. */
export function withPictures(report: ImportReport, added: string[]): ImportReport {
  const isAdded = new Set(added)
  const before = report.leftOut.filter(item => /\.(png|jpe?g|gif|webp|avif|ico|ttf|otf|woff2?|mp4|webm|mp3|pdf)$/i.test(item.path)).length
  const leftOut = report.leftOut.filter(item => !isAdded.has(item.path))
  const after = before - (report.leftOut.length - leftOut.length)
  const notes = report.notes.flatMap(note => (note === missingMedia(before) ? (after > 0 ? [missingMedia(after)] : []) : [note]))
  return { ...report, leftOut, notes: [...notes, pictureNotice(added.length)] }
}

export async function planImport(entries: Entry[], opts: { source: 'zip' | 'github' | 'folder'; maxFiles: number; forceType?: string | null; alreadySkipped?: Record<string, number> }): Promise<ImportPlan> {
  const clean = entries.map(e => ({ ...e, path: e.path.replace(/\\/g, '/') }))
    .filter(e => !e.path.startsWith('/') && !e.path.split('/').includes('..') && nameOf(e.path) !== '.DS_Store' && !e.path.startsWith('__MACOSX/'))
  const wrapper = opts.source === 'zip' ? wrapperFolder(clean.map(e => e.path)) : ''
  const listed = clean.map(e => ({ ...e, path: e.path.slice(wrapper.length) })).filter(e => e.path)

  const leftOut: LeftOut[] = []
  const skippedCounts = new Map<string, number>(Object.entries(opts.alreadySkipped ?? {}))
  const candidates: Entry[] = []
  const allSource: string[] = []
  const secretFiles: string[] = []
  let pictures = 0
  for (const e of listed) {
    const folder = skippedFolder(e.path)
    if (folder) {
      const label = folder === 'never' ? `${e.path.split('/').find(f => NEVER.has(f))}/` : `${e.path.split('/')[0]}/`
      skippedCounts.set(label, (skippedCounts.get(label) ?? 0) + 1)
      continue
    }
    allSource.push(e.path)
    if (isSecretFile(e.path)) { secretFiles.push(e.path); leftOut.push({ path: e.path, reason: 'may hold passwords or keys, so it is never imported' }); continue }
    if (!isImportable(e.path, extOf(e.path))) {
      if (/^(png|jpe?g|gif|webp|avif|ico|ttf|otf|woff2?|mp4|webm|mp3|pdf)$/.test(extOf(e.path))) pictures++
      leftOut.push({ path: e.path, reason: 'this kind of file is not imported yet' })
      continue
    }
    candidates.push(e)
  }
  for (const [label, count] of skippedCounts) leftOut.push({ path: label, reason: `${count} file${count === 1 ? '' : 's'}: installed packages, build output or tool folders` })

  candidates.sort((a, b) => priority(a.path) - priority(b.path) || a.path.localeCompare(b.path))

  const files: Record<string, StoredFile> = {}
  let total = 0
  let kept = 0
  let overLimit = 0
  // Read in small batches: GitHub files are fetched one request each.
  for (let i = 0; i < candidates.length; i += 10) {
    if (kept >= opts.maxFiles || total >= MAX_TOTAL_CHARS) {
      for (const e of candidates.slice(i)) { leftOut.push({ path: e.path, reason: `over the limit of ${opts.maxFiles} files or the total size` }); overLimit++ }
      break
    }
    const batch = candidates.slice(i, i + 10)
    const contents = await Promise.all(batch.map(e => e.read().catch(() => null)))
    batch.forEach((e, j) => {
      const content = contents[j]
      if (content === null) { leftOut.push({ path: e.path, reason: 'could not be read' }); overLimit++; return }
      if (content.length > MAX_FILE_CHARS) { leftOut.push({ path: e.path, reason: 'too large' }); overLimit++; return }
      if (kept >= opts.maxFiles || total + content.length > MAX_TOTAL_CHARS) { leftOut.push({ path: e.path, reason: `over the limit of ${opts.maxFiles} files or the total size` }); overLimit++; return }
      files[e.path] = { path: e.path, content, language: inferLanguage(extOf(e.path)) }
      kept++
      total += content.length
    })
  }

  const report: ImportReport = { technology: '', kept, leftOut, notes: [], changed: [], overview: overviewOf(files) }
  const found = detect(allSource, files)
  if ('refuse' in found) return { ok: false, error: found.refuse, report }
  report.technology = found.technology
  if (!kept) return { ok: false, error: 'No files that can be imported were found.', report }

  const kind: ProjectKind = opts.forceType === 'mobile' ? 'react-native' : found.kind
  const mobile = kind === 'react-native'
  if (opts.forceType === 'mobile' && found.kind !== 'react-native') report.notes.push(`You chose mobile app, but this looks like ${found.technology}. It will not run as a mobile app unless it uses React Native.`)
  const warning = NOT_RUNNING[kind]
  if (warning) report.notes.push(warning)
  if (overLimit) report.notes.push(`${overLimit} file${overLimit === 1 ? ' is' : 's are'} missing because of size or reading limits. The project may not work without ${overLimit === 1 ? 'it' : 'them'}.`)
  if (pictures) report.notes.push(missingMedia(pictures))
  if (secretFiles.length) report.notes.push('Files holding passwords or keys were left out. Enter the values again where they are needed.')
  const exposed = scanForExposedSecrets(files)
  if (!exposed.ok) report.notes.push(`Some imported files appear to contain secret keys (${[...new Set(exposed.findings.map(f => f.file))].slice(0, 5).join(', ')}). Remove them and change those keys.`)

  // Only a React web app gets WyberAi's support files. Anything else is stored exactly as it came: rewriting a project
  // WyberAi cannot run only damages it.
  let stored: Record<string, unknown> = files
  if (kind === 'react') {
    const repaired = sanitizeFiles(files) as Record<string, { content?: string } | string>
    const contentOf = (v: { content?: string } | string | undefined) => (typeof v === 'string' ? v : v?.content)
    report.changed = Object.keys(files).filter(p => contentOf(repaired[p]) !== files[p].content)
    stored = repaired
    if (!Object.keys(files).some(p => /^src\/(App|main|index)\.(tsx|jsx)$/.test(p))) report.notes.push('No src/App or src/main file was found, so the preview may not show your app correctly.')
  }

  const framework = mobile ? 'react-native' : kind === 'next' ? 'next' : kind === 'react' ? (Object.keys(files).some(p => /^vite\.config/.test(p)) ? 'react-vite' : 'vanilla') : 'vanilla'
  return { ok: true, kind, projectType: mobile ? 'mobile' : 'app', framework, files: stored, report }
}

/** Whether the person should read the report and confirm before the project is created. */
export const needsConfirmation = (report: ImportReport): boolean => report.notes.length > 0 || report.leftOut.length > 0 || report.changed.length > 0
