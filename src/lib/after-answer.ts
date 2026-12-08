// Work that need not hold up the answer: an email, an alert. Left loose, a serverless host may stop the moment the answer is
// sent, and the email never leaves. This asks it to stay until the work is done.
import { after } from 'next/server'

export function afterAnswer(work: Promise<unknown>): void {
  const quiet = work.catch(e => console.error('[after-answer]', String(e).slice(0, 200)))
  try { after(quiet) } catch { /* outside a request there is nothing to hold open */ }
}
