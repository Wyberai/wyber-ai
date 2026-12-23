// After writing apps-full/<slug>/{app.mjs,public/app.js,public/style.css,store.mjs,test.mjs,about.json}:
// adds the page and README, runs the app's checks and takes its store pictures.
//   node scripts/app-store/finish-app.mjs <slug>…
import { readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const passed = []
for (const slug of process.argv.slice(2)) {
  const dir = join(root, 'apps-full', slug)
  const about = join(dir, 'about.json')
  if (existsSync(about)) {
    const a = JSON.parse(readFileSync(about, 'utf8'))
    // A manifest marks a phone app: installable, with the phone frame.
    const phone = existsSync(join(dir, 'public/manifest.json'))
    const extraHead = phone ? '<link rel="manifest" href="/manifest.json"><link rel="apple-touch-icon" href="/icon.svg"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><link rel="stylesheet" href="/phone.css">' : ''
    writeFileSync(join(dir, 'public/index.html'), `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${a.title}</title><link rel="icon" href="data:,">\n<link rel="stylesheet" href="/base.css">${extraHead}<link rel="stylesheet" href="/style.css"></head>\n<body><div id="root"></div><script type="module" src="/app.js"></script></body></html>\n`)
    writeFileSync(join(dir, 'README.md'), `# ${a.title}\n\n${a.what} Needs Node 22.13 or newer. Nothing to install.\n\n    node app.mjs\n\nOpen http://localhost:${a.port} and create the owner account.${a.extra ? ' ' + a.extra : ''} Keep the \`_kit\` folder beside this one.\nSet \`SAMPLE=off\` before the first run to start empty. Data is in \`data/app.db\`.\n\n## What it does\n${a.does.map((d) => '- ' + d).join('\n')}\n- Owner and staff accounts, API keys, signed webhooks, MCP at \`/mcp\`.\n\n## Not included\n${a.not} Put it behind HTTPS before using it on the internet.\n`)
    rmSync(about)
  }
  const test = spawnSync(process.execPath, [join(dir, 'test.mjs')], { cwd: root, encoding: 'utf8', timeout: 90_000 })
  const out = (test.stdout + test.stderr).split('\n').filter((l) => l && !/process|running instance/.test(l)).join('\n')
  console.log(out)
  if (test.status === 0 && !/FAILED/.test(out)) passed.push(slug)
  else console.log(`NOT ADDED: ${slug}`)
}
if (passed.length) {
  const shots = spawnSync(process.execPath, [join(root, 'scripts/app-store/build-full.mjs'), ...passed], { cwd: root, encoding: 'utf8', timeout: 180_000 })
  console.log(shots.stdout, shots.status === 0 ? '' : shots.stderr.slice(0, 1500))
}
