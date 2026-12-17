// The business package: the code download plus the data that goes with it, in one ZIP. The ZIP stays a normal project (it runs, it
// imports) with three additions: a manifest, the rows of each table, and a note on how to come back. Works in the browser and on the server.

import type JSZip from 'jszip'

export const MANIFEST_PATH = 'WYBER_BUSINESS.json'
export const DATA_DIR = 'wyber-data/'
export const COMING_BACK_PATH = 'docs/COMING-BACK.md'

export interface PackageTable { name: string; rows: number }
export interface Manifest {
  format: 'wyberai-business'
  version: 1
  app: string
  exportedAt: string
  tables: PackageTable[]
  /** Names of the settings the app needs (never their values). */
  needs: string[]
  /** What the copy does not carry, said plainly. */
  notIncluded: string[]
}

export const NOT_INCLUDED = [
  'Logins. People who signed up have to sign up again, or you restore the full database from your Supabase backup.',
  'Uploaded files and pictures kept in storage.',
  'Your keys and passwords. Add them again from .env.example.',
]

const fileOf = (table: string) => `${DATA_DIR}${table.replace(/[^A-Za-z0-9_.-]/g, '_')}.json`

/** Setting names from a .env.example file. Values are never read. */
export function needsFromEnvExample(text: string | undefined): string[] {
  if (!text) return []
  return [...new Set([...text.matchAll(/^\s*([A-Z][A-Z0-9_]{2,})\s*=/gm)].map(m => m[1]))]
}

export function buildManifest(app: string, tables: PackageTable[], needs: string[], now = new Date()): Manifest {
  return { format: 'wyberai-business', version: 1, app, exportedAt: now.toISOString(), tables, needs, notIncluded: NOT_INCLUDED }
}

export function comingBackNote(m: Manifest): string {
  return [
    `# Coming back to ${m.app}`,
    '',
    `This copy was taken on ${m.exportedAt.slice(0, 10)}. It holds your app and the records in ${m.tables.length} table${m.tables.length === 1 ? '' : 's'}.`,
    '',
    '## To come back to WyberAi',
    '1. Create a new project and choose Import, then pick this ZIP. The app comes back as it was.',
    '2. Open Supabase in the editor and connect your database (the same one, or a new one).',
    '3. If the tables are empty, choose "Bring my data back" and pick this same ZIP. Records are added to empty tables only. Nothing already there is changed or deleted.',
    '',
    '## To run it somewhere else',
    'Follow WYBER_EXPORT.md for the app and supabase/schema.sql for the tables. The rows are in wyber-data/, one file per table, as plain JSON.',
    '',
    '## Not in this copy',
    ...m.notIncluded.map(n => `- ${n}`),
    '',
  ].join('\n')
}

/** Adds the manifest, the note and every table's rows to a ZIP of the project. */
export function addBusiness(zip: JSZip, manifest: Manifest, data: Record<string, unknown[]>): void {
  zip.file(MANIFEST_PATH, JSON.stringify(manifest, null, 2))
  zip.file(COMING_BACK_PATH, comingBackNote(manifest))
  for (const [table, rows] of Object.entries(data)) zip.file(fileOf(table), JSON.stringify(rows))
}

export function isBusinessZip(zip: JSZip): boolean {
  return !!zip.file(MANIFEST_PATH)
}

export async function readManifest(zip: JSZip): Promise<Manifest | null> {
  const f = zip.file(MANIFEST_PATH)
  if (!f) return null
  try {
    const m = JSON.parse(await f.async('string')) as Manifest
    return m && m.format === 'wyberai-business' && Array.isArray(m.tables) ? m : null
  } catch { return null }
}

export async function readTable(zip: JSZip, table: string): Promise<Record<string, unknown>[] | null> {
  const f = zip.file(fileOf(table))
  if (!f) return null
  try {
    const rows = JSON.parse(await f.async('string'))
    return Array.isArray(rows) ? rows : null
  } catch { return null }
}

/** The same package without the rows, for importing the app. The rows can be large, and the app does not need them to open. */
export async function withoutData(zip: JSZip, JSZipClass: typeof JSZip): Promise<JSZip> {
  const out = new JSZipClass()
  for (const [path, entry] of Object.entries(zip.files)) {
    if (entry.dir || path.startsWith(DATA_DIR)) continue
    out.file(path, await entry.async('uint8array'), { createFolders: false })
  }
  return out
}
