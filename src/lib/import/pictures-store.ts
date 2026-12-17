// Server side of picture import: reads the chosen pictures from the upload, puts them in the same storage the editor's
// own picture upload uses, and points the code at them. A picture that cannot be added never stops an import.

import { createHash } from 'crypto'
import { GENERATED_IMAGES_BUCKET } from '@/lib/generate-image-persist'
import { MAX_ALL_PICTURE_BYTES, MAX_PICTURES, MAX_PICTURE_BYTES, isPicturePath, pictureRefs, pictureType, rewritePictures, type Ref } from './pictures'

export interface PictureEntry { path: string; declaredSize: number; bytes: () => Promise<Uint8Array> }

export interface PicturePlan {
  refs: Ref[]
  /** Pictures that will be added, by their path in the project. */
  chosen: Map<string, PictureEntry>
  /** Used by the code but too large, too many, or not sent. */
  left: string[]
}

/** Decided from names and sizes only, so that the person can be told before anything is stored. */
export function planPictures(files: Record<string, { content?: string } | string>, entries: PictureEntry[]): PicturePlan {
  const byPath = new Map(entries.filter(e => isPicturePath(e.path)).map(e => [e.path, e]))
  const refs = pictureRefs(files, byPath.keys())
  const chosen = new Map<string, PictureEntry>()
  const left: string[] = []
  let total = 0
  for (const target of [...new Set(refs.map(r => r.target))].sort()) {
    const entry = byPath.get(target)!
    if (entry.declaredSize <= 0 || entry.declaredSize > MAX_PICTURE_BYTES || chosen.size >= MAX_PICTURES || total + entry.declaredSize > MAX_ALL_PICTURE_BYTES) { left.push(target); continue }
    total += entry.declaredSize
    chosen.set(target, entry)
  }
  return { refs, chosen, left }
}

interface Bucket {
  upload: (key: string, body: Buffer, options: { contentType: string; upsert: boolean }) => Promise<{ error: unknown }>
  getPublicUrl: (key: string) => { data: { publicUrl: string } }
}

export async function storePictures<T extends Record<string, { content?: string } | string>>(files: T, plan: PicturePlan, projectId: string, bucket: Bucket): Promise<{ files: T; added: number; failed: string[] }> {
  const addresses = new Map<string, string>()
  const failed: string[] = []
  for (const [path, entry] of plan.chosen) {
    try {
      const bytes = await entry.bytes()
      // Checked again on the real bytes: a declared size or a file name proves nothing.
      const type = bytes.length <= MAX_PICTURE_BYTES ? pictureType(path, bytes) : null
      if (!type) { failed.push(path); continue }
      const key = `${projectId}/imported-${createHash('sha256').update(bytes).digest('hex').slice(0, 24)}.${type.split('/')[1].replace('jpeg', 'jpg')}`
      const { error } = await bucket.upload(key, Buffer.from(bytes), { contentType: type, upsert: true })
      if (error) { failed.push(path); continue }
      addresses.set(path, bucket.getPublicUrl(key).data.publicUrl)
    } catch { failed.push(path) }
  }
  return { files: rewritePictures(files, plan.refs, addresses), added: addresses.size, failed }
}

export { GENERATED_IMAGES_BUCKET }
