// A pushed web project has to build on the person's host the way a download does: entry points, package list and build
// settings. The stored files are source only. A repository of some other kind (Next.js, a server) is pushed as it is.

import { sanitizeFiles } from '@/lib/sanitize-files'
import { hostingFiles, viteConfigFiles } from '@/lib/hosting-files'

type Files = Record<string, { content: string }>

export function readyToHost(files: Files): Files {
  const paths = Object.keys(files ?? {})
  if (!paths.some(p => /^src\/App\.(tsx|jsx)$/.test(p))) return files
  const pkg = files['package.json']?.content ?? ''
  if (/"(next|nuxt|@angular\/core|svelte|vue)"\s*:/.test(pkg)) return files
  const clean = sanitizeFiles(files) as Files
  const extras = { ...viteConfigFiles(clean), ...hostingFiles(clean) }
  return { ...Object.fromEntries(Object.entries(extras).map(([path, content]) => [path, { content }])), ...clean }
}
