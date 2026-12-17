// Project documents written from the code itself, so they describe what exists and cost no credits. They list facts
// found in the files; they do not guess at intentions. What the project is for comes from project knowledge, quoted as is.

type Files = Record<string, { content?: string } | string>
const text = (v: Files[string]): string => (typeof v === 'string' ? v : (v?.content ?? ''))

const CODE = /\.(tsx?|jsx?|mjs|cjs)$/

/** Names of the settings the code reads from the environment. Values are never read or written. */
export function envNames(files: Files): string[] {
  const names = new Set<string>()
  for (const [path, v] of Object.entries(files)) {
    if (!CODE.test(path)) continue
    for (const m of text(v).matchAll(/\b(?:process\.env|import\.meta\.env)(?:\.([A-Z][A-Z0-9_]+)|\[\s*['"]([A-Z][A-Z0-9_]+)['"]\s*\])/g)) {
      const name = m[1] ?? m[2]
      if (!['NODE_ENV', 'MODE', 'DEV', 'PROD', 'SSR', 'BASE_URL'].includes(name)) names.add(name)
    }
  }
  return [...names].sort()
}

export const envExample = (names: string[]): string =>
  `# Settings this project reads. Copy to .env and fill in your own values. Never commit .env.\n${names.map(n => `${n}=`).join('\n')}\n`

export function routesOf(files: Files): string[] {
  const found = new Set<string>()
  for (const [path, v] of Object.entries(files)) if (CODE.test(path)) for (const m of text(v).matchAll(/<Route\s[^>]*\bpath\s*=\s*["']([^"']+)["']/g)) found.add(m[1])
  return [...found].sort()
}

export function tablesOf(files: Files): { table: string; columns: string[] }[] {
  const tables = new Map<string, string[]>()
  for (const [path, v] of Object.entries(files)) {
    // A build keeps its tables as backend/database.sql.txt so the preview never tries to read them.
    if (!/\.sql(\.txt)?$/.test(path)) continue
    const sql = text(v).replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ')
    for (const m of sql.matchAll(/\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?([\w."]+)\s*\(([\s\S]*?)\)\s*;/gi)) {
      // Split on top-level commas only: numeric(10,2) is one column.
      const parts: string[] = []
      let depth = 0, current = ''
      for (const ch of m[2]) {
        if (ch === '(') depth++
        if (ch === ')') depth--
        if (ch === ',' && depth === 0) { parts.push(current); current = '' } else current += ch
      }
      parts.push(current)
      const columns = parts.map(p => p.trim().split(/\s+/)[0]?.replace(/"/g, '')).filter(c => c && !/^(primary|foreign|unique|constraint|check|exclude)\b|\(/i.test(c))
      tables.set(m[1].replace(/"/g, '').replace(/^public\./i, ''), columns)
    }
  }
  return [...tables].map(([table, columns]) => ({ table, columns })).sort((a, b) => a.table.localeCompare(b.table))
}

export function packagesOf(files: Files): { name: string; version: string }[] {
  try {
    const pkg = JSON.parse(text(files['package.json'] ?? '{}') || '{}')
    return Object.entries({ ...(pkg.dependencies ?? {}) }).map(([name, version]) => ({ name, version: String(version) })).sort((a, b) => a.name.localeCompare(b.name))
  } catch { return [] }
}

export function projectDocument(files: Files, opts: { name: string; knowledge?: string }): string {
  const paths = Object.keys(files).sort()
  const screens = paths.filter(p => /(^|\/)(pages|screens|views)\//i.test(p) && CODE.test(p))
  const server = paths.filter(p => /(^|\/)api\//.test(p) && CODE.test(p))
  const section = (title: string, rows: string[], none: string) => `## ${title}\n\n${rows.length ? rows.join('\n') : none}\n`

  return [
    `# ${opts.name || 'Project'}`,
    'Written by WyberAi from the project’s files. It lists what is in the code now; it is not proof that any of it works.\n',
    section('What the project is for, and its rules', opts.knowledge?.trim() ? [opts.knowledge.trim()] : [], 'No project knowledge has been written yet.'),
    section('Screens and pages', [...routesOf(files).map(r => `- Route \`${r}\``), ...screens.map(p => `- \`${p}\``)], 'No separate routes or screen files were found.'),
    section('Server code', server.map(p => `- \`${p}\``), 'No server files were found.'),
    section('Database tables', tablesOf(files).map(t => `- **${t.table}**: ${t.columns.join(', ')}`), 'No table definitions were found in the project files.'),
    section('Settings it needs', envNames(files).map(n => `- \`${n}\``), 'The code reads no settings from the environment.'),
    section('Packages', packagesOf(files).map(p => `- ${p.name} ${p.version}`), 'No package list was found.'),
    section('All files', paths.map(p => `- \`${p}\``), 'No files.'),
  ].join('\n')
}
