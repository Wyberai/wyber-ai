// What the terminal will run. One command at a time, from a fixed list of programs. No shell: no pipes, chaining, redirects or
// substitution (an `npm run` script covers those, and runs inside the sandbox). Pure, so it can be tested without a sandbox.

export const PROGRAMS = ['npm', 'npx', 'pnpm', 'yarn', 'node', 'ls', 'cat', 'pwd', 'echo', 'mkdir', 'cp', 'mv', 'rm', 'grep', 'find', 'head', 'tail', 'wc', 'tsc', 'vitest', 'eslint', 'prettier'] as const
export const MAX_LINE = 400
export const MAX_ARGS = 40

export type Parsed = { ok: true; cmd: string; args: string[] } | { ok: false; error: string }

const OPERATORS = /[|;&<>`]|\$\(|\$\{|\n|\r/

/** Splits a command line like a shell would for plain words and quotes, but refuses anything that would need a shell. */
export function parseCommand(line: string): Parsed {
  const text = String(line ?? '').trim()
  if (!text) return { ok: false, error: 'Type a command.' }
  if (/[\r\n]/.test(text)) return { ok: false, error: 'Run one command at a time. Put it on a single line.' }
  if (text.length > MAX_LINE) return { ok: false, error: `That command is longer than ${MAX_LINE} characters.` }
  const tokens: string[] = []
  let cur = '', quote: '"' | "'" | null = null, started = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quote) {
      if (c === quote) { quote = null; continue }
      if (quote === '"' && c === '\\' && i + 1 < text.length && /["\\$`]/.test(text[i + 1])) { cur += text[++i]; continue }
      if (quote === '"' && (c === '`' || (c === '$' && /[({]/.test(text[i + 1] ?? '')))) return { ok: false, error: 'Command substitution is not allowed here.' }
      cur += c; continue
    }
    if (c === '"' || c === "'") { quote = c; started = true; continue }
    if (/\s/.test(c)) { if (started || cur) { tokens.push(cur); cur = ''; started = false } continue }
    if (OPERATORS.test(c) || (c === '$' && /[({]/.test(text[i + 1] ?? ''))) return { ok: false, error: 'Run one command at a time. Pipes, chaining (; & |), redirects and substitution are not allowed. Put steps in an npm script instead.' }
    cur += c; started = true
  }
  if (quote) return { ok: false, error: 'A quote was opened and not closed.' }
  if (started || cur) tokens.push(cur)
  const [cmd, ...args] = tokens
  if (!cmd) return { ok: false, error: 'Type a command.' }
  if (cmd.includes('/') || cmd.includes('\\')) return { ok: false, error: 'Use a program name such as npm or node, not a path.' }
  if (!(PROGRAMS as readonly string[]).includes(cmd)) return { ok: false, error: `"${cmd}" is not available here. You can run: ${PROGRAMS.join(', ')}.` }
  if (args.length > MAX_ARGS) return { ok: false, error: `That has more than ${MAX_ARGS} arguments.` }
  // Paths stay inside the project folder.
  for (const a of args) if (!a.startsWith('-') && (/^\/(?!vercel\/sandbox)/.test(a) || a.split('/').includes('..'))) return { ok: false, error: 'Paths must stay inside the project folder.' }
  if (cmd === 'rm' && args.some(a => /^-[a-z]*[rf][a-z]*$/i.test(a)) && args.some(a => a === '.' || a === './' || a === '*' || a === '/')) return { ok: false, error: 'That would delete the whole project folder.' }
  return { ok: true, cmd, args }
}

/** Files a command may bring back into the project: not packages, build output, caches, or anything secret. */
const SKIP = /(^|\/)(node_modules|\.git|\.next|dist|build|coverage|\.cache|\.turbo|\.vercel|\.wyber)(\/|$)|(^|\/)\.env(\..*)?$|\.(log|pem|key|tgz|zip|png|jpe?g|gif|webp|ico|woff2?|mp4|mov|pdf)$/i
/** Tool folders that start with a dot (the npm cache, editor and tool settings) are never the project's own, except these. */
const DOT_FOLDERS_KEPT = new Set(['.github', '.vscode', '.husky', '.storybook'])
const inToolFolder = (path: string): boolean => path.split('/').slice(0, -1).some(seg => seg.startsWith('.') && !DOT_FOLDERS_KEPT.has(seg))

export const bringsBack = (path: string): boolean => !!path && !path.startsWith('/') && !path.split('/').includes('..') && !SKIP.test(path) && !inToolFolder(path)

/** The files people care about most come first, so a cap can never push out package.json or the lockfile. */
export const importance = (path: string): number => (/^package(-lock)?\.json$|^(pnpm-lock\.yaml|yarn\.lock)$/.test(path) ? 0 : /^(src|app|pages|components|lib|public)\//.test(path) ? 1 : !path.includes('/') ? 2 : 3)

export const LIMITS = { fileBytes: 300_000, files: 30, vcpus: 1, sandboxMs: 15 * 60_000, commandMs: 4 * 60_000, dailyMs: 30 * 60_000, outputChars: 400_000 }
export const NETWORK_ALLOW = ['registry.npmjs.org', 'registry.yarnpkg.com']
