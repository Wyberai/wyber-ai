// Running one command in an isolated box and working out what it changed.
// The box is anything that can write files, run a program and hash its files (a Vercel Sandbox in production, an in-memory one in tests).

import { LIMITS, bringsBack, importance } from './policy'

export interface Output { stream: 'stdout' | 'stderr'; data: string }
export interface Box {
  name: string
  writeFiles(files: { path: string; content: Buffer }[]): Promise<void>
  /** Runs a program (no shell) in the project folder. Calls `onOutput` as text arrives. Resolves with the exit code (null if it was killed). */
  run(cmd: string, args: string[], opts: { timeoutMs: number; signal?: AbortSignal; onOutput: (o: Output) => void }): Promise<{ exitCode: number | null }>
  /** sha1 of every file in the project folder except package folders and build output, keyed by relative path. */
  hashes(): Promise<Record<string, string>>
  readFile(path: string): Promise<Buffer | null>
  stop(): Promise<void>
}

const sha1 = async (buf: Buffer): Promise<string> => (await import('node:crypto')).createHash('sha1').update(buf).digest('hex')

export interface RunResult {
  exitCode: number | null
  changed: Record<string, string>
  deleted: string[]
  skipped: { path: string; reason: string }[]
  timedOut: boolean
}

/** Makes the box match the project (only files that differ are written). Returns how many were written. */
export async function syncFiles(box: Box, files: Record<string, string>): Promise<number> {
  const have = await box.hashes()
  const todo: { path: string; content: Buffer }[] = []
  for (const [path, text] of Object.entries(files)) {
    if (!bringsBack(path) && !/^package(-lock)?\.json$/.test(path)) continue
    const buf = Buffer.from(text, 'utf8')
    if (have[path] !== (await sha1(buf))) todo.push({ path, content: buf })
  }
  if (todo.length) await box.writeFiles(todo)
  return todo.length
}

const isText = (b: Buffer): boolean => !b.subarray(0, 8000).includes(0)

export async function runInBox(box: Box, project: Record<string, string>, cmd: string, args: string[], opts: { signal?: AbortSignal; onOutput: (o: Output) => void; timeoutMs?: number }): Promise<RunResult> {
  await syncFiles(box, project)
  const before = await box.hashes()
  const started = Date.now()
  let sent = 0
  const limited = (o: Output) => {
    if (sent >= LIMITS.outputChars) return
    sent += o.data.length
    opts.onOutput(sent > LIMITS.outputChars ? { ...o, data: o.data.slice(0, o.data.length - (sent - LIMITS.outputChars)) + '\n[output cut here: it was longer than the limit]\n' } : o)
  }
  const { exitCode } = await box.run(cmd, args, { timeoutMs: opts.timeoutMs ?? LIMITS.commandMs, signal: opts.signal, onOutput: limited })
  const timedOut = exitCode === null && Date.now() - started >= (opts.timeoutMs ?? LIMITS.commandMs) - 500
  const after = await box.hashes()

  const changed: Record<string, string> = {}
  const skipped: RunResult['skipped'] = []
  const paths = Object.keys(after).filter(p => after[p] !== before[p] && bringsBack(p)).sort((a, b) => importance(a) - importance(b) || a.localeCompare(b))
  for (const p of paths) {
    if (Object.keys(changed).length >= LIMITS.files) { skipped.push({ path: p, reason: `more than ${LIMITS.files} changed files` }); continue }
    const buf = await box.readFile(p)
    if (!buf) { skipped.push({ path: p, reason: 'could not be read' }); continue }
    if (buf.length > LIMITS.fileBytes) { skipped.push({ path: p, reason: 'too large to bring back' }); continue }
    if (!isText(buf)) { skipped.push({ path: p, reason: 'not a text file' }); continue }
    changed[p] = buf.toString('utf8')
  }
  // A project file the command removed. Package folders and build output are not the project's, so they never count.
  const deleted = Object.keys(project).filter(p => p in before && !(p in after) && bringsBack(p)).sort()
  return { exitCode, changed, deleted, skipped, timedOut }
}
