import { describe, it, expect, vi } from 'vitest'
import JSZip from 'jszip'
import { NextRequest } from 'next/server'
import { packFolder, type ChosenFile } from './folder'

// A chosen folder, packed as the browser packs it, sent to the real import route. The database is made up.

const inserted: Record<string, unknown>[] = []
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'me' } } }) } }),
  createAdminClient: async () => ({ from: () => ({ insert: (row: Record<string, unknown>) => { inserted.push(row); return { select: () => ({ single: async () => ({ data: { id: 'p1', name: row.name }, error: null }) }) } } }) }),
}))

const file = (path: string, content = 'x'): ChosenFile => ({ path, size: content.length, text: async () => content })

async function send(extra: Record<string, string>) {
  // "app" is a folder name that a ZIP upload must not strip; a chosen folder of that name is still the project's top.
  const packed = await packFolder([
    file('app/package.json', JSON.stringify({ dependencies: { react: '18' } })),
    file('app/index.html', '<div id="root"></div>'),
    file('app/src/main.jsx', 'import "./App"'),
    file('app/src/App.jsx', 'export default () => null'),
    file('app/.env', 'TOKEN=do-not-send'),
    file('app/node_modules/x/index.js'),
  ])
  const zip = new JSZip()
  for (const e of packed.entries) zip.file(e.path, e.content, { createFolders: false })
  const form = new FormData()
  form.append('file', new File([await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })], 'app.zip'))
  form.append('name', 'My folder')
  form.append('source', 'folder')
  form.append('skipped', JSON.stringify(packed.skipped))
  for (const [k, v] of Object.entries(extra)) form.append(k, v)
  const { POST } = await import('@/app/api/projects/import/route')
  return (await POST(new NextRequest('https://x.test/api/projects/import', { method: 'POST', body: form }))).json()
}

describe('importing a chosen folder', () => {
  it('shows what stays behind before creating anything', async () => {
    const answer = await send({})
    expect(answer.needsConfirm).toBe(true)
    expect(inserted).toEqual([])
    const leftOut = answer.report.leftOut.map((i: { path: string }) => i.path)
    expect(leftOut).toEqual(expect.arrayContaining(['.env', 'node_modules/']))
  })
  it('creates a private project with the same paths, and no secrets', async () => {
    const answer = await send({ confirm: 'true' })
    expect(answer.project.id).toBe('p1')
    const row = inserted[0]
    expect(row.user_id).toBe('me')
    expect(row.is_public).toBe(false)
    expect(Object.keys(row.files as object)).toEqual(expect.arrayContaining(['package.json', 'index.html', 'src/main.jsx', 'src/App.jsx']))
    expect(Object.keys(row.files as object)).not.toContain('.env')
    expect(JSON.stringify(row)).not.toContain('do-not-send')
  })
})
