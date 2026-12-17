// The completeness score: how much of a launch-ready product the first build delivered, as a number the code computes from the saved files.
// This is the measure behind "90% in the first prompt". It is worked out from the same checks the person sees (security and launch scorecards,
// the anti-slop scanner, the unfinished-work checks), so there is no second opinion hidden in it.
//
// Five groups, weights draft (founder to change): works 30, looks 20, words 10, launch 20, security 20.
// Within a group, each applicable item scores 1 when checked, 0.5 when WyberAi gave the person the exact step only they can take, and 0 when a
// problem was found. Items that do not apply to the project (no server, no accounts) are left out of both sides.

import { checkApp } from '../app-checks'
import { scanSlopSource } from '../unslop'
import { factsOf, launchItems, securityItems, type Item, type PackInput } from './index'

export const SCORE_TARGET = 90

export const WEIGHTS = { works: 30, looks: 20, words: 10, launch: 20, security: 20 } as const
export type GroupId = keyof typeof WEIGHTS

export interface GroupScore { id: GroupId; label: string; weight: number; earned: number; ratio: number; notes: string[] }
export interface Score { total: number; target: number; meets: boolean; groups: GroupScore[]; missing: string[] }

const LABEL: Record<GroupId, string> = {
  works: 'It does what was asked',
  looks: 'It looks like this business',
  words: 'The words are true',
  launch: 'Ready to launch',
  security: 'Security',
}

const text = (v: string | { content?: string } | undefined): string => (typeof v === 'string' ? v : (v?.content ?? ''))
const clamp = (n: number) => Math.max(0, Math.min(1, n))

function ratioOf(items: Item[]): { ratio: number; notes: string[] } {
  const live = items.filter(i => i.status !== 'na')
  if (!live.length) return { ratio: 1, notes: [] }
  const got = live.reduce((a, i) => a + (i.status === 'ok' ? 1 : i.status === 'yours' ? 0.5 : 0), 0)
  return { ratio: got / live.length, notes: items.filter(i => i.status === 'found').map(i => `${i.title}: ${i.note}`) }
}

export function scoreProject(i: PackInput): Score {
  const files = Object.fromEntries(Object.entries(i.files).filter(([p]) => !p.startsWith('docs/')).map(([p, v]) => [p, { content: text(v) }]))
  const f = factsOf(i.files)
  const found = checkApp(files)

  // It does what was asked: an entry file exists and nothing in it is unfinished (a button that does nothing, "coming soon").
  const entry = Object.keys(files).some(p => /(^|\/)App\.(tsx|jsx)$/.test(p))
  const unfinished = found.filter(x => x.kind === 'unfinished')
  const works = entry ? clamp(1 - unfinished.length * 0.15) : 0
  const worksNotes = [...(entry ? [] : ['No entry file was found.']), ...unfinished.slice(0, 5).map(x => `${x.problem} (${x.file}:${x.line})`)]

  // It looks like this business: the anti-slop scanner (higher is better), over the files that make the pages.
  const slop = scanSlopSource(files)
  const looks = clamp(slop.score / 100)
  const looksNotes = slop.issues.slice(0, 5).map(x => `${x.label} (${x.count})`)

  // The words are true: no filler, no placeholder people or contacts.
  const filler = found.filter(x => x.kind === 'filler')
  const words = clamp(1 - filler.length * 0.25)
  const wordsNotes = filler.slice(0, 5).map(x => `${x.problem} (${x.file}:${x.line})`)

  const launch = ratioOf(launchItems(i, f))
  const security = ratioOf(securityItems(i, f))

  const parts: Record<GroupId, { ratio: number; notes: string[] }> = {
    works: { ratio: works, notes: worksNotes },
    looks: { ratio: looks, notes: looksNotes },
    words: { ratio: words, notes: wordsNotes },
    launch, security,
  }
  const groups = (Object.keys(WEIGHTS) as GroupId[]).map(id => ({ id, label: LABEL[id], weight: WEIGHTS[id], earned: Math.round(WEIGHTS[id] * parts[id].ratio * 10) / 10, ratio: parts[id].ratio, notes: parts[id].notes }))
  const total = Math.round(groups.reduce((a, g) => a + g.earned, 0))
  const missing = [
    ...groups.flatMap(g => g.notes.map(n => `${g.label}: ${n}`)),
    ...launchItems(i, f).filter(x => x.status === 'yours').slice(0, 6).map(x => `Yours to do: ${x.title}`),
  ]
  return { total, target: SCORE_TARGET, meets: total >= SCORE_TARGET, groups, missing }
}

export function scoreDoc(s: Score, name: string): string {
  return [
    `# Build score for ${name || 'this project'}`, '',
    `**${s.total} out of 100.** ${s.meets ? `That meets the ${s.target} we aim for on a first build.` : `The aim on a first build is ${s.target}. The items below are what is holding it back.`}`, '',
    '| What it measures | Points | Out of |', '|---|---|---|',
    ...s.groups.map(g => `| ${g.label} | ${g.earned} | ${g.weight} |`), '',
    ...(s.missing.length ? ['## What is holding it back', '', ...s.missing.map(m => `- ${m}`), ''] : ['Nothing is holding it back.', '']),
    '## How the score is worked out', '',
    'Every check the person can read in SECURITY.md and LAUNCH_CHECKLIST.md counts: checked is 1, a step only you can take is half, a problem found is 0, and anything that does not apply to this project is left out. The other three groups come from the anti-slop scanner and the unfinished-work and filler checks.',
    'A high score means these checks pass. It does not mean the product works for every real customer, so still try the main jobs yourself.', '',
  ].join('\n')
}
