// The tool endpoint of a site, as MCP over plain HTTP (JSON-RPC 2.0): initialize, ping, tools/list, tools/call. No sessions, no streaming.
// Pure: gets what it needs handed in, so it can be tested without a server.
import { toolsOf } from './tools'
import type { ActionManifest } from './manifest'
import type { SubmitResult } from './submit'

export const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'] as const
type Id = string | number | null
interface Rpc { jsonrpc?: unknown; id?: Id; method?: unknown; params?: unknown }
export interface RpcReply { status: number; body: unknown }

const err = (id: Id, code: number, message: string): RpcReply => ({ status: 200, body: { jsonrpc: '2.0', id, error: { code, message } } })
const okay = (id: Id, result: unknown): RpcReply => ({ status: 200, body: { jsonrpc: '2.0', id, result } })

export interface RpcDeps {
  manifest: ActionManifest
  /** Runs one action. Never called with a name the site does not have as a tool. */
  call: (name: string, args: unknown, opts: { dryRun: boolean }) => Promise<SubmitResult>
}

export async function handleRpc(input: unknown, deps: RpcDeps): Promise<RpcReply> {
  if (Array.isArray(input)) return err(null, -32600, 'Send one request at a time.')
  if (!input || typeof input !== 'object') return err(null, -32700, 'That is not a request.')
  const req = input as Rpc
  if (req.jsonrpc !== '2.0' || typeof req.method !== 'string') return err((req.id as Id) ?? null, -32600, 'That is not a valid request.')
  const hasId = req.id !== undefined && req.id !== null
  const id = (req.id ?? null) as Id
  const params = (req.params && typeof req.params === 'object' ? req.params : {}) as Record<string, unknown>

  // Notifications have no id and get no answer.
  if (!hasId) return { status: 202, body: null }

  switch (req.method) {
    case 'initialize': {
      const asked = String(params.protocolVersion ?? '')
      const version = (SUPPORTED_VERSIONS as readonly string[]).includes(asked) ? asked : SUPPORTED_VERSIONS[0]
      return okay(id, {
        protocolVersion: version,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: deps.manifest.site.name, version: '1' },
        instructions: [`This is the action list of ${deps.manifest.site.name}. Each tool sends a request to the business; the business replies later.`, ...deps.manifest.rules].join(' '),
      })
    }
    case 'ping': return okay(id, {})
    case 'tools/list': return okay(id, { tools: toolsOf(deps.manifest) })
    case 'tools/call': {
      const name = String(params.name ?? '')
      if (!toolsOf(deps.manifest).some(t => t.name === name)) return err(id, -32602, `There is no tool called "${name}".`)
      const meta = (params._meta && typeof params._meta === 'object' ? params._meta : {}) as Record<string, unknown>
      const result = await deps.call(name, params.arguments ?? {}, { dryRun: meta.dryRun === true })
      const text = result.errors?.length ? `${result.message}\n- ${result.errors.join('\n- ')}` : result.message
      return okay(id, { content: [{ type: 'text', text }], structuredContent: result, isError: !['delivered', 'partly_delivered', 'dry_run'].includes(result.status) })
    }
    default: return err(id, -32601, `Not supported: ${req.method}`)
  }
}
