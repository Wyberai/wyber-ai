// Writing one project file through the API (the command line's push). Pure checks; the MCP tool does the saving.

import { createHash } from 'node:crypto'

export const MAX_FILE_BYTES = 300_000
const BLOCKED = /(^|\/)(\.git|node_modules)(\/|$)|(^|\/)(\.env(\..*)?|id_rsa.*|.*\.pem)$/i

export const sha1 = (text: string): string => createHash('sha1').update(text).digest('hex')

/** Why a path cannot be written, or null if it can. */
export function badWritePath(path: string): string | null {
  if (typeof path !== 'string' || !path.trim()) return 'Give the file path, like src/App.tsx.'
  if (path.length > 200 || path.includes('\0')) return 'That file path is not valid.'
  if (path.startsWith('/') || path.startsWith('\\') || /^[a-zA-Z]:/.test(path) || path.split(/[\\/]/).some(p => p === '..' || p === '.')) return 'Use a path inside the project, without .. or a leading slash.'
  if (BLOCKED.test(path.replace(/\\/g, '/'))) return 'Secrets files, .git and node_modules cannot be written this way.'
  return null
}

const LANG: Record<string, string> = { ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript', mjs: 'javascript', json: 'json', css: 'css', html: 'html', md: 'markdown', svg: 'xml', yml: 'yaml', yaml: 'yaml', txt: 'plaintext' }
export const languageForPath = (path: string): string => LANG[(path.split('.').pop() ?? '').toLowerCase()] ?? 'plaintext'

/** Decides a write against what is stored. `expectedSha` is the hash of the content the caller last pulled; omit it to create a new file. */
export function checkWrite(existing: string | undefined, expectedSha: string | undefined, content: string): { ok: true } | { ok: false; error: string } {
  if (Buffer.byteLength(content, 'utf8') > MAX_FILE_BYTES) return { ok: false, error: `That file is larger than ${Math.round(MAX_FILE_BYTES / 1000)} KB.` }
  if (existing === undefined) return { ok: true }
  if (expectedSha === undefined) return { ok: false, error: 'That file already exists. Pull it first so your change is checked against it (send expected_sha).' }
  if (sha1(existing) !== expectedSha) return { ok: false, error: 'This file changed in WyberAi since you pulled it. Pull again and merge, then push.' }
  return { ok: true }
}
