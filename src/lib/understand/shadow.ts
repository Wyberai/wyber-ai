// SHADOW MODE: on a new build, run the Understand step next to the current planning and only record what it would have decided.
// It runs after the response, so it adds no waiting time, charges the user nothing and can never change or fail a build.
//   UNDERSTAND_SHADOW=on turns it on (default OFF).

import { classifyAppIntent } from '../app-spec/intents'
import { stripFactsSuffix } from '../build-spec/facts'
import type { ModelCall } from '../build-spec/types'
import { classifyIntent } from '../website-spec/intents'
import { toProjectType } from './kinds'
import type { ProjectType, UnderstandResult } from './types'
import { understand } from './understand'

export function understandShadowEnabled(): boolean {
  return process.env.UNDERSTAND_SHADOW === 'on'
}

export interface ShadowInput {
  prompt: string
  routeProjectType: string | null | undefined
  projectId: string | null
  buildId: string | null
  /** The kind the live planned build actually used; null when the free-form build ran. */
  liveKind: string | null
}

/** One row per build. No prompt text (project_id points at it) and no owner facts; the summary and evidence are short excerpts. */
export interface ShadowRow {
  project_id: string | null
  build_id: string | null
  project_type: ProjectType
  live_kind: string | null
  keyword_kind: string
  understood_kind: string
  source: 'model' | 'fallback'
  agrees: boolean
  confidence: number
  industry: string
  summary: string
  evidence: string
  question: string | null
  fallback_reason: string | null
  input_tokens: number
  output_tokens: number
  elapsed_ms: number
}

const mask = (s: string) => s.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]').replace(/\+?\d[\d\s-]{7,}\d/g, '[number]').slice(0, 300)

export function shadowRow(i: ShadowInput, r: UnderstandResult, elapsedMs: number): ShadowRow {
  const type = toProjectType(i.routeProjectType)
  const prompt = stripFactsSuffix(i.prompt)
  const keyword = type === 'website' ? classifyIntent(prompt).intent : classifyAppIntent(prompt).intent
  return {
    project_id: i.projectId, build_id: i.buildId, project_type: type, live_kind: i.liveKind, keyword_kind: keyword,
    understood_kind: r.brief.kind, source: r.source, agrees: r.brief.kind === (i.liveKind ?? keyword), confidence: r.brief.confidence,
    industry: mask(r.brief.industry), summary: mask(r.brief.summary), evidence: mask(r.brief.evidence),
    question: r.brief.question ? mask(r.brief.question.text) : null,
    fallback_reason: r.source === 'fallback' ? mask(r.reason) : null,
    input_tokens: r.inputTokens, output_tokens: r.outputTokens, elapsed_ms: elapsedMs,
  }
}

export async function runUnderstandShadow(i: ShadowInput, call: ModelCall, save: (row: ShadowRow) => Promise<{ error?: unknown } | void>): Promise<void> {
  try {
    const t0 = Date.now()
    const r = await understand(i.prompt, toProjectType(i.routeProjectType), call)
    const row = shadowRow(i, r, Date.now() - t0)
    console.log(`[understand-shadow] buildId=${i.buildId ?? ''} type=${row.project_type} live=${row.live_kind ?? 'free-form'} keyword=${row.keyword_kind} understood=${row.understood_kind} source=${row.source} agrees=${row.agrees} confidence=${row.confidence} ms=${row.elapsed_ms}`)
    const saved = await save(row)
    if (saved && saved.error) console.warn('[understand-shadow] not saved:', JSON.stringify(saved.error).slice(0, 200))
  } catch (e) {
    console.warn('[understand-shadow] failed:', String(e).slice(0, 200))
  }
}
