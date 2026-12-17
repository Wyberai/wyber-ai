// Step 2 of docs/intent-layer-plan.md, websites only: the planned website build takes its kind from the Understand step
// instead of counting keywords. Web app, SaaS and mobile builds already ask the model which shape to use (app-spec/choose).
//   UNDERSTAND_BRIEF=on turns it on (default OFF).

import type { ModelCall, ModelReply } from '../build-spec/types'
import type { IntentId } from '../website-spec/types'
import { NEUTRAL_KIND } from './kinds'
import { understand } from './understand'

export function understandBriefEnabled(): boolean {
  return process.env.UNDERSTAND_BRIEF === 'on'
}

export interface WebsiteKind {
  kind: IntentId
  source: 'model' | 'fallback'
  usage: Pick<ModelReply, 'inputTokens' | 'outputTokens'>
}

/**
 * Never throws. When the model fails or its answer does not pass the checks, the kind is the neutral one: a keyword count
 * must never be what picks a specialised kind (it planned an event site for a grocer).
 */
export async function websiteKindFor(prompt: string, call: ModelCall, timeoutMs = 6000): Promise<WebsiteKind> {
  const r = await understand(prompt, 'website', call, timeoutMs)
  return { kind: r.brief.kind as IntentId, source: r.source, usage: { inputTokens: r.inputTokens, outputTokens: r.outputTokens } }
}

export const NEUTRAL_WEBSITE_KIND = NEUTRAL_KIND.website as IntentId
