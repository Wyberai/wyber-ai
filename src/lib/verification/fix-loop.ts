// "Fix and check again": a few rounds of fix, then check, that the person starts with one press. Each round is an ordinary
// change and costs what any change costs, so it is kept small and stops at the first sign that it is not helping.
export const FIX_ROUNDS = 2

export function anotherRound(s: { left: number; changed: boolean; stillBroken: number; before: number }): boolean {
  // Stops when the rounds are used up, nothing was changed (stopped, failed or not sent), all is well, or it got worse.
  return s.left > 0 && s.changed && s.stillBroken > 0 && s.stillBroken <= s.before
}
