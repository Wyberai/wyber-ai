// Could we get the data back? Run on your own computer:
//   node scripts/backup-drill.mjs          copy, test the copy, then delete it
//   node scripts/backup-drill.mjs --keep   copy, test it, and keep it as a backup
// Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local. It never writes to the live project.
// The copy holds customers' data: it goes to your home folder, never into this repository.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { drill } from './backup-drill-core.mjs'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
dotenv.config({ path: path.join(process.cwd(), '.env.local'), quiet: true })
const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '')
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY ?? ''
if (!base || !key) { console.error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.'); process.exit(1) }

const keep = process.argv.includes('--keep')
const folder = path.join(os.homedir(), 'wyber-backups', new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-'))
let code = 1
try {
  const r = await drill({ base, key, folder, sqlDirs: [path.join(repo, 'supabase', 'migrations'), path.join(repo, 'supabase', 'schema.sql')], log: line => console.log(line) })
  console.log(`\n${r.tables.length - r.failed.length} of ${r.tables.length} tables restored in full. ${r.users} sign-in accounts copied (passwords cannot be copied this way).`)
  if (r.notInRepo.length) console.log(`\nNo SQL file in the repository creates these, so they could not be rebuilt from code:\n  ${r.notInRepo.join('\n  ')}`)
  console.log('\nThis proves the data can be copied and loaded. It does not cover access rules, database functions or stored files.')
  code = r.failed.length ? 1 : 0
} finally {
  if (keep) console.log(`\nBackup kept in ${folder}`)
  else { fs.rmSync(folder, { recursive: true, force: true }); console.log('\nThe copy was deleted. Use --keep to keep it.') }
}
process.exit(code)
