// A folder chosen on the person's computer, sorted in the browser before anything is sent. The server then applies the
// same rules as for a ZIP and writes the report, so this only decides what content leaves the computer.

import { MAX_FILE_CHARS, MAX_TOTAL_CHARS, NEVER, extOf, nameOf, isImportable, isSecretFile, skippedFolder, priority } from './rules'
import { MAX_PICTURES, MAX_PICTURE_BYTES, isPicturePath, pictureRefs } from './pictures'

/** The hosting service refuses requests over 4.5 MB. This leaves room for the rest of the form. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024
/** The share of one folder upload that pictures may take, leaving room for the code. */
export const MAX_PICTURE_UPLOAD_BYTES = 2.5 * 1024 * 1024
/** More than either importer keeps, so the server still sees which files went over its limit. */
export const MAX_SENT_WITH_CONTENT = 400
const MAX_LISTED = 3000

export interface ChosenFile {
  /** As the browser gives it: the folder's own name, then the path inside it. */
  path: string
  size: number
  text: () => Promise<string>
  /** Needed only for pictures. */
  bytes?: () => Promise<Uint8Array>
}

export interface PackedFolder {
  name: string
  /** Content is empty for anything the server judges by its path alone. */
  entries: { path: string; content: string }[]
  /** The pictures the code uses that fit in the upload. Their paths also appear in `entries` only if they were not sent. */
  pictures: { path: string; bytes: Uint8Array }[]
  /** Folders that were not sent at all, with how many files each held. */
  skipped: Record<string, number>
}

export async function packFolder(chosen: ChosenFile[]): Promise<PackedFolder> {
  const name = chosen[0]?.path.includes('/') ? chosen[0].path.split('/')[0] : 'My project'
  const skipped: Record<string, number> = {}
  const wanted: { path: string; file: ChosenFile }[] = []
  const listedOnly: string[] = []
  const chosenPictures: { path: string; file: ChosenFile }[] = []

  for (const file of chosen) {
    const path = file.path.replace(/\\/g, '/').split('/').slice(file.path.includes('/') ? 1 : 0).join('/')
    if (!path || nameOf(path) === '.DS_Store') continue
    const folder = skippedFolder(path)
    if (folder) {
      const label = folder === 'never' ? `${path.split('/').find(part => NEVER.has(part))}/` : `${path.split('/')[0]}/`
      skipped[label] = (skipped[label] ?? 0) + 1
    } else if (isSecretFile(path) || !isImportable(path, extOf(path))) {
      listedOnly.push(path)
      if (isPicturePath(path)) chosenPictures.push({ path, file })
    } else wanted.push({ path, file })
  }

  // The same order the server keeps files in, so the ones it keeps are the ones sent in full.
  wanted.sort((a, b) => priority(a.path) - priority(b.path) || a.path.localeCompare(b.path))

  const entries: PackedFolder['entries'] = []
  let sent = 0
  let total = 0
  for (const { path, file } of wanted) {
    if (sent >= MAX_SENT_WITH_CONTENT || total > MAX_TOTAL_CHARS) { listedOnly.push(path); continue }
    // A file far over the limit is not read; a stand-in just over it makes the server report it as too large.
    const content = file.size > MAX_FILE_CHARS * 4 ? 'x'.repeat(MAX_FILE_CHARS + 1) : await file.text()
    entries.push({ path, content })
    sent++
    total += Math.min(content.length, MAX_FILE_CHARS)
  }
  // Only pictures the sent code actually uses leave the computer, smallest first so that as many as possible fit.
  const asFiles = Object.fromEntries(entries.map(e => [e.path, e.content as string]))
  const byPath = new Map(chosenPictures.map(p => [p.path, p.file]))
  const used = [...new Set(pictureRefs(asFiles, byPath.keys()).map(r => r.target))].map(path => ({ path, file: byPath.get(path)! })).sort((a, b) => a.file.size - b.file.size)
  const pictures: PackedFolder['pictures'] = []
  const sentPictures = new Set<string>()
  let pictureBytes = 0
  for (const { path, file } of used) {
    // Pictures do not compress, so they are counted in full against what one upload can carry.
    if (!file.bytes || file.size > MAX_PICTURE_BYTES || sentPictures.size >= MAX_PICTURES || pictureBytes + file.size > MAX_PICTURE_UPLOAD_BYTES) continue
    pictures.push({ path, bytes: await file.bytes() })
    sentPictures.add(path)
    pictureBytes += file.size
  }
  for (const path of listedOnly.filter(p => !sentPictures.has(p)).slice(0, MAX_LISTED)) entries.push({ path, content: '' })
  return { name, entries, skipped, pictures }
}

/** The browser's list of folders it did not send. It comes from outside, so only plain labels and counts are kept. */
export function readSkipped(raw: unknown): Record<string, number> {
  if (typeof raw !== 'string') return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed)
      .filter(([label, count]) => /^[\w.@ -]{1,60}\/$/.test(label) && Number.isInteger(count) && (count as number) > 0)
      .slice(0, 20)) as Record<string, number>
  } catch { return {} }
}
