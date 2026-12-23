// Joins screenshots into one picture for side-by-side review.  node scripts/app-store/sheet.mjs out.jpg slug...
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const puppeteer = createRequire(join(root, 'package.json'))('puppeteer-core')
const [out, ...slugs] = process.argv.slice(2)
const cells = slugs.map((s) => `<figure><img src="data:image/jpeg;base64,${readFileSync(join(root, 'public/app-previews/shots', s + '.jpg')).toString('base64')}"><figcaption>${s}</figcaption></figure>`).join('')
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
const p = await b.newPage()
await p.setViewport({ width: 1600, height: 400 })
await p.setContent(`<style>body{margin:0;background:#888;display:grid;grid-template-columns:repeat(${process.env.COLS||4},1fr);gap:6px;font:14px system-ui}figure{margin:0;background:#fff}img{width:100%;height:${process.env.H||250}px;object-fit:contain;background:#444}</style>${cells}`)
await p.screenshot({ path: out, type: 'jpeg', quality: 80, fullPage: true })
await b.close()
