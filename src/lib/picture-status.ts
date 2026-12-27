// What the preview tells the person about the pictures in their app. Pictures are made by the image service before each preview build;
// if that fails the page shows placeholder pictures, and until now nothing said so. These words are shared by the preview and its tests.

export type PictureReason = 'not-configured' | 'busy' | 'failed'

/** How many of the requested pictures came back without a real address. */
export function missingPictures(tokens: string[], urls: Record<string, unknown> | null | undefined): number {
  const got = urls && typeof urls === 'object' ? urls : {}
  return tokens.filter(t => typeof got[t] !== 'string' || !got[t]).length
}

/** The one-line note under the preview bar, or null when every picture is real. */
export function pictureNote(total: number, missing: number, reason?: PictureReason | null): string | null {
  if (total <= 0 || missing <= 0) return null
  if (reason === 'not-configured') return 'Picture making is not switched on here, so placeholder pictures are showing.'
  if (reason === 'busy') return 'Too many picture requests just now, so placeholder pictures are showing. Rebuild the preview in a few minutes to try again.'
  if (missing >= total) return 'Your pictures could not be made just now, so placeholder pictures are showing. Rebuild the preview to try again.'
  return `${missing} of ${total} pictures could not be made just now, so placeholders are showing for those. Rebuild the preview to try again.`
}

/** What the status bar says while the preview waits for pictures. */
export const MAKING_PICTURES_LABEL = 'Making your pictures'

/** While the app is on screen and pictures are still coming. */
export function makingNote(total: number, making: number): string {
  return `${MAKING_PICTURES_LABEL} (${total - making} of ${total} ready). They appear here as they arrive.`
}
