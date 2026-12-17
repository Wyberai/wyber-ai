// Which file starts a web app. Chosen from the person's own files only, before our kit files are added: an imported
// project written in JavaScript has src/App.jsx, and picking "the first .tsx" used to land on one of ours.

const NAMED = [
  '/src/App.tsx', '/src/App.jsx', '/src/App.js', '/src/app.tsx', '/src/app.jsx', '/App.tsx', '/App.jsx', '/App.js',
  '/src/index.tsx', '/src/index.jsx', '/index.tsx', '/index.jsx', '/src/main.tsx', '/src/main.jsx',
]

const HAS_DEFAULT = /\bexport\s+default\b|\bexport\s*\{[^}]*\bas\s+default\b/

/** Paths in `files` start with a slash, as the bundlers use them. Returns '' when there is nothing to start. */
export function findAppEntry(files: Record<string, string>): string {
  const named = NAMED.find(path => files[path])
  if (named) return named
  const screens = Object.keys(files).filter(path => /\.(tsx|jsx)$/.test(path))
  return screens.find(path => HAS_DEFAULT.test(files[path])) ?? screens[0] ?? ''
}

/** How the start file hands over the app: a default export, a named `App`, or it draws the screen itself. */
export function appExportOf(source: string): 'default' | 'named' | 'self' {
  if (HAS_DEFAULT.test(source)) return 'default'
  if (/\bexport\s+(?:async\s+)?(?:function|const|let|class)\s+App\b|\bexport\s*\{[^}]*\bApp\b/.test(source)) return 'named'
  return /\bcreateRoot\s*\(|\bReactDOM\s*\.\s*render\s*\(/.test(source) ? 'self' : 'default'
}
