// The Vercel Sandbox connection. On a Vercel deployment it signs in by itself (OIDC); nothing is stored here.
// Each box is one small isolated machine: 1 vCPU, a short lifetime, and internet access only to the package registries.

import { Sandbox } from '@vercel/sandbox'
import type { Box } from './box'
import { LIMITS, NETWORK_ALLOW } from './policy'

const PRUNE = ['node_modules', '.git', 'dist', 'build', '.next', '.vercel', '.cache', 'coverage', '.turbo', '.npm', '.pnpm-store', '.yarn', '.config', '.local', '.bun', '.node-gyp']

export function wrap(sb: Sandbox): Box {
  return {
    name: sb.name,
    async writeFiles(files) { await sb.writeFiles(files.map(f => ({ path: f.path, content: f.content }))) },
    async run(cmd, args, o) {
      const c = await sb.runCommand({ cmd, args, detached: true, timeoutMs: o.timeoutMs })
      const stop = () => { void c.kill('SIGKILL').catch(() => {}) }
      o.signal?.addEventListener('abort', stop, { once: true })
      const drain = (async () => { for await (const l of c.logs()) o.onOutput({ stream: l.stream === 'stderr' ? 'stderr' : 'stdout', data: l.data }) })()
      try {
        const done = await c.wait()
        await drain.catch(() => {})
        return { exitCode: typeof done.exitCode === 'number' ? done.exitCode : null }
      } finally { o.signal?.removeEventListener('abort', stop) }
    },
    async hashes() {
      const prune = PRUNE.flatMap((n, i) => (i ? ['-o', '-name', n] : ['-name', n]))
      const r = await sb.runCommand({ cmd: 'find', args: ['.', '(', ...prune, ')', '-prune', '-o', '-type', 'f', '-exec', 'sha1sum', '{}', '+'] })
      const out: Record<string, string> = {}
      for (const line of (await r.stdout()).split('\n')) {
        const m = /^([0-9a-f]{40})\s+\.\/(.+)$/.exec(line)
        if (m) out[m[2]] = m[1]
      }
      return out
    },
    async readFile(path) { return sb.readFileToBuffer({ path }) },
    async stop() { await sb.stop() },
  }
}

const tag = (id: string): string => id.slice(0, 60)

export async function createBox(who: { userId: string; projectId: string }): Promise<Box> {
  const sb = await Sandbox.create({
    timeout: LIMITS.sandboxMs,
    resources: { vcpus: LIMITS.vcpus },
    networkPolicy: { allow: NETWORK_ALLOW },
    tags: { userId: tag(who.userId), projectId: tag(who.projectId), app: 'wyberai-terminal' },
  })
  return wrap(sb)
}

/** An existing box, only if it is still running and belongs to this person and project. */
export async function getBox(name: string, who: { userId: string; projectId: string }): Promise<Box | null> {
  try {
    const sb = await Sandbox.get({ name })
    if (sb.tags?.userId !== tag(who.userId) || sb.tags?.projectId !== tag(who.projectId)) return null
    if (sb.status !== 'running') return null
    return wrap(sb)
  } catch { return null }
}
