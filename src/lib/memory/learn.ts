// What can be noticed about how someone builds, from projects they pick. Every note is a plain statement about
// structure or technology, with the projects it came from, so the person can judge it. No code, text, data or keys are
// copied out, and nothing is saved until they choose it.

export interface StudiedProject {
  name: string
  files: Record<string, { content?: string } | string>
}

export interface Note {
  id: string
  /** Written as a rule the person might want. */
  rule: string
  /** The chosen projects it was seen in. */
  seenIn: string[]
  /** How the code is put together. Shown only in the developer view: it means nothing to a business owner. */
  code?: boolean
}

const text = (v: { content?: string } | string): string => (typeof v === 'string' ? v : (v?.content ?? ''))
const SUPPORT = /(^|\/)(wyber-[\w-]+\.(tsx?|jsx?)|WyberErrorBoundary\.jsx)$|^src\/lib\/(connectors|hooks|lib)\/|^src\/components\/(ConnectModal|ConnectorCard|DataTable|SourceBadge)\.tsx$/

/** Packages worth mentioning, with the name a person would recognise. */
const KNOWN: [string, string][] = [
  ['tailwindcss', 'Style with Tailwind CSS'], ['styled-components', 'Style with styled-components'], ['@mui/material', 'Use Material UI components'],
  ['@chakra-ui/react', 'Use Chakra UI components'], ['antd', 'Use Ant Design components'], ['bootstrap', 'Style with Bootstrap'],
  ['zustand', 'Keep shared state with Zustand'], ['@reduxjs/toolkit', 'Keep shared state with Redux Toolkit'], ['@tanstack/react-query', 'Load server data with TanStack Query'],
  ['react-hook-form', 'Build forms with React Hook Form'], ['zod', 'Check data shapes with Zod'], ['@supabase/supabase-js', 'Use Supabase for the database and sign-in'],
  ['firebase', 'Use Firebase for the backend'], ['react-router-dom', 'Use React Router for screens'], ['vitest', 'Write tests with Vitest'],
  ['jest', 'Write tests with Jest'], ['@playwright/test', 'Test whole journeys with Playwright'], ['cypress', 'Test whole journeys with Cypress'],
  ['framer-motion', 'Animate with Framer Motion'], ['recharts', 'Draw charts with Recharts'], ['date-fns', 'Handle dates with date-fns'],
]

/** What a visitor or customer would notice, in the owner's own terms. Read from the project's screens, never its records. */
const HABITS: [RegExp, string][] = [
  [/₹/, 'Show prices in rupees'],
  [/\bmr\s*:\s*\{|"mr"|'mr'/, 'Offer Marathi as well as English'],
  [/\bhi\s*:\s*\{|"hi"|'hi'/, 'Offer Hindi as well as English'],
  [/wa\.me\//, 'Let customers message us on WhatsApp'],
  [/['"`]tel:/, 'Show a phone number people can tap to call'],
  [/id="privacy"|PrivacyPage/, 'Include a short privacy notice'],
  [/billRun["']?\s*:/, 'Work out the bills from what each customer took'],
  [/downloadCsv\(/, 'Let me download my records as a spreadsheet'],
  [/window\.print\(/, 'Let me print lists'],
]

function habits(project: StudiedProject): string[] {
  const code = Object.entries(project.files).filter(([path]) => /^(src\/|App\.|screens\/)/.test(path) && /\.(tsx?|jsx?)$/.test(path) && !SUPPORT.test(path)).map(([, v]) => text(v)).join('\n')
  const found = HABITS.filter(([sign]) => sign.test(code)).map(([, rule]) => rule)
  const light = text(project.files['src/index.css'] ?? '').match(/--background\s*:\s*[\d.]+\s+[\d.]+%\s+([\d.]+)%/)?.[1]
  if (light) found.push(Number(light) > 50 ? 'Prefer a light design' : 'Prefer a dark design')
  return found
}

function observe(project: StudiedProject): string[] {
  const entries = Object.entries(project.files).filter(([path]) => !SUPPORT.test(path))
  const paths = entries.map(([p]) => p)
  const found: string[] = []
  let deps: Record<string, string> = {}
  try { const pkg = JSON.parse(text(project.files['package.json'] ?? '{}') || '{}'); deps = { ...pkg.dependencies, ...pkg.devDependencies } } catch { deps = {} }
  for (const [name, rule] of KNOWN) if (deps[name]) found.push(rule)

  const source = paths.filter(p => /\.(tsx?|jsx?)$/.test(p) && !/\.config\./.test(p))
  const typed = source.filter(p => /\.tsx?$/.test(p)).length
  if (source.length >= 3) found.push(typed / source.length >= 0.8 ? 'Write TypeScript' : typed === 0 ? 'Write plain JavaScript, not TypeScript' : '')
  if (paths.some(p => /^(src\/)?components\//.test(p))) found.push('Keep reusable parts in a components folder')
  if (paths.some(p => /^(src\/)?hooks\//.test(p))) found.push('Keep custom hooks in a hooks folder')
  if (paths.some(p => /^(src\/)?(features|modules)\//.test(p))) found.push('Group code by feature')

  const componentFiles = source.filter(p => /(^|\/)components\/[^/]+\.(tsx|jsx)$/.test(p)).map(p => p.split('/').pop()!.replace(/\.(tsx|jsx)$/, ''))
  if (componentFiles.length >= 3) {
    if (componentFiles.every(n => /^[A-Z][A-Za-z0-9]*$/.test(n))) found.push('Name component files like OrderList')
    else if (componentFiles.every(n => /^[a-z0-9]+(-[a-z0-9]+)+$|^[a-z0-9]+$/.test(n))) found.push('Name component files like order-list')
  }
  if (paths.some(p => /\.(test|spec)\.(tsx?|jsx?)$/.test(p))) found.push('Add tests next to the features they cover')
  return found.filter(Boolean)
}

export function learnFromProjects(projects: StudiedProject[]): Note[] {
  const notes = new Map<string, { seenIn: string[]; code: boolean }>()
  const note = (rule: string, name: string, code: boolean) => notes.set(rule, { code, seenIn: [...(notes.get(rule)?.seenIn ?? []), name] })
  for (const project of projects) {
    for (const rule of new Set(habits(project))) note(rule, project.name, false)
    for (const rule of new Set(observe(project))) note(rule, project.name, true)
  }
  return [...notes]
    .map(([rule, { seenIn, code }]) => ({ id: rule, rule, seenIn, ...(code ? { code } : {}) }))
    .sort((a, b) => Number(a.code ?? false) - Number(b.code ?? false) || b.seenIn.length - a.seenIn.length || a.rule.localeCompare(b.rule))
}

/** The rules text with the chosen notes added, skipping any already there. */
export function addToRules(current: string, chosen: string[]): string {
  const have = new Set(current.split('\n').map(l => l.replace(/^[-*]\s*/, '').trim().toLowerCase()))
  const fresh = chosen.filter(rule => !have.has(rule.toLowerCase()))
  if (!fresh.length) return current
  return `${current.trimEnd()}${current.trim() ? '\n' : ''}${fresh.map(r => `- ${r}`).join('\n')}`
}
