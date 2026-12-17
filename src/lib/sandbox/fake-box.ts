// An in-memory box for tests. It understands just enough commands to exercise the orchestration.
import { createHash } from 'node:crypto'
import type { Box, Output } from './box'

export function fakeBox(initial: Record<string, string> = {}): Box & { files: Map<string, Buffer>; ran: string[]; stopped: boolean; writes: number } {
  const files = new Map<string, Buffer>(Object.entries(initial).map(([k, v]) => [k, Buffer.from(v)]))
  const box = {
    name: 'fake', files, ran: [] as string[], stopped: false, writes: 0,
    async writeFiles(fs: { path: string; content: Buffer }[]) { for (const f of fs) files.set(f.path, f.content); box.writes += fs.length },
    async run(cmd: string, args: string[], o: { timeoutMs: number; signal?: AbortSignal; onOutput: (x: Output) => void }) {
      box.ran.push([cmd, ...args].join(' '))
      if (cmd === 'npm' && args[0] === 'install') {
        const pkg = JSON.parse(files.get('package.json')?.toString() ?? '{"dependencies":{}}')
        for (const name of args.slice(1).filter(a => !a.startsWith('-'))) pkg.dependencies[name] = '^1.0.0'
        files.set('package.json', Buffer.from(JSON.stringify(pkg, null, 2)))
        files.set('package-lock.json', Buffer.from('{"lock":true}'))
        files.set('node_modules/left-pad/index.js', Buffer.from('module.exports=1'))
        // what a real npm install also leaves in the project folder: its download cache
        for (let i = 0; i < 40; i++) files.set(`.npm/_cacache/content-v2/sha512/${i}/ab/${'f'.repeat(60)}${i}`, Buffer.from(`{"cached":${i}}`))
        files.set('.npm/_logs/2026-12-11-debug.log', Buffer.from('log'))
        o.onOutput({ stream: 'stdout', data: 'added 1 package\n' })
        return { exitCode: 0 }
      }
      if (cmd === 'node' && args[0] === 'make-env') { files.set('.env', Buffer.from('SECRET=1')); files.set('logo.png', Buffer.from([0, 1, 2])); files.set('big.txt', Buffer.alloc(400_000, 97)); files.set('bin.dat', Buffer.from([0, 255, 0])); files.set('notes.md', Buffer.from('hi')); return { exitCode: 0 } }
      if (cmd === 'rm') { for (const a of args.filter(x => !x.startsWith('-'))) files.delete(a); return { exitCode: 0 } }
      if (cmd === 'node' && args[0] === 'hang') { o.onOutput({ stream: 'stderr', data: 'waiting\n' }); return { exitCode: null } }
      if (cmd === 'node' && args[0] === 'spam') { o.onOutput({ stream: 'stdout', data: 'x'.repeat(300_000) }); o.onOutput({ stream: 'stdout', data: 'y'.repeat(300_000) }); return { exitCode: 0 } }
      o.onOutput({ stream: 'stdout', data: `ran ${cmd}\n` }); return { exitCode: cmd === 'fail' ? 1 : 0 }
    },
    async hashes() {
      const out: Record<string, string> = {}
      for (const [p, b] of files) if (!/(^|\/)(node_modules|\.git|dist|build)(\/|$)/.test(p) && !p.startsWith('.npm/')) out[p] = createHash('sha1').update(b).digest('hex')
      return out
    },
    async readFile(p: string) { return files.get(p) ?? null },
    async stop() { box.stopped = true },
  }
  return box
}
