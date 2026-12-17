// The nightly measure. Builds every brief in the fixed set with the real builders, scores each from its saved files with the same score the person
// sees, and says plainly where the build fell short of the 90 aim, by type and by group. The model is injected, so this runs with a fake in
// tests and with the real one from scripts/score-briefs.mjs. Nothing here spends credits by itself.

import { parseGenerationOutput } from '../file-parser'
import type { ModelCall } from '../build-spec/types'
import { scoreProject, SCORE_TARGET, type Score } from '../launch-pack/score'
import { BRIEFS, type Brief, type BriefKind } from './briefs'
import { generateWebsite } from '../website-spec'
import { generateApp } from '../app-spec'
import { generateSaas } from '../saas-spec'
import { generateMobileApp } from '../mobile-spec'

export interface BriefResult {
  id: string
  kind: BriefKind
  ok: boolean
  /** Why the plan build did not finish, when it did not (the person would have got the free-form build). */
  failure?: string
  ms: number
  score?: Score
  fileCount: number
  /** Problems with the result that a good score does not catch: unrelated subject, the business not mentioned. */
  relevance: string[]
  notes: string[]
}

export interface Report {
  startedAt: string
  results: BriefResult[]
  byKind: Record<BriefKind, { builds: number; finished: number; avg: number | null; atTarget: number }>
  target: number
  allFinished: boolean
  allAtTarget: boolean
}

const textOf = (files: Record<string, string>) => Object.entries(files).filter(([p]) => /\.(tsx|json|md|html)$/.test(p) && !p.startsWith('docs/')).map(([, c]) => c).join('\n')

export async function runBrief(b: Brief, write: ModelCall, now: () => number = Date.now): Promise<BriefResult> {
  const t0 = now()
  const seed = 'nightly-' + b.id
  let text = ''
  let notes: string[] = []
  let failure: string | undefined
  try {
    if (b.kind === 'website') {
      const r = await generateWebsite({ prompt: b.prompt, seed }, { writeCopy: write })
      if (r.ok) { text = r.text; notes = r.notes } else failure = r.reason
    } else if (b.kind === 'webapp') {
      const r = await generateApp({ prompt: b.prompt, seed }, { writeModel: write })
      if (r.ok) { text = r.text; notes = r.notes } else failure = r.reason
    } else if (b.kind === 'saas') {
      const r = await generateSaas({ prompt: b.prompt, seed }, { write })
      if (r.ok) { text = r.text; notes = r.notes } else failure = r.reason
    } else {
      const r = await generateMobileApp({ prompt: b.prompt, seed }, { writeModel: write })
      if (r.ok) { text = r.text; notes = r.notes } else failure = r.reason
    }
  } catch (e) { failure = 'threw: ' + (e instanceof Error ? e.message : String(e)) }
  if (failure || !text) return { id: b.id, kind: b.kind, ok: false, failure: (failure ?? 'no output').slice(0, 300), ms: now() - t0, fileCount: 0, relevance: [], notes }
  const files = Object.fromEntries(parseGenerationOutput(text).files.map(f => [f.path, f.content]))
  const score = scoreProject({ kind: b.kind, name: b.id, prompt: b.prompt, files })
  const all = textOf(files)
  const relevance: string[] = []
  if (b.mustMention && !b.mustMention.test(all)) relevance.push(`never mentions what the brief is about (${b.mustMention})`)
  if (b.mustNotBeAbout && b.mustNotBeAbout.test(all)) relevance.push(`is about something unrelated (${b.mustNotBeAbout})`)
  return { id: b.id, kind: b.kind, ok: true, ms: now() - t0, score, fileCount: Object.keys(files).length, relevance, notes }
}

export function summarise(results: BriefResult[], startedAt = new Date().toISOString()): Report {
  const kinds: BriefKind[] = ['website', 'webapp', 'saas', 'mobile']
  const byKind = Object.fromEntries(kinds.map(k => {
    const rs = results.filter(r => r.kind === k)
    const done = rs.filter(r => r.ok && r.score)
    const avg = done.length ? Math.round(done.reduce((a, r) => a + (r.score?.total ?? 0), 0) / done.length) : null
    return [k, { builds: rs.length, finished: done.length, avg, atTarget: done.filter(r => (r.score?.total ?? 0) >= SCORE_TARGET && r.relevance.length === 0).length }]
  })) as Report['byKind']
  return {
    startedAt, results, byKind, target: SCORE_TARGET,
    allFinished: results.every(r => r.ok),
    allAtTarget: results.length > 0 && results.every(r => r.ok && (r.score?.total ?? 0) >= SCORE_TARGET && r.relevance.length === 0),
  }
}

export async function runAll(write: ModelCall, opts: { only?: (b: Brief) => boolean; onResult?: (r: BriefResult) => void } = {}): Promise<Report> {
  const startedAt = new Date().toISOString()
  const results: BriefResult[] = []
  for (const b of BRIEFS.filter(opts.only ?? (() => true))) { const r = await runBrief(b, write); results.push(r); opts.onResult?.(r) }
  return summarise(results, startedAt)
}

export function reportMarkdown(rep: Report): string {
  const row = (r: BriefResult) => r.ok
    ? `| ${r.id} | ${r.score?.total} | ${r.score?.groups.map(g => g.earned).join(' / ')} | ${Math.round(r.ms / 1000)}s | ${r.fileCount} | ${r.relevance.join('; ') || 'ok'} |`
    : `| ${r.id} | did not finish | | ${Math.round(r.ms / 1000)}s | | ${r.failure} |`
  return [
    `# Nightly build score, ${rep.startedAt.slice(0, 10)}`, '',
    `Aim: ${rep.target} on every build, and the result is about what the brief asked. ${rep.allAtTarget ? 'Every brief met it.' : 'Some did not.'}`, '',
    '| Type | Builds | Finished | Average | At the aim |', '|---|---|---|---|---|',
    ...Object.entries(rep.byKind).map(([k, v]) => `| ${k} | ${v.builds} | ${v.finished} | ${v.avg ?? '-'} | ${v.atTarget} |`), '',
    '| Brief | Score | Works / Looks / Words / Launch / Security | Time | Files | Relevance |', '|---|---|---|---|---|---|',
    ...rep.results.map(row), '',
  ].join('\n')
}
