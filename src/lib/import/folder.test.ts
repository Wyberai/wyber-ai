import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { packFolder, readSkipped, MAX_SENT_WITH_CONTENT, type ChosenFile } from './folder'
import { planImport, MAX_FILE_CHARS, type Entry } from './collect'

let read: string[] = []
const file = (path: string, content = 'x', size = content.length): ChosenFile => ({ path, size, text: async () => { read.push(path); return content } })
const project = () => [
  file('my-shop/package.json', JSON.stringify({ dependencies: { react: '18' } })),
  file('my-shop/index.html', '<div id="root"></div>'),
  file('my-shop/src/App.jsx', 'export default () => null'),
  file('my-shop/src/lib/distance.ts', 'export const d = 1'),
  file('my-shop/.env', 'SECRET=do-not-send'),
  file('my-shop/certs/server.key', 'PRIVATE KEY do-not-send'),
  file('my-shop/public/logo.png', 'binary'),
  file('my-shop/node_modules/a/index.js'),
  file('my-shop/node_modules/b/index.js'),
  file('my-shop/dist/bundle.js'),
]
const asEntries = (entries: { path: string; content: string }[]): Entry[] => entries.map(e => ({ path: e.path, read: async () => e.content }))

describe('packing a chosen folder', () => {
  it('never reads secret files, pictures, installed packages or build output', async () => {
    read = []
    const packed = await packFolder(project())
    expect(read.sort()).toEqual(['my-shop/index.html', 'my-shop/package.json', 'my-shop/src/App.jsx', 'my-shop/src/lib/distance.ts'])
    expect(JSON.stringify(packed)).not.toContain('do-not-send')
    expect(packed.name).toBe('my-shop')
    expect(packed.skipped).toEqual({ 'node_modules/': 2, 'dist/': 1 })
  })

  it('gives the server what it needs to say what was left out', async () => {
    const packed = await packFolder(project())
    const plan = await planImport(asEntries(packed.entries), { source: 'folder', maxFiles: 150, alreadySkipped: packed.skipped })
    expect(plan.ok).toBe(true)
    if (!plan.ok) return
    expect(Object.keys(plan.files)).toContain('src/lib/distance.ts')
    const leftOut = plan.report.leftOut.map(item => item.path)
    for (const path of ['.env', 'certs/server.key', 'public/logo.png', 'node_modules/', 'dist/']) expect(leftOut).toContain(path)
    expect(plan.report.leftOut.find(item => item.path === 'node_modules/')?.reason).toMatch(/^2 files/)
    expect(Object.keys(plan.files)).not.toContain('.env')
  })

  it('keeps paths as they are when everything sits in one folder inside the project', async () => {
    const packed = await packFolder([file('proj/web/package.json', JSON.stringify({ dependencies: { react: '1' } })), file('proj/web/main.jsx', 'x')])
    const plan = await planImport(asEntries(packed.entries), { source: 'folder', maxFiles: 150 })
    expect(plan.ok && Object.keys(plan.files).includes('web/main.jsx')).toBe(true)
  })

  it('does not read a huge file, and the server reports it as too large', async () => {
    read = []
    const packed = await packFolder([file('p/package.json', JSON.stringify({ dependencies: { react: '1' } })), file('p/src/huge.ts', 'never read', MAX_FILE_CHARS * 5)])
    expect(read).toEqual(['p/package.json'])
    const plan = await planImport(asEntries(packed.entries), { source: 'folder', maxFiles: 150 })
    expect(plan.report?.leftOut).toContainEqual({ path: 'src/huge.ts', reason: 'too large' })
  })

  it('stops sending content past what the server could keep, but still lists those files', async () => {
    const many = Array.from({ length: MAX_SENT_WITH_CONTENT + 25 }, (_, i) => file(`p/src/f${String(i).padStart(4, '0')}.ts`, 'export {}'))
    many.push(file('p/package.json', JSON.stringify({ dependencies: { react: '1' } })))
    const packed = await packFolder(many)
    expect(packed.entries).toHaveLength(MAX_SENT_WITH_CONTENT + 26)
    expect(packed.entries.filter(e => e.content)).toHaveLength(MAX_SENT_WITH_CONTENT)
    const plan = await planImport(asEntries(packed.entries), { source: 'folder', maxFiles: 150 })
    if (!plan.ok) throw new Error('expected a plan')
    // Nothing is kept as an empty stand-in.
    expect(Object.values(plan.files).filter(f => (f as { content?: string }).content === '' )).toEqual([])
  })
})

describe('the skipped-folder list sent by the browser', () => {
  it('keeps plain folder names and counts only', () => {
    expect(readSkipped('{"node_modules/":2,"dist/":1}')).toEqual({ 'node_modules/': 2, 'dist/': 1 })
    for (const bad of [null, 5, 'not json', '[]', '"x"', '{"<img src=x>/":1}', '{"a/":-1}', '{"a/":"many"}', '{"noslash":1}']) expect(readSkipped(bad)).toEqual({})
  })
})

describe('the Import window', () => {
  it('offers a folder and says what is not sent', () => {
    const modal = fs.readFileSync('src/components/dashboard/ImportModal.tsx', 'utf8')
    for (const part of ["['zip', 'folder', 'github']", "setAttribute('webkitdirectory', '')", "t('folderPrivacyNote')", "fd.append('source', 'folder')"]) expect(modal).toContain(part)
  })
})
