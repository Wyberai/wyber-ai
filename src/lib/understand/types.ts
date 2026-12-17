// UNDERSTAND (docs/intent-layer-plan.md, step 1). One model call, the same for all four project types, that turns a raw prompt into a
// Build Brief before anything is planned. In shadow mode it only records what it would have decided.

import type { AppIntentId } from '../app-spec/types'
import type { IntentId } from '../website-spec/types'

export type ProjectType = 'website' | 'webapp' | 'saas' | 'mobile'

/** 'other' = an app that is none of the five shapes (a game, a calculator, a marketplace). Saying so beats forcing it into a register. */
export type AppKind = AppIntentId | 'other'
export type Kind = IntentId | AppKind

export interface BuildBrief {
  /** One plain sentence: what the person wants. */
  summary: string
  /** What the business or product is, in a few words. Empty when the prompt does not say. */
  business: string
  industry: string
  kind: Kind
  /** An exact quote from the prompt that shows the kind. Checked in code. */
  evidence: string
  audience: string
  mainAction: string
  /** How to build it ("demo data", "latest Tailwind"). Never evidence of what the business is. */
  buildInstructions: string[]
  mustHave: string[]
  cannotBuild: string[]
  /** 0..1 */
  confidence: number
  /** Asked only when two readings would give different products. */
  question: { text: string; options: string[] } | null
  /** Set when the prompt clearly wants a different project type from the one picked. */
  suggestedProjectType: ProjectType | null
}

export type UnderstandResult =
  | { source: 'model'; brief: BuildBrief; inputTokens: number; outputTokens: number }
  | { source: 'fallback'; brief: BuildBrief; reason: string; inputTokens: number; outputTokens: number }
