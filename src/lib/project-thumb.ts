// The saved picture of a project's home page, shown on its dashboard card.
// The file name carries the time of the last edit it was taken after, so no extra column is needed to know if it is out of date.

const OURS = '/project-thumbs/'
const SLACK_MS = 180_000

export const thumbPath = (projectId: string, editedAtMs: number) => `project-thumbs/${projectId}-${editedAtMs}.jpg`

/** True when the picture was made by this feature (not the published-site screenshot). */
export const isOurThumb = (url: string | null | undefined): boolean => !!url && url.includes(OURS)

/** A picture that is not ours (a published-site screenshot) is always used. Ours is used while no edit came after it. */
export function thumbIsFresh(url: string | null | undefined, updatedAt: string | null | undefined): boolean {
  if (!url) return false
  if (!isOurThumb(url)) return true
  const taken = Number(/-(\d{10,})\.jpg(?:\?|$)/.exec(url)?.[1])
  const edited = Date.parse(updatedAt ?? '')
  if (!Number.isFinite(taken) || !Number.isFinite(edited)) return false
  return taken + SLACK_MS >= edited
}
