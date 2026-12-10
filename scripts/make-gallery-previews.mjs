// Usage: node scripts/make-gallery-previews.mjs <folder of .jpg pictures>
// Picture folder comes from: LOCAL_CHROME_PATH=<chrome> GALLERY_SHOTS=<folder> npx vitest run src/lib/component-gallery.live.test.ts
import sharp from 'sharp'
import { readdirSync, mkdirSync } from 'node:fs'
import path from 'node:path'

const from = process.argv[2]
if (!from) { console.error('Give the folder of pictures.'); process.exit(1) }
const to = path.resolve('public/gallery-previews')
mkdirSync(to, { recursive: true })
let n = 0
for (const f of readdirSync(from).filter(f => f.endsWith('.jpg'))) {
  await sharp(path.join(from, f)).resize({ width: 560 }).webp({ quality: 66 }).toFile(path.join(to, f.replace(/\.jpg$/, '.webp')))
  n++
}
console.log(`${n} pictures written to ${to}`)
