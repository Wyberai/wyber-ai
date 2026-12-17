import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { GALLERY } from './component-gallery'
import { thumbUrl } from './gallery-thumb'

describe('every design has a picture people can see before they choose it', () => {
  it('has a file in public/gallery-previews for each option', () => {
    const missing = GALLERY.filter(o => !existsSync(path.join(process.cwd(), 'public', thumbUrl(o.id)))).map(o => o.id)
    expect(missing, 'Run: LOCAL_CHROME_PATH=... GALLERY_SHOTS=<dir> npx vitest run src/lib/component-gallery.live.test.ts, then node scripts/make-gallery-previews.mjs <dir>').toEqual([])
  })
})
