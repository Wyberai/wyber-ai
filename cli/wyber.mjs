#!/usr/bin/env node
// WyberAi command line: list your projects and pull their files to a folder, or call any tool your API key may use.
// Node 18+, no packages. Make a key in Settings -> API Keys, then:
//   WYBER_API_KEY=wyb_... node cli/wyber.mjs projects
//   WYBER_API_KEY=wyb_... node cli/wyber.mjs pull <project-id> [folder]
//   WYBER_API_KEY=wyb_... node cli/wyber.mjs tools
//   WYBER_API_KEY=wyb_... node cli/wyber.mjs call <tool> '{"project_id":"..."}'
// A read-only key is enough for projects, files, pull and tools. Pushing files back is not part of this version.
import { mkdir, writeFile } from 'node:fs/promises'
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
    for (const rel of files) {
      const target = safePath(dir, rel)
      if (!target) { console.error(`Skipped unsafe path: ${rel}`); continue }
      const { content } = await call('read_file', { project_id: a, path: rel })
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, content ?? '')
      n++
    }
    console.log(`Pulled ${n} file${n === 1 ? '' : 's'} into ${dir}`)
  } else if (cmd === 'call' && a) {
    let args = {}
    if (b) { try { args = JSON.parse(b) } catch { console.error('The arguments must be JSON, like \'{"project_id":"..."}\'.'); process.exit(2) } }
    console.log(JSON.stringify(await call(a, args), null, 2))
  } else {
    console.log('wyber projects | files <id> | pull <id> [folder] | tools | call <tool> [json]\nSet WYBER_API_KEY. Optional WYBER_URL.')
    process.exit(cmd ? 2 : 0)
  }
}

import { pathToFileURL } from 'node:url'
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2)).catch(e => { console.error(String(e?.message || e)); process.exit(1) })
