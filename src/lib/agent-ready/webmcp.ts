// The same tools, offered to an assistant that works inside the visitor's browser (WebMCP: navigator.modelContext).
// WebMCP is a proposal that browsers are only starting to ship, so everything here is feature-detected: where the browser has no
// modelContext nothing runs and nothing is lost. Two entry points do the same thing:
//  - registerSiteTools(): for the wyberai.com page that frames an app (a client component calls it);
//  - webmcpSnippet(): a script added to the published page itself, for an app served on its own address.
import type { Tool } from './tools'
import { agentEndpoint } from './constants'

// Two characters that end a line in a script, which JSON allows inside text.
const LINE_SEPARATORS = new RegExp(String.fromCharCode(0x2028) + "|" + String.fromCharCode(0x2029), "g")

export const WEBMCP_MARKER = '<!--wyber-webmcp-->'

type ToolResult = { content: { type: string; text: string }[]; isError: boolean }
interface ModelContextLike {
  registerTool?: (tool: unknown) => unknown
  provideContext?: (ctx: { tools: unknown[] }) => unknown
}
type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ json: () => Promise<unknown> }>

async function callTool(fetchFn: FetchLike, endpoint: string, name: string, args: unknown): Promise<ToolResult> {
  try {
    const res = await fetchFn(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args ?? {} } }) })
    const j = (await res.json()) as { result?: { content?: { type: string; text: string }[]; isError?: boolean }; error?: { message?: string } }
    if (!j.result) return { content: [{ type: 'text', text: j.error?.message || 'It could not be sent.' }], isError: true }
    return { content: j.result.content ?? [], isError: !!j.result.isError }
  } catch {
    return { content: [{ type: 'text', text: 'It could not be sent. Try again, or contact the business another way.' }], isError: true }
  }
}

/** Offers each tool to the browser's assistant. Returns how many were registered (0 when the browser has no WebMCP). */
export function registerSiteTools(mc: ModelContextLike | undefined | null, tools: Pick<Tool, 'name' | 'description' | 'inputSchema'>[], endpoint: string, fetchFn: FetchLike): number {
  if (!mc || !tools.length) return 0
  const defs = tools.map(t => ({
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema,
    annotations: { readOnlyHint: false },
    execute: (args: unknown) => callTool(fetchFn, endpoint, t.name, args),
  }))
  try {
    if (typeof mc.registerTool === 'function') { let n = 0; for (const d of defs) { try { mc.registerTool(d); n++ } catch { /* already registered */ } } return n }
    if (typeof mc.provideContext === 'function') { mc.provideContext({ tools: defs }); return defs.length }
  } catch { /* never disturb the page */ }
  return 0
}

/** The script body (no <script> tags). Runs only when the page is the top page and the browser has modelContext. */
export function webmcpScript(projectId: string, tools: Pick<Tool, 'name' | 'description' | 'inputSchema'>[]): string {
  const data = JSON.stringify({ endpoint: agentEndpoint(projectId), tools: tools.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })) }).replace(/</g, '\\u003c').replace(LINE_SEPARATORS, '')
  return `(function () {
  try {
    if (window.top !== window) return
    var mc = navigator.modelContext
    if (!mc) return
    var d = ${data}
    function call(name, args) {
      return fetch(d.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: name, arguments: args || {} } }) })
        .then(function (r) { return r.json() })
        .then(function (j) { var r = j && j.result; return r ? { content: r.content || [], isError: !!r.isError } : { content: [{ type: 'text', text: (j && j.error && j.error.message) || 'It could not be sent.' }], isError: true } })
        .catch(function () { return { content: [{ type: 'text', text: 'It could not be sent. Try again, or contact the business another way.' }], isError: true } })
    }
    var defs = d.tools.map(function (t) { return { name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: { readOnlyHint: false }, execute: function (args) { return call(t.name, args) } } })
    if (typeof mc.registerTool === 'function') defs.forEach(function (x) { try { mc.registerTool(x) } catch (e) {} })
    else if (typeof mc.provideContext === 'function') mc.provideContext({ tools: defs })
  } catch (e) {}
})()`
}

export function webmcpSnippet(projectId: string, tools: Pick<Tool, 'name' | 'description' | 'inputSchema'>[]): string {
  return `${WEBMCP_MARKER}<script>${webmcpScript(projectId, tools)}</script>`
}

export function injectWebMcp(html: string, projectId: string, tools: Pick<Tool, 'name' | 'description' | 'inputSchema'>[]): string {
  if (!tools.length || html.includes(WEBMCP_MARKER)) return html
  const snippet = webmcpSnippet(projectId, tools)
  return html.includes('</body>') ? html.replace('</body>', () => `${snippet}\n</body>`) : html + snippet
}
