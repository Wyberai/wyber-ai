// The one place the concierge talks to an AI model. It uses CHEAP_MODEL (one of the two approved models) with thinking off, as models.ts requires,
// and sends no temperature, top_p or prefill (Haiku 5.5 refuses them). Tests never reach this: they hand the engine a scripted model.
import { createAnthropic } from '@/lib/ai-usage'
import { CHEAP_MODEL, CHEAP_THINKING } from '@/lib/models'
import type { Block, ModelCaller } from './engine'

export function anthropicModel(env: Record<string, string | undefined> = process.env): ModelCaller | null {
  const apiKey = env.ANTHROPIC_API_KEY
  if (!apiKey) return null
  const client = createAnthropic('site-concierge', { apiKey, timeout: 20_000, maxRetries: 1 })
  return async req => {
    const res = await client.messages.create({
      model: CHEAP_MODEL,
      thinking: CHEAP_THINKING,
      max_tokens: req.maxTokens,
      system: req.system,
      // The SDK's own types are stricter than the plain shapes the engine builds; both are the documented request format.
      messages: req.messages as never,
      tools: req.tools as never,
    })
    const content: Block[] = []
    for (const b of res.content) {
      if (b.type === 'text') content.push({ type: 'text', text: b.text })
      else if (b.type === 'tool_use') content.push({ type: 'tool_use', id: b.id, name: b.name, input: b.input })
    }
    return { content }
  }
}
