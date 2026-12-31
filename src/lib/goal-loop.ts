// "Work until it is done": make the change, have the second reader compare the app with the goal, and ask again for what is
// still missing. Each change is an ordinary one and is charged as usual, so the number of them is small and fixed.

export const MAX_ROUNDS = 3

export interface GoalState {
  running: boolean
  round: number
  missing: string[]
  /** Why it ended, in words for the person. Empty while running or before the first run. */
  ended: string
}

export const IDLE: GoalState = { running: false, round: 0, missing: [], ended: '' }

export interface GoalHands {
  /** Sends one chat message and resolves when that change has finished. False if nothing on screen changed. */
  change(message: string): Promise<boolean>
  /** What is asked for in the goal and not yet in the app. Throws if the check could not run. */
  check(goal: string): Promise<string[]>
  stopped(): boolean
}

export const followUp = (goal: string, missing: string[]) =>
  `This is still missing from what I asked for:\n${missing.map(m => `- ${m}`).join('\n')}\n\nThe full request was: ${goal}`

const sameList = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n')

export async function runGoal(goal: string, hands: GoalHands, report: (s: GoalState) => void): Promise<GoalState> {
  let state: GoalState = { ...IDLE, running: true }
  const end = (ended: string) => { state = { ...state, running: false, ended }; report(state); return state }
  let message = goal
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    if (hands.stopped()) return end('Stopped.')
    state = { ...state, round }
    report(state)
    if (!(await hands.change(message))) return end('Stopped: the last request changed nothing.')
    if (hands.stopped()) return end('Stopped.')
    let missing: string[]
    try {
      missing = await hands.check(goal)
    } catch (e) {
      return end(e instanceof Error && e.message ? e.message : 'The check did not finish.')
    }
    const before = state.missing
    state = { ...state, missing }
    if (!missing.length) return end('Done: the check found nothing missing.')
    if (round > 1 && sameList(before, missing)) return end('Stopped: the same things were still missing after another try.')
    message = followUp(goal, missing)
  }
  return end(`Stopped after ${MAX_ROUNDS} changes.`)
}
