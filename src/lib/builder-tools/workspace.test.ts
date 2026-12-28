import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import { createWorkspace, isLookTool, MAX_MATCHES, MAX_READ_CHARS } from './workspace'

const files = {
  'src/App.tsx': { content: "import { Total } from './Total'\nexport default function App() {\n  return <Total />\n}\n" },
  'src/Total.tsx': { content: 'export function Total() {\n  return <p>Total</p>\n}\n' },
}
const ok = async () => ({})

describe('the builder looking at a project', () => {
  it('reads a file and names the files when the path is wrong', async () => {
    const ws = createWorkspace(files, ok)
    expect((await ws.run('read_file', { path: 'src/Total.tsx' })).content).toContain('<p>Total</p>')
    const miss = await ws.run('read_file', { path: 'constructor' })
    expect(miss.isError).toBe(true)
    expect(miss.content).toContain('src/App.tsx')
  })

  it('cuts off very long files and very long result lists', async () => {
    const ws = createWorkspace({ big: 'x'.repeat(MAX_READ_CHARS + 5), many: 'hit\n'.repeat(MAX_MATCHES + 10) }, ok)
    expect((await ws.run('read_file', { path: 'big' })).content).toContain('5 more characters')
    const found = (await ws.run('search_files', { query: 'HIT' })).content.split('\n')
    expect(found).toHaveLength(MAX_MATCHES + 1)
  })

  it('searches with file and line', async () => {
    const ws = createWorkspace(files, ok)
    expect((await ws.run('search_files', { query: 'total />' })).content).toBe('src/App.tsx:3: return <Total />')
  })

  it('follows its own changes, and says when an edit does not match', async () => {
    const ws = createWorkspace(files, ok)
    expect(ws.edit('src/Total.tsx', '<p>Total</p>', '<p>Sum</p>')).toBe(true)
    expect(ws.edit('src/Total.tsx', '<p>Nothing like this</p>', '')).toBe(false)
    ws.write('src/New.tsx', 'export const n = 1')
    expect((await ws.run('read_file', { path: 'src/Total.tsx' })).content).toContain('Sum')
    expect((await ws.run('read_file', { path: 'src/New.tsx' })).isError).toBeUndefined()
  })

  it('reports a failed build, and never says it passed when the check could not run', async () => {
    const broken = createWorkspace(files, async () => ({ error: 'Expected ";"' }))
    expect((await broken.run('check_project', {})).content).toContain('Expected ";"')
    const down = createWorkspace(files, async () => { throw new Error('no bundler') })
    expect((await down.run('check_project', {})).isError).toBe(true)
    expect((await createWorkspace(files, ok).run('check_project', {})).content).toBe('The project builds.')
  })

  it('is off unless switched on, and the builder offers the same list on every turn', () => {
    const route = fs.readFileSync('src/app/api/generate/route.ts', 'utf8')
    expect(route).toContain('builderReadToolsOn()')
    expect(route).not.toContain('tools: [writeFileTool, editFileTool]')
    expect(isLookTool('write_file')).toBe(false)
  })
})
