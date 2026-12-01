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
  const notes = new Map<string, string[]>()
  for (const project of projects) {
    for (const rule of new Set(observe(project))) notes.set(rule, [...(notes.get(rule) ?? []), project.name])
  }
  return [...notes]
    .map(([rule, seenIn]) => ({ id: rule, rule, seenIn }))
    .sort((a, b) => b.seenIn.length - a.seenIn.length || a.rule.localeCompare(b.rule))
}

/** The rules text with the chosen notes added, skipping any already there. */
export function addToRules(current: string, chosen: string[]): string {
  const have = new Set(current.split('\n').map(l => l.replace(/^[-*]\s*/, '').trim().toLowerCase()))
  const fresh = chosen.filter(rule => !have.has(rule.toLowerCase()))
  if (!fresh.length) return current
  return `${current.trimEnd()}${current.trim() ? '\n' : ''}${fresh.map(r => `- ${r}`).join('\n')}`
}
