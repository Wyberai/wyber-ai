// One step of publish history: the version that was live before the latest publish is kept, so a bad publish can be
// undone at once. Going back swaps the two, so it can itself be undone.

interface Bucket {
  download(path: string): Promise<{ data: { text(): Promise<string> } | null; error?: unknown }>
  upload(path: string, body: string, opts: { contentType: string; upsert: boolean }): Promise<{ error: unknown }>
  remove(paths: string[]): Promise<unknown>
}

export const livePath = (projectId: string) => `${projectId}/index.html`
export const previousPath = (projectId: string) => `${projectId}/previous.html`
const HTML = { contentType: 'text/html', upsert: true }

async function read(bucket: Bucket, path: string): Promise<string | null> {
  const { data } = await bucket.download(path)
  return data ? data.text() : null
}

/** Call before a publish overwrites the live page. Never throws: failing to keep a copy must not stop a publish. */
export async function keepPreviousVersion(bucket: Bucket, projectId: string, next: string): Promise<void> {
  try {
    const live = await read(bucket, livePath(projectId))
    // Publishing the same thing again must not replace a different earlier version with a copy of the current one.
    if (live !== null && live !== next) await bucket.upload(previousPath(projectId), live, HTML)
  } catch (err) {
    console.error('[publish-history] could not keep the previous version', projectId, err)
  }
}

export async function hasPreviousVersion(bucket: Bucket, projectId: string): Promise<boolean> {
  return (await read(bucket, previousPath(projectId))) !== null
}

/** Makes the previous version live again. Returns false when there is none. */
export async function restorePreviousVersion(bucket: Bucket, projectId: string): Promise<boolean> {
  const previous = await read(bucket, previousPath(projectId))
  const live = await read(bucket, livePath(projectId))
  if (previous === null || live === null) return false
  const { error } = await bucket.upload(livePath(projectId), previous, HTML)
  if (error) throw new Error('Could not restore the previous version')
  const kept = await bucket.upload(previousPath(projectId), live, HTML)
  if (kept.error) console.error('[publish-history] restored, but could not keep the replaced version', projectId, kept.error)
  // The copy made for search engines describes the version just replaced.
  await bucket.remove([`${projectId}/snapshot.html`])
  return true
}
