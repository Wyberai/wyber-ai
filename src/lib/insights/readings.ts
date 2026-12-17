// A few plain sentences about what the numbers suggest, only when there is enough data to say anything. Never a guess dressed up as a fact:
// each sentence is a direct reading of one number, with the number in it.

import { speedWord, type Summary } from './summary'

export function readings(s: Summary, kind: 'website' | 'app' | 'saas' | 'mobile'): string[] {
  const out: string[] = []
  const sessions = s.sessions.value
  if (sessions < 10) return out
  const phone = s.devices.find(d => d.label === 'mobile')?.count ?? 0
  const phoneShare = Math.round((phone / sessions) * 100)
  if (phoneShare >= 60) out.push(`${phoneShare}% of visits are on a phone. Look at your page on a small screen first.`)
  if (s.hasEvents) {
    const reachedQuarter = s.scroll.find(d => d.depth === 25)?.share ?? 0
    if (reachedQuarter > 0 && reachedQuarter < 60) out.push(`Only ${reachedQuarter}% of visitors scroll a quarter of the way down. The top of the page is losing people: say what you do and what to press, in the first screen.`)
    if (kind === 'website') {
      const tapShare = Math.round((s.contact.total / sessions) * 100)
      if (s.contact.total === 0) out.push('Nobody tapped call, WhatsApp, email or pay. Make a contact button easier to see.')
      else if (tapShare >= 5) out.push(`${tapShare}% of visits end in a call, WhatsApp, email or pay tap. That is a good sign: keep those buttons where they are.`)
    } else if (s.forms === 0 && sessions >= 20) out.push('Nobody has submitted a form yet. If sign-up is the goal, check that the button is easy to find.')
    const word = speedWord(s.vitals.lcpMs)
    if (word === 'Slow') out.push(`The page takes about ${(s.vitals.lcpMs! / 1000).toFixed(1)} seconds to show its main content. Smaller pictures usually fix this.`)
  }
  if (s.bounceRate != null && s.bounceRate >= 75) out.push(`${s.bounceRate}% of visitors leave without doing anything. Check that the first screen matches what brought them.`)
  return out.slice(0, 4)
}
