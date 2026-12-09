// Where the floating helper sits on a phone: above the message box whenever one is on screen, so that it never covers
// the box's buttons. Otherwise just above the bottom tabs.

export const PHONE_REST = 72
const GAP = 10

export function phoneLauncherBottom(viewportHeight: number, box: { top: number; width: number; height: number } | null): number {
  if (!box || box.width <= 0 || box.height <= 0 || box.top <= 0) return PHONE_REST
  // Never pushed off the top of a short screen.
  return Math.min(Math.max(PHONE_REST, Math.round(viewportHeight - box.top + GAP)), Math.max(PHONE_REST, viewportHeight - 120))
}
