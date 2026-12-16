// Prints static page routes (no dynamic segments, not admin/api/dev) for the contrast crawl.
import fs from 'node:fs'; import path from 'node:path'
const root = 'src/app'; const out = []
const walk = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) { if (/^[\[(@_]/.test(e.name) && !/^\(/.test(e.name)) continue; walk(path.join(d, e.name), /^\(/.test(e.name) ? rel : rel + '/' + e.name) } else if (e.name === 'page.tsx') out.push(rel || '/') } }
walk(root, '')
const skip = /^\/(api|admin|dev|refresh|auth|embed|og)(\/|$)/
console.log([...new Set(out)].filter(r => !skip.test(r)).sort().join('\n'))
