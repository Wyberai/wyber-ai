import { describe, it, expect, vi } from 'vitest'
import { MAX_PICTURE_BYTES, pictureRefs, pictureType, rewritePictures } from './pictures'
import { planPictures, storePictures, type PictureEntry } from './pictures-store'
import { packFolder, MAX_PICTURE_UPLOAD_BYTES } from './folder'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])
const entry = (path: string, bytes: Uint8Array = PNG, declaredSize = bytes.length): PictureEntry => ({ path, declaredSize, bytes: async () => bytes })
const files = {
  'src/App.tsx': { content: "import React from 'react'\nimport logo from './assets/logo.png';\nimport hero from '@/assets/hero.jpg'\nexport default () => <><img src={logo}/><img src=\"/images/team.webp\"/><img src={require('./assets/dot.gif')}/></>" },
  'src/index.css': { content: ".a{background:url('./assets/bg.png')}\n.b{background:url(/images/team.webp)}\n.c{background:url(https://x.test/a.png)}" },
}
const have = ['src/assets/logo.png', 'src/assets/hero.jpg', 'src/assets/dot.gif', 'src/assets/bg.png', 'public/images/team.webp', 'public/unused.png']

describe('which pictures the code uses', () => {
  it('finds imports, require, plain paths and CSS, and nothing unused or on the web', () => {
    const refs = pictureRefs(files, have)
    expect([...new Set(refs.map(r => r.target))].sort()).toEqual(['public/images/team.webp', 'src/assets/bg.png', 'src/assets/dot.gif', 'src/assets/hero.jpg', 'src/assets/logo.png'])
  })
  it('points the code at the stored pictures and leaves it valid', () => {
    const refs = pictureRefs(files, have)
    const out = rewritePictures(files, refs, new Map(have.map(p => [p, 'https://store.test/' + p.split('/').pop()])))
    const app = out['src/App.tsx'].content
    expect(app).toContain("const logo = 'https://store.test/logo.png';")
    expect(app).toContain("const hero = 'https://store.test/hero.jpg';")
    expect(app).toContain('src="https://store.test/team.webp"')
    expect(app).toContain("src={'https://store.test/dot.gif'}")
    expect(out['src/index.css'].content).toContain("url('https://store.test/bg.png')")
    expect(out['src/index.css'].content).toContain('url(https://x.test/a.png)')
  })
  it('keeps the original reference when a picture has no address, or an address that could break the code', () => {
    const refs = pictureRefs(files, have)
    expect(rewritePictures(files, refs, new Map())).toEqual(files)
    expect(rewritePictures(files, refs, new Map([['src/assets/logo.png', "https://x.test/a'; alert(1); '"]]))).toEqual(files)
  })
  it('never climbs out of the project', () => {
    expect(pictureRefs({ 'src/a.ts': "const x = '../../../secret.png'" }, ['secret.png'])).toEqual([])
  })
})

describe('storing pictures', () => {
  const bucket = () => { const uploaded: string[] = []; return { uploaded, upload: vi.fn(async (key: string) => { uploaded.push(key); return { error: null } }), getPublicUrl: (key: string) => ({ data: { publicUrl: 'https://store.test/' + key } }) } }

  it('plans from names and sizes, leaving out what is too large', () => {
    const plan = planPictures(files, [entry('src/assets/logo.png'), entry('src/assets/hero.jpg', PNG, MAX_PICTURE_BYTES + 1), entry('public/unused.png')])
    expect([...plan.chosen.keys()]).toEqual(['src/assets/logo.png'])
    expect(plan.left).toEqual(['src/assets/hero.jpg'])
  })
  it('checks the real bytes, whatever the name or declared size says', async () => {
    const plan = planPictures(files, [entry('src/assets/logo.png', new TextEncoder().encode('<script>not a picture</script>')), entry('src/assets/bg.png', new Uint8Array(MAX_PICTURE_BYTES + 10), 100)])
    const b = bucket()
    const r = await storePictures(files, plan, 'p1', b)
    expect(r.added).toBe(0)
    expect(r.failed.sort()).toEqual(['src/assets/bg.png', 'src/assets/logo.png'])
    expect(b.uploaded).toEqual([])
    expect(r.files).toEqual(files)
  })
  it('stores under the project, and a failed upload leaves that reference as it was', async () => {
    const plan = planPictures(files, [entry('src/assets/logo.png'), entry('src/assets/bg.png', new Uint8Array([...PNG, 9]))])
    const b = bucket()
    b.upload.mockImplementationOnce(async () => ({ error: 'no' }) as never)
    const r = await storePictures(files, plan, 'p1', b)
    expect(r.added).toBe(1)
    expect(r.failed).toEqual(['src/assets/bg.png'])
    expect(b.uploaded.every(k => k.startsWith('p1/imported-'))).toBe(true)
    expect(r.files['src/index.css'].content).toContain("url('./assets/bg.png')")
  })
  it('knows a picture by its first bytes', () => {
    expect(pictureType('a.png', PNG)).toBe('image/png')
    expect(pictureType('a.jpg', PNG)).toBeNull()
    expect(pictureType('a.svg', PNG)).toBeNull()
  })
})

describe('pictures from a chosen folder', () => {
  const chosen = (path: string, text: string, size = text.length) => ({ path: 'shop/' + path, size, text: async () => text, bytes: vi.fn(async () => PNG) })

  it('sends only pictures the code uses, within the upload limit', async () => {
    const used = chosen('src/logo.png', '', 1000)
    const unused = chosen('holiday.png', '', 1000)
    const huge = chosen('src/huge.png', '', MAX_PICTURE_UPLOAD_BYTES + 1)
    const packed = await packFolder([chosen('src/App.tsx', "import a from './logo.png'\nimport b from './huge.png'"), used, unused, huge])
    expect(packed.pictures.map(p => p.path)).toEqual(['src/logo.png'])
    expect(unused.bytes).not.toHaveBeenCalled()
    expect(huge.bytes).not.toHaveBeenCalled()
    expect(packed.entries.map(e => e.path)).toContain('src/huge.png')
    expect(packed.entries.map(e => e.path)).not.toContain('src/logo.png')
  })
})
