// The owner's own tools for pictures and videos: a saved key at a video service (their API account), or a tool on their
// own MCP server. They pay their provider, so nothing is charged here. Server only.

import type { SupabaseClient } from '@supabase/supabase-js'
import { decrypt } from '@/lib/secrets-crypto'
import { providerOfUrl } from '@/lib/video-tools/providers'
import { isFinancialUrl } from '@/lib/financials/providers'
import { withClient, type McpTarget, type RawTool } from '@/lib/mcp-client/client'
import { guardedFetch } from '@/lib/mcp-client/guarded-fetch'

const WAIT_MS = 100_000
const slow = (input: string | URL, init?: RequestInit) => guardedFetch(input, init, WAIT_MS)

export interface Connection { id: string; name: string; url: string; token: string; api: ReturnType<typeof providerOfUrl> }

export async function connectionsOf(db: SupabaseClient, userId: string): Promise<Connection[]> {
  const { data } = await db.from('user_mcp_connections').select('id, name, url, token_encrypted').eq('user_id', userId)
  return (data ?? []).filter(c => !isFinancialUrl(c.url as string)).map(c => {
    let token = ''
    try { token = c.token_encrypted ? decrypt(c.token_encrypted as string) : '' } catch { /* unreadable: treated as no key */ }
    return { id: c.id as string, name: c.name as string, url: c.url as string, token, api: providerOfUrl(c.url as string) }
  })
}

/** The input that takes the words, for a tool that could make a picture or video; null for any other tool. */
export function promptInput(t: RawTool): string | null {
  // A tool that says it destroys something is never offered.
  if (t.annotations?.destructiveHint === true) return null
  if (!/image|picture|photo|video|generat|render|creat/i.test(`${t.name} ${t.description ?? ''}`)) return null
  const schema = t.inputSchema as { properties?: Record<string, { type?: string }>; required?: string[] }
  const names = Object.keys(schema.properties ?? {})
  const name = ['prompt', 'text', 'description', 'query'].find(n => names.includes(n))
  // Only tools that need nothing but the words: we cannot guess their other settings.
  return name && (schema.required ?? []).every(r => r === name) ? name : null
}

export async function mediaTools(target: McpTarget, fetchImpl = slow): Promise<{ name: string; description: string }[]> {
  return withClient(target, fetchImpl, async client => (await client.listTools()).tools.filter(t => promptInput(t)).slice(0, 20).map(t => ({ name: t.name, description: String(t.description ?? '').slice(0, 200) })))
}

/** The first https address in what the tool answered, preferring one that looks like a picture or video. */
export function mediaUrlIn(result: unknown): string | null {
  const found = JSON.stringify(result ?? '').match(/https:\/\/[^\s"'<>\\)]{1,480}/g) ?? []
  return found.find(u => /\.(png|jpe?g|webp|gif|mp4|webm|mov)(\?|$)/i.test(u)) ?? found[0] ?? null
}

/** Runs the tool the owner picked, once, with the words they approved. */
export async function runMediaTool(target: McpTarget, name: string, prompt: string, fetchImpl = slow): Promise<string | null> {
  return withClient(target, fetchImpl, async client => {
    const tool = (await client.listTools()).tools.find(t => t.name === name)
    const input = tool && promptInput(tool)
    if (!input) throw new Error('That tool cannot be used for this.')
    const result = await client.callTool({ name, arguments: { [input]: prompt } }, undefined, { timeout: WAIT_MS })
    if (result.isError) throw new Error('Your tool said it could not do that.')
    return mediaUrlIn(result.content) ?? mediaUrlIn(result.structuredContent)
  })
}
