import type Anthropic from '@anthropic-ai/sdk'
import type { ModelCall } from '../build-spec/types'
import { CHEAP_MODEL, CHEAP_THINKING } from '../models'

/** The Understand step runs on the cheap model (two-model policy). */
export function cheapModelCall(client: Anthropic): ModelCall {
  return async (system, user) => {
    const m = await client.messages.create({ model: CHEAP_MODEL, thinking: CHEAP_THINKING, max_tokens: 1200, system, messages: [{ role: 'user', content: user }] })
    return { text: m.content.map(b => (b.type === 'text' ? b.text : '')).join(''), inputTokens: m.usage.input_tokens ?? 0, outputTokens: m.usage.output_tokens ?? 0 }
  }
}
