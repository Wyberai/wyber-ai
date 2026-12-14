// WyberAi command line: list your projects, pull their files to a folder, edit them on your computer, and push the changes back.
// Download this file from https://wyberai.com/wyber.mjs and run it with Node 18 or newer. No packages. Make a key in Settings -> API Keys, then:
//   WYBER_API_KEY=wyb_... node wyber.mjs projects
//   WYBER_API_KEY=wyb_... node wyber.mjs pull <project-id> [folder]
//   WYBER_API_KEY=wyb_... node wyber.mjs tools
//   WYBER_API_KEY=wyb_... node wyber.mjs call <tool> '{"project_id":"..."}'
//   WYBER_API_KEY=wyb_... node wyber.mjs push [folder] [--dry]   (needs a full-access key)
//   WYBER_API_KEY=wyb_... node wyber.mjs dev [folder]             (pushes each save; Ctrl+C to stop)
// A read-only key is enough for projects, files, pull and tools. pull saves .wyber.json (the project and a fingerprint of every file);
// push sends only files you changed, and refuses a file that was changed in WyberAi after your pull. Deleting a file is not pushed.
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'

const BASE = (process.env.WYBER_URL || 'https://wyberai.com').replace(/\/$/, '')
const KEY = process.env.WYBER_API_KEY || ''

/** A project path that stays inside the target folder, or null. Rejects absolute paths, drive letters and "..". */
export function safePath(root, rel) {
  if (typeof rel !== 'string' || !rel || rel.includes('\0') || rel.startsWith('/') || rel.startsWith('\\') || /^[a-zA-Z]:/.test(rel)) return null
  if (rel.split(/[\\/]/).some(part => part === '..')) return null
  const full = resolve(root, rel)
  return full.startsWith(resolve(root) + sep) ? full : null
}

const sha1 = text => createHash('sha1').update(text).digest('hex')
const SKIP = /(^|\/)(\.git|node_modules|\.wyber\.json)(\/|$)|(^|\/)\.env(\..*)?$/

async function walk(dir, base = dir, out = []) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = resolve(dir, e.name)
    const rel = full.slice(resolve(base).length + 1).split(sep).join('/')
    if (SKIP.test(rel)) continue
    if (e.isDirectory()) await walk(full, base, out)
    else if (e.isFile()) out.push([rel, full])
  }
  return out
}

/** Sends the files that differ from the last pull. Returns how many were written. */
async function push(folder, dry) {
  const dir = resolve(folder || '.')
  let manifest
  try { manifest = JSON.parse(await readFile(resolve(dir, '.wyber.json'), 'utf8')) } catch { console.error('No .wyber.json here. Run "pull <project-id> <folder>" first.'); process.exit(2) }
  let sent = 0
  for (const [rel, full] of await walk(dir)) {
    const text = await readFile(full, 'utf8')
    const hash = sha1(text)
    if (manifest.files[rel] === hash) continue
    if (dry) { console.log(`would push ${rel}`); sent++; continue }
    const args = { project_id: manifest.projectId, path: rel, content: text }
    if (rel in manifest.files) args.expected_sha = manifest.files[rel]
    const res = await fetch(BASE + '/api/v1/tools/write_file', { method: 'POST', headers: { 'x-api-key': KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args) })
    const json = await res.json().catch(() => ({}))
    if (!res.ok || json.ok === false) { console.error(`Not pushed ${rel}: ${json.error || res.statusText}`); continue }
    manifest.files[rel] = hash
    sent++
    console.log(`pushed ${rel}`)
  }
  if (!dry) await writeFile(resolve(dir, '.wyber.json'), JSON.stringify(manifest, null, 2))
  return sent
}

async function api(method, path, body) {
  if (!KEY) { console.error('Set WYBER_API_KEY (Settings -> API Keys).'); process.exit(2) }
  const res = await fetch(BASE + path, { method, headers: { 'x-api-key': KEY, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  const json = await res.json().catch(() => ({}))
  if (!res.ok || json.ok === false) { console.error(`Error ${res.status}: ${json.error || res.statusText}`); process.exit(1) }
  return json
}
const call = (tool, args = {}) => api('POST', `/api/v1/tools/${tool}`, args).then(j => j.result)

async function main(argv) {
  const [cmd, a, b] = argv
  if (cmd === 'tools') {
    const j = await api('GET', '/api/v1/tools')
    for (const t of j.tools) console.log(`${t.readOnly ? 'read ' : 'write'}  ${t.name}`)
  } else if (cmd === 'projects') {
    const r = await call('list_projects')
    for (const p of r.projects) console.log(`${p.id}  ${p.name ?? '(no name)'}  ${p.updated_at ?? ''}`)
  } else if (cmd === 'files' && a) {
    const r = await call('list_files', { project_id: a })
    console.log(r.files.join('\n'))
  } else if (cmd === 'pull' && a) {
    const dir = resolve(b || a)
    const { files } = await call('list_files', { project_id: a })
    let n = 0
    const manifest = { projectId: a, files: {} }
    for (const rel of files) {
      const target = safePath(dir, rel)
      if (!target) { console.error(`Skipped unsafe path: ${rel}`); continue }
      const { content } = await call('read_file', { project_id: a, path: rel })
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, content ?? '')
      manifest.files[rel] = sha1(content ?? '')
      n++
    }
    await writeFile(resolve(dir, '.wyber.json'), JSON.stringify(manifest, null, 2))
    console.log(`Pulled ${n} file${n === 1 ? '' : 's'} into ${dir}`)
  } else if (cmd === 'push') {
    const dry = argv.includes('--dry')
    const folder = argv.slice(1).find(x => !x.startsWith('--'))
    const n = await push(folder, dry)
    console.log(dry ? `${n} file(s) would be pushed.` : `Pushed ${n} file(s).`)
  } else if (cmd === 'dev') {
    const folder = a || '.'
    console.log(`Watching ${resolve(folder)}. Each saved change is pushed. Ctrl+C to stop.`)
    for (;;) { try { await push(folder, false) } catch (e) { console.error(String(e?.message || e)) } await new Promise(r => setTimeout(r, 2000)) }
  } else if (cmd === 'call' && a) {
    let args = {}
    if (b) { try { args = JSON.parse(b) } catch { console.error('The arguments must be JSON, like \'{"project_id":"..."}\'.'); process.exit(2) } }
    console.log(JSON.stringify(await call(a, args), null, 2))
  } else {
    console.log('wyber projects | files <id> | pull <id> [folder] | push [folder] [--dry] | dev [folder] | tools | call <tool> [json]\nSet WYBER_API_KEY. Optional WYBER_URL.')
    process.exit(cmd ? 2 : 0)
  }
}

import { pathToFileURL } from 'node:url'
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2)).catch(e => { console.error(String(e?.message || e)); process.exit(1) })
