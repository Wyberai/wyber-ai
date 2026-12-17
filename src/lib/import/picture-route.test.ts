import { describe, it, expect, vi, beforeEach } from 'vitest'
import JSZip from 'jszip'
import { NextRequest } from 'next/server'

// A ZIP with pictures, sent to the real import route. The database and picture storage are made up.

const inserted: Record<string, unknown>[] = []
const updated: Record<string, unknown>[] = []
const uploaded: string[] = []
let storageDown = false
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'me' } } }) } }),
  createAdminClient: async () => ({
    from: () => ({
      insert: (row: Record<string, unknown>) => { inserted.push(row); return { select: () => ({ single: async () => ({ data: { id: 'p1', name: row.name }, error: null }) }) } },
      update: (change: Record<string, unknown>) => ({ eq: async () => { updated.push(change); return { error: null } } }),
    }),
    storage: {
      createBucket: async () => ({}),
      from: () => ({
        upload: async (key: string) => { if (storageDown) throw new Error('storage down'); uploaded.push(key); return { error: null } },
        getPublicUrl: (key: string) => ({ data: { publicUrl: 'https://store.test/' + key } }),
      }),
    },
  }),
}))

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10])

async function send(extra: Record<string, string> = {}) {
  // Wrapped in one folder, as a ZIP downloaded from a code host is.
  const zip = new JSZip()
  zip.file('shop-main/package.json', JSON.stringify({ dependencies: { react: '18' } }))
  zip.file('shop-main/index.html', '<div id="root"></div>')
  zip.file('shop-main/src/main.jsx', 'import "./App"')
  zip.file('shop-main/src/App.jsx', "import logo from './logo.png'\nexport default () => <img src={logo} />")
  zip.file('shop-main/src/logo.png', PNG)
  zip.file('shop-main/holiday.png', PNG)
  const form = new FormData()
  form.append('file', new File([await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })], 'shop.zip'))
  form.append('name', 'Shop')
  for (const [k, v] of Object.entries(extra)) form.append(k, v)
  const { POST } = await import('@/app/api/projects/import/route')
  return (await POST(new NextRequest('https://x.test/api/projects/import', { method: 'POST', body: form }))).json()
}

beforeEach(() => { inserted.length = 0; updated.length = 0; uploaded.length = 0; storageDown = false })

describe('importing pictures', () => {
  it('says what will be stored, and stores nothing before the person confirms', async () => {
    const answer = await send()
    expect(answer.needsConfirm).toBe(true)
    expect(answer.report.notes.join(' ')).toMatch(/1 picture your app uses will be added.*exact link can open it/)
    expect(uploaded).toEqual([])
    expect(inserted).toEqual([])
    // The picture being added is no longer reported as left out; the unused one still is, and the count agrees.
    const leftOut = answer.report.leftOut.map((i: { path: string }) => i.path)
    expect(leftOut).toContain('holiday.png')
    expect(leftOut).not.toContain('src/logo.png')
    expect(answer.report.notes.join(' ')).toContain('1 picture, font or media file is not imported yet')
  })
  it('finds pictures in a ZIP written with backslashes, as PowerShell 5.1 writes them', async () => {
    const zip = new JSZip()
    for (const [path, body] of Object.entries({
      'package.json': JSON.stringify({ dependencies: { react: '18' } }), 'index.html': '<div id="root"></div>',
      'src\\main.jsx': 'import "./App"', 'src\\App.jsx': "import logo from './logo.png'\nexport default () => <img src={logo} />",
      'src\\logo.png': PNG,
    })) zip.file(path, body as string | Uint8Array)
    const form = new FormData()
    form.append('file', new File([await zip.generateAsync({ type: 'arraybuffer' })], 'cafe.zip'))
    form.append('name', 'Cafe')
    const { POST } = await import('@/app/api/projects/import/route')
    const answer = await (await POST(new NextRequest('https://x.test/api/projects/import', { method: 'POST', body: form }))).json()
    expect(answer.report.notes.join(' ')).toMatch(/1 picture your app uses will be added/)
  })
  it('after confirming, stores only the picture the code uses and points the code at it', async () => {
    await send({ confirm: 'true' })
    expect(uploaded).toHaveLength(1)
    expect(uploaded[0]).toMatch(/^p1\/imported-[0-9a-f]{24}\.png$/)
    const files = updated[0].files as Record<string, { content?: string } | string>
    const app = files['src/App.jsx']
    expect(typeof app === 'string' ? app : app.content).toContain("const logo = 'https://store.test/p1/imported-")
  })
  it('still imports the project when picture storage is down', async () => {
    storageDown = true
    const answer = await send({ confirm: 'true' })
    expect(answer.project.id).toBe('p1')
    expect(answer.report.notes.join(' ')).toMatch(/could not be added/)
    expect(updated).toEqual([])
  })
})
