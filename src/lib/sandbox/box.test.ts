import { describe, expect, it } from 'vitest'
import { runInBox, syncFiles } from './box'
import { fakeBox } from './fake-box'

const project = { 'package.json': '{"dependencies":{}}', 'src/App.tsx': 'export default 1', 'src/.env': 'NOPE' }
const noop = () => {}

describe('syncFiles', () => {
  it('writes only what differs, and never a secrets file', async () => {
    const box = fakeBox()
    expect(await syncFiles(box, project)).toBe(2)
    expect(box.files.has('src/.env')).toBe(false)
    expect(await syncFiles(box, project)).toBe(0)
    expect(await syncFiles(box, { ...project, 'src/App.tsx': 'changed' })).toBe(1)
  })
})

describe('runInBox', () => {
  it('brings back what an install changed: package files yes, node_modules no', async () => {
    const box = fakeBox()
    const out: string[] = []
    const r = await runInBox(box, project, 'npm', ['install', 'left-pad'], { onOutput: o => out.push(o.data) })
    expect(r.exitCode).toBe(0)
    expect(Object.keys(r.changed).sort()).toEqual(['package-lock.json', 'package.json'])
    expect(JSON.parse(r.changed['package.json']).dependencies['left-pad']).toBeTruthy()
    expect(out.join('')).toContain('added 1 package')
    expect(r.deleted).toEqual([])
  })
  it('leaves out secrets, binaries, big files and says why', async () => {
    const box = fakeBox()
    const r = await runInBox(box, project, 'node', ['make-env'], { onOutput: noop })
    expect(Object.keys(r.changed)).toEqual(['notes.md'])
    expect(r.skipped.map(s => s.path).sort()).toEqual(['big.txt', 'bin.dat'])
    expect(r.skipped.find(s => s.path === 'big.txt')?.reason).toMatch(/too large/)
    expect(r.skipped.find(s => s.path === 'bin.dat')?.reason).toMatch(/not a text/)
  })
  it('reports a project file the command removed', async () => {
    const box = fakeBox()
    const r = await runInBox(box, project, 'rm', ['src/App.tsx'], { onOutput: noop })
    expect(r.deleted).toEqual(['src/App.tsx'])
  })
  it('reports a failing command without pretending it worked', async () => {
    const r = await runInBox(fakeBox(), project, 'fail', [], { onOutput: noop })
    expect(r.exitCode).toBe(1)
    expect(r.changed).toEqual({})
  })
  it('says when a command was cut off by the time limit', async () => {
    const r = await runInBox(fakeBox(), project, 'node', ['hang'], { onOutput: noop, timeoutMs: 0 })
    expect(r.exitCode).toBeNull()
    expect(r.timedOut).toBe(true)
  })
  it('cuts very long output at the limit and says so', async () => {
    const chunks: string[] = []
    await runInBox(fakeBox(), project, 'node', ['spam'], { onOutput: o => chunks.push(o.data) })
    const total = chunks.join('')
    expect(total.length).toBeLessThan(450_000)
    expect(total).toContain('output cut here')
  })
  it('does not rewrite files that match on the next command', async () => {
    const box = fakeBox()
    await runInBox(box, project, 'echo', ['a'], { onOutput: noop })
    const w = box.writes
    await runInBox(box, project, 'echo', ['b'], { onOutput: noop })
    expect(box.writes).toBe(w)
  })
})

describe('what a real npm install leaves behind', () => {
  it('does not bring back its download cache, and the lockfile is not pushed out by a cap', async () => {
    const box = fakeBox()
    const r = await runInBox(box, project, 'npm', ['install', 'left-pad'], { onOutput: noop })
    expect(Object.keys(r.changed).sort()).toEqual(['package-lock.json', 'package.json'])
    expect(r.skipped).toEqual([])
  })
  it('keeps package files ahead of the rest when there are more changes than the cap', async () => {
    const files: Record<string, string> = { 'package.json': '{"dependencies":{}}' }
    const box = fakeBox(files)
    const origRun = box.run.bind(box)
    box.run = async (cmd, args, o) => {
      for (let i = 0; i < 40; i++) box.files.set(`docs/note-${String(i).padStart(2, '0')}.md`, Buffer.from('n' + i))
      return origRun(cmd, args, o)
    }
    const r = await runInBox(box, files, 'npm', ['install', 'x'], { onOutput: noop })
    expect(r.changed['package.json']).toBeDefined()
    expect(r.changed['package-lock.json']).toBeDefined()
    expect(Object.keys(r.changed)).toHaveLength(30)
    expect(r.skipped.length).toBeGreaterThan(0)
  })
})
