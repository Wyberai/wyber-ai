// The saved picture of a project's home page, shown on its dashboard card.
// The file name carries the time it was saved. Saving it also touches the project's updated time (a few seconds later), so a
// picture is current while the project was last touched no later than a little after that; any real edit comes after.

const OURS = '/project-thumbs/'
const SLACK_MS = 120_000

export const thumbPath = (projectId: string, savedAtMs: number) => `project-thumbs/${projectId}-${savedAtMs}.jpg`

/** True when the picture was made by this feature (not the published-site screenshot). */
export const isOurThumb = (url: string | null | undefined): boolean => !!url && url.includes(OURS)

/** A picture that is not ours (a published-site screenshot) is always used. Ours is used while no edit came after it was saved. */
export function thumbIsFresh(url: string | null | undefined, updatedAt: string | null | undefined): boolean {
  if (!url) return false
  if (!isOurThumb(url)) return true
  const taken = Number(/-(\d{10,})\.jpg(?:\?|$)/.exec(url)?.[1])
  const edited = Date.parse(updatedAt ?? '')
  if (!Number.isFinite(taken) || !Number.isFinite(edited)) return false
  return taken + SLACK_MS >= edited
}
