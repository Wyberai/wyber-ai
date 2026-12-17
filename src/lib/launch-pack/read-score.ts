// Reads BUILD_SCORE.md back into numbers, so the editor can show the score in the person's own view (plain words or file level) without
// recomputing it in the browser. The file is the source of truth; this only reads what scoreDoc() in score.ts wrote.

export interface ReadScore { total: number; meets: boolean; groups: Array<{ label: string; points: number; outOf: number }>; holdingBack: string[] }

export function readScoreDoc(md: string | undefined): ReadScore | null {
  if (!md) return null
  const total = /\*\*(\d{1,3}) out of 100\.\*\*/.exec(md)
  if (!total) return null
  const groups = [...md.matchAll(/^\|\s*([^|]+?)\s*\|\s*([\d.]+)\s*\|\s*(\d+)\s*\|\s*$/gm)]
    .filter(m => m[1] !== 'What it measures' && !/^-+$/.test(m[1]))
    .map(m => ({ label: m[1], points: Number(m[2]), outOf: Number(m[3]) }))
  const block = /## What is holding it back\n\n([\s\S]*?)\n\n## /.exec(md)?.[1] ?? ''
  const holdingBack = block.split('\n').map(l => l.replace(/^-\s*/, '').trim()).filter(Boolean)
  return { total: Number(total[1]), meets: /meets the \d+/.test(md), groups, holdingBack }
}

/** "Yours to do: Forms tested" becomes "Test every form once" style plain wording where we know it, otherwise the title as written. */
const PLAIN: Record<string, string> = {
  'Forms tested': 'Send a test message through every form and check that it arrives',
  'No broken links': 'Click every link once before you share the address',
  'Fast to load': 'Run a speed test on the live address',
  'Analytics': 'Decide whether you want visitor numbers, and say so in the privacy policy',
  'The privacy policy names third parties': 'Read the privacy draft and check the list of outside services is complete',
  'Email that you send is trusted': 'Set up SPF, DKIM and DMARC for your email domain',
  'People can delete their account': 'Add a way for people to delete their own account',
  'No made-up testimonials': 'Show only real reviews from real customers',
  'Store requirements': 'Add the privacy address, support email and SDK list the app stores ask for',
  'Terms page': 'Read the terms draft and put it on the page',
  'Canonical address': 'Set your final web address once you have it',
}
export function plainHolding(item: string): string {
  const title = item.replace(/^(Yours to do|Ready to launch|Security|It does what was asked|It looks like this business|The words are true):\s*/, '').split(':')[0].trim()
  return PLAIN[title] ?? item.replace(/^Yours to do:\s*/, '')
}
