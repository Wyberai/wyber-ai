// A build can take minutes, so people look at another tab. When it ends out of sight, the tab's title gets a dot until they
// come back. A mark, not a word, so it needs no translation and claims nothing about how the build went.

export const MARK = '● '

export function markIfUnseen(doc: Pick<Document, 'hidden' | 'title' | 'addEventListener' | 'removeEventListener'>): void {
  if (!doc.hidden || doc.title.startsWith(MARK)) return
  doc.title = MARK + doc.title
  const back = () => {
    if (doc.hidden) return
    if (doc.title.startsWith(MARK)) doc.title = doc.title.slice(MARK.length)
    doc.removeEventListener('visibilitychange', back)
  }
  doc.addEventListener('visibilitychange', back)
}
