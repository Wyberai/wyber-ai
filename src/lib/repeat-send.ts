// The same chat message sent twice within a moment was charged twice: on the live site one small edit showed up as two identical
// messages and two 8-credit charges. This closes that gap on the sending side. The cause of the second send is not confirmed, so
// this does not claim to find it; it makes sure an identical message cannot go out twice within a few seconds.

export const REPEAT_SEND_WINDOW_MS = 5000

export interface LastSend { text: string; at: number }

/** True when `text` is the same message the box sent less than `windowMs` ago. */
export function isRepeatSend(last: LastSend | null | undefined, text: string, now: number, windowMs: number = REPEAT_SEND_WINDOW_MS): boolean {
  if (!last || text.trim() === '') return false
  return last.text === text.trim() && now - last.at >= 0 && now - last.at < windowMs
}
