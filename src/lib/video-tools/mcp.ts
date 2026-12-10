// Making a video through the person's own MCP server. They pick the tool and approve the command; the tool is then run once
// with that command as its text input. Unlike the read-only runner this one changes things on their server, so it only runs
// when they press Create, and only the tool they chose. Server only.

import { guardedFetch } from '@/lib/mcp-client/guarded-fetch'
import { withClient, type McpTarget, type RawTool } from '@/lib/mcp-client/client'

export interface VideoTool {
  name: string
  description: string
  /** The input that takes the command, or null when none can be told. */
  promptInput: string | null
  /** Other inputs that must be given, which this cannot fill in. */
  needsMore: string[]
  likely: boolean
}

const LIKELY = /video|animat|clip|movie|film|motion|reel/i
const PROMPT_NAMES = ['prompt', 'text', 'description', 'query', 'input', 'instruction']

const long = (input: string | URL, init?: RequestInit) => guardedFetch(input, init, 55_000)

type Schema = { properties?: Record<string, { type?: string }>; required?: string[] }

export function describeVideoTool(t: RawTool): VideoTool {
  const schema = (t.inputSchema ?? {}) as Schema
  const props = schema.properties ?? {}
  const strings = Object.keys(props).filter(k => props[k]?.type === 'string' || props[k]?.type === undefined)
  const promptInput = PROMPT_NAMES.find(n => strings.includes(n)) ?? strings.find(k => schema.required?.includes(k)) ?? null
  const needsMore = (schema.required ?? []).filter(k => k !== promptInput)
  return { name: t.name, description: String(t.description ?? '').slice(0, 300), promptInput, needsMore, likely: LIKELY.test(`${t.name} ${t.description ?? ''}`) }
}

export async function listVideoTools(target: McpTarget, fetchImpl = long): Promise<{ tools: VideoTool[]; total: number }> {
  return withClient(target, fetchImpl, async client => {
    const all = (await client.listTools()).tools
    const tools = all.map(describeVideoTool).sort((a, b) => Number(b.likely) - Number(a.likely)).slice(0, 40)
    return { tools, total: all.length }
  })
}

const VIDEO_LINK = /https:\/\/[^\s"'<>)\]]+?\.(?:mp4|webm|mov)(?:\?[^\s"'<>)\]]*)?/i
const ANY_LINK = /https:\/\/[^\s"'<>)\]]+/gi

/** The video address inside a tool's answer, if it gave one. */
export function findVideoUrl(content: { type: string; text?: string; uri?: string }[]): string | null {
  for (const c of content) {
    if ((c.type === 'resource_link' || c.type === 'resource') && c.uri && /^https:/i.test(c.uri)) return c.uri
  }
  const text = content.map(c => c.text ?? '').join('\n')
  const named = VIDEO_LINK.exec(text)?.[0]
  if (named) return named
  const keyed = /"(?:video_url|videoUrl|video|url|output_url)"\s*:\s*"(https:[^"]+)"/i.exec(text)?.[1]
  if (keyed) return keyed.replace(/\\\//g, '/')
  return null
}

export async function runVideoTool(target: McpTarget, name: string, promptInput: string, prompt: string, fetchImpl = long): Promise<{ url: string | null; text: string }> {
  return withClient(target, fetchImpl, async client => {
    const tool = (await client.listTools()).tools.find(t => t.name === name)
    if (!tool) throw new Error('That tool is no longer on the server.')
    const d = describeVideoTool(tool)
    if (d.needsMore.length) throw new Error(`This tool also needs ${d.needsMore.join(', ')}, which cannot be filled in here.`)
    const props = ((tool.inputSchema ?? {}) as Schema).properties ?? {}
    if (!(promptInput in props)) throw new Error('That input is not one this tool takes.')
    const result = await client.callTool({ name, arguments: { [promptInput]: prompt } })
    const content = (result.content ?? []) as { type: string; text?: string; uri?: string }[]
    const text = content.filter(c => c.type === 'text').map(c => c.text ?? '').join('\n').trim().slice(0, 1500)
    if (result.isError) throw new Error(`The tool reported an error: ${text.slice(0, 200) || 'no details'}`)
    return { url: findVideoUrl(content), text }
  })
}

export const linksIn = (text: string): string[] => text.match(ANY_LINK) ?? []
