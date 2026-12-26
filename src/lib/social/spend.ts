// Taking and giving back credits, and the one way both routes call the cheap model. Server only.

import type { SupabaseClient } from '@supabase/supabase-js'
import type Anthropic from '@anthropic-ai/sdk'
import { costUsd, createAnthropic } from '@/lib/ai-usage'
import { CHEAP_MODEL, CHEAP_THINKING } from '@/lib/models'
import { creditsFor, SEARCH_USD, type Estimate } from './pricing'

export async function balanceOf(db: SupabaseClient, userId: string): Promise<number> {
  const { data } = await db.from('profiles').select('credits').eq('id', userId).single()
  return (data as { credits?: number } | null)?.credits ?? 0
}

export async function take(db: SupabaseClient, userId: string, amount: number, reason: string): Promise<boolean> {
  if (amount <= 0) return true
  const { data } = await db.rpc('deduct_credits', { p_user_id: userId, p_amount: amount })
  const left = (data as { new_credits?: number } | null)?.new_credits
  if (left === undefined) return false
  await db.from('credit_usage').insert({ user_id: userId, amount, reason, credits_before: left + amount, credits_after: left })
  return true
}

export async function giveBack(db: SupabaseClient, userId: string, amount: number): Promise<void> {
  if (amount <= 0) return
  const { error } = await db.rpc('adjust_credits', { p_user_id: userId, p_delta: amount })
  if (error) console.error('[social] refund failed', userId, amount, error.message)
}

export interface Answer { input: unknown; costUsd: number; searched: string[] }

/** One question to the cheap model, answered through a tool. With `searches` it may look things up on the web first. */
export async function askModel(label: string, a: { system: string; content: string; tool: Anthropic.Tool; searches?: number }): Promise<Answer> {
  const client = createAnthropic(label)
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: a.content }]
  const searched: string[] = []
  let cost = 0, input: unknown
  // A search can pause the turn; it is carried on a few times at most.
  for (let turn = 0; turn < (a.searches ? 3 : 1); turn++) {
    const m = await client.messages.create({
      model: CHEAP_MODEL, thinking: CHEAP_THINKING, max_tokens: a.searches ? 5000 : 4000, system: a.system, messages,
      ...(a.searches
        ? { tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: a.searches } as Anthropic.WebSearchTool20250305, a.tool] }
        : { tools: [a.tool], tool_choice: { type: 'tool' as const, name: a.tool.name } }),
    }, { timeout: 90_000 })
    const u = m.usage
    const searches = u?.server_tool_use?.web_search_requests ?? 0
    cost += (costUsd(CHEAP_MODEL, { input: u?.input_tokens ?? 0, output: u?.output_tokens ?? 0, cacheWrite: u?.cache_creation_input_tokens ?? 0, cacheRead: u?.cache_read_input_tokens ?? 0 }) ?? 0) + searches * SEARCH_USD
    for (const b of m.content) {
      if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) searched.push(...b.content.map(r => r.url))
      if (b.type === 'tool_use' && b.name === a.tool.name) input = b.input
    }
    if (m.stop_reason !== 'pause_turn') break
    messages.push({ role: 'assistant', content: m.content })
  }
  return { input, costUsd: cost, searched }
}

/**
 * Text work charged by what it used. The person needs the top of the shown range to start, is charged only when there is
 * an answer to hand over, and never more than that top. Returns 'poor' when they cannot afford it.
 */
export async function charged<T>(db: SupabaseClient, userId: string, estimate: Estimate, reason: string, work: () => Promise<{ value: T | null; costUsd: number }>): Promise<'poor' | { value: T | null; credits: number }> {
  if ((await balanceOf(db, userId)) < estimate.to) return 'poor'
  const { value, costUsd: cost } = await work()
  if (value === null) return { value, credits: 0 }
  const credits = Math.min(estimate.to, Math.max(1, creditsFor(cost)))
  return { value, credits: (await take(db, userId, credits, reason)) ? credits : 0 }
}
