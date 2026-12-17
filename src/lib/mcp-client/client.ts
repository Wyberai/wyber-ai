// Reading from a user's MCP server. Only tools the server marks as read-only are listed or run, and only when the user
// asks for that one run. "Read-only" is the server's own description of its tool: it cannot be verified from here, so
// the editor says to connect only servers the user trusts. Server only.

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { guardedFetch } from './guarded-fetch'

export const MAX_RESULT_CHARS = 4000

export interface ReadOnlyTool {
  name: string
  description: string
  /** Names of the inputs it takes, and which of them are required. */
  inputs: { name: string; required: boolean; description: string }[]
}

export interface McpTarget {
  url: string
  token?: string
}

/** Why talking to the user's server failed, without any of what the server sent back. */
export function plainReason(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err)
  const code = (err as { code?: unknown } | null)?.code
  if (code === 401 || code === 403 || /\b(401|403|unauthorized|forbidden)\b/i.test(message)) return 'The server refused the connection. Check the access token.'
  if (/<!doctype|<html|<head|<body/i.test(message) || /error (posting|getting) to endpoint|unexpected content type/i.test(message)) return 'That address did not answer as an MCP server.'
  if (/abort|timed? ?out/i.test(message)) return 'The server took too long to answer.'
  return message.replace(/<[^>]*>/g, ' ').slice(0, 200)
}

export async function withClient<T>(target: McpTarget, fetchImpl: (input: string | URL, init?: RequestInit) => Promise<Response>, work: (client: Client) => Promise<T>): Promise<T> {
  const transport = new StreamableHTTPClientTransport(new URL(target.url), {
    fetch: fetchImpl,
    requestInit: target.token ? { headers: { Authorization: `Bearer ${target.token}` } } : undefined,
  })
  const client = new Client({ name: 'wyberai', version: '1.0.0' })
  try {
    await client.connect(transport)
    return await work(client)
  } catch (err) {
    throw new Error(plainReason(err))
  } finally {
    await client.close().catch(() => {})
  }
}

export type RawTool = Awaited<ReturnType<Client['listTools']>>['tools'][number]

const isReadOnly = (t: RawTool): boolean => t.annotations?.readOnlyHint === true && t.annotations?.destructiveHint !== true

function describe(t: RawTool): ReadOnlyTool {
  const schema = t.inputSchema as { properties?: Record<string, { description?: string }>; required?: string[] }
  return {
    name: t.name,
    description: String(t.description ?? '').slice(0, 300),
    inputs: Object.entries(schema.properties ?? {}).map(([name, p]) => ({ name, required: !!schema.required?.includes(name), description: String(p?.description ?? '').slice(0, 200) })),
  }
}

export async function listReadOnlyTools(target: McpTarget, fetchImpl = guardedFetch): Promise<{ tools: ReadOnlyTool[]; hidden: number }> {
  return withClient(target, fetchImpl, async client => {
    const all = (await client.listTools()).tools
    const tools = all.filter(isReadOnly).slice(0, 50)
    return { tools: tools.map(describe), hidden: all.length - tools.length }
  })
}

export async function runReadOnlyTool(target: McpTarget, name: string, args: Record<string, string>, fetchImpl = guardedFetch): Promise<{ text: string; cut: boolean }> {
  return withClient(target, fetchImpl, async client => {
    // Checked again now, against what the server says today, not against what the browser was shown earlier.
    const tool = (await client.listTools()).tools.find(t => t.name === name)
    if (!tool || !isReadOnly(tool)) throw new Error('That tool is not marked read-only, so it was not run.')
    const types = (tool.inputSchema as { properties?: Record<string, { type?: string }> }).properties ?? {}
    const typed = Object.fromEntries(Object.entries(args).filter(([, v]) => v !== '').map(([k, v]) => {
      const type = types[k]?.type
      if ((type === 'number' || type === 'integer') && !Number.isNaN(Number(v))) return [k, Number(v)]
      if (type === 'boolean') return [k, v === 'true']
      return [k, v]
    }))
    const result = await client.callTool({ name, arguments: typed })
    const content = (result.content ?? []) as { type: string; text?: string }[]
    const text = content.filter(c => c.type === 'text').map(c => c.text ?? '').join('\n').trim()
    if (result.isError) throw new Error(`The tool reported an error: ${text.slice(0, 200) || 'no details'}`)
    return { text: text.slice(0, MAX_RESULT_CHARS), cut: text.length > MAX_RESULT_CHARS }
  })
}

export { asKnowledgeNote } from './note'
