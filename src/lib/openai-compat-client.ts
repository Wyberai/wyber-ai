// A stand-in for the Anthropic client that talks to any "OpenAI-compatible" chat service (OpenAI, Gemini, DeepSeek, Mistral,
// xAI, Groq, OpenRouter and others). The build code only ever uses `messages.create` and `messages.stream`, reading Claude-shaped
// events, so this accepts Claude-shaped requests and gives Claude-shaped answers. Nothing downstream needs to know which company
// answered. Used only while a request runs on the person's own key (see own-key-context.ts). Server only.

import type { Provider } from './own-model'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any

export interface CompatTarget {
  baseUrl: string
  key: string
  model: string
  tokensParam: Provider['tokensParam']
  fetchImpl?: typeof fetch
}

const textOf = (c: Json): string => typeof c === 'string' ? c : Array.isArray(c) ? c.map(b => b?.type === 'text' ? b.text ?? '' : '').join('') : ''

/** Claude-shaped request body -> OpenAI-shaped messages. */
export function toOpenAiMessages(system: Json, messages: Json[]): Json[] {
  const out: Json[] = []
  const sys = textOf(system)
  if (sys) out.push({ role: 'system', content: sys })
  for (const m of messages ?? []) {
    if (typeof m.content === 'string') { out.push({ role: m.role, content: m.content }); continue }
    const blocks: Json[] = Array.isArray(m.content) ? m.content : []
    if (m.role === 'assistant') {
      const text = blocks.filter(b => b.type === 'text').map(b => b.text).join('')
      const calls = blocks.filter(b => b.type === 'tool_use').map(b => ({ id: b.id, type: 'function', function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }))
      out.push({ role: 'assistant', content: text || null, ...(calls.length ? { tool_calls: calls } : {}) })
      continue
    }
    // User turn: tool results become their own "tool" messages and must come first.
    for (const b of blocks.filter(x => x.type === 'tool_result')) out.push({ role: 'tool', tool_call_id: b.tool_use_id, content: textOf(b.content) || String(b.content ?? '') })
    const parts: Json[] = []
    for (const b of blocks) {
      if (b.type === 'text') parts.push({ type: 'text', text: b.text })
      else if (b.type === 'image' && b.source?.type === 'base64') parts.push({ type: 'image_url', image_url: { url: `data:${b.source.media_type};base64,${b.source.data}` } })
    }
    if (parts.length) out.push({ role: 'user', content: parts.length === 1 && parts[0].type === 'text' ? parts[0].text : parts })
  }
  return out
}

export function toOpenAiTools(tools: Json[] | undefined): Json[] | undefined {
  if (!tools?.length) return undefined
  return tools.filter(t => t?.name).map(t => ({ type: 'function', function: { name: t.name, description: t.description ?? '', parameters: t.input_schema ?? { type: 'object', properties: {} } } }))
}

export function toOpenAiToolChoice(tc: Json): Json | undefined {
  if (!tc) return undefined
  if (tc.type === 'auto') return 'auto'
  if (tc.type === 'any') return 'required'
  if (tc.type === 'none') return 'none'
  if (tc.type === 'tool' && tc.name) return { type: 'function', function: { name: tc.name } }
  return undefined
}

const stopReason = (r: string | null | undefined): string => r === 'length' ? 'max_tokens' : r === 'tool_calls' || r === 'function_call' ? 'tool_use' : 'end_turn'

function body(t: CompatTarget, p: Json, stream: boolean): Json {
  const tools = toOpenAiTools(p.tools)
  const choice = tools ? toOpenAiToolChoice(p.tool_choice) : undefined
  return {
    model: t.model,
    messages: toOpenAiMessages(p.system, p.messages),
    stream,
    ...(stream ? { stream_options: { include_usage: true } } : {}),
    ...(p.max_tokens ? { [t.tokensParam]: p.max_tokens } : {}),
    ...(tools ? { tools } : {}),
    ...(choice ? { tool_choice: choice } : {}),
  }
}

async function post(t: CompatTarget, payload: Json, signal?: AbortSignal, retried = false): Promise<Response> {
  const res = await (t.fetchImpl ?? fetch)(`${t.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t.key}` },
    body: JSON.stringify(payload),
    signal,
    redirect: 'error',
  })
  if (!res.ok) {
    let detail = ''
    try { const j = await res.json(); detail = String(j?.error?.message ?? j?.message ?? '') } catch { /* no detail */ }
    // Services differ in which optional fields they accept. Retry once without the one the service names, rather than failing a build.
    if (res.status === 400 && !retried) {
      if (payload.stream_options && /stream_options|include_usage/i.test(detail)) {
        const { stream_options: _drop, ...rest } = payload
        return post(t, rest, signal, true)
      }
      if (payload.tool_choice && payload.tool_choice !== 'auto' && /tool_choice|required|function_call/i.test(detail)) {
        return post(t, { ...payload, tool_choice: 'auto' }, signal, true)
      }
    }
    const err: any = new Error(`Your AI provider answered ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ''}`)
    err.status = res.status
    throw err
  }
  return res
}

/** A running reply: iterate it for Claude-shaped events, then call finalMessage() for the whole answer. */
export class CompatStream implements AsyncIterable<Json> {
  private done: Promise<Json>
  private resolveDone!: (m: Json) => void
  private rejectDone!: (e: unknown) => void
  private started = false

  constructor(private t: CompatTarget, private p: Json, private signal?: AbortSignal) {
    this.done = new Promise((res, rej) => { this.resolveDone = res; this.rejectDone = rej })
    this.done.catch(() => { /* surfaced through iteration or finalMessage */ })
  }

  finalMessage(): Promise<Json> {
    if (!this.started) void (async () => { try { for await (const _ of this) void _ } catch { /* reported through done */ } })()
    return this.done
  }

  async *[Symbol.asyncIterator](): AsyncGenerator<Json> {
    if (this.started) return
    this.started = true
    const blocks: Json[] = []
    let open: { kind: 'text' | 'tool'; index: number; toolIndex?: number } | null = null
    const toolBlocks = new Map<number, number>() // openai tool index -> our block index
    let finish: string | null = null
    let usage = { input_tokens: 0, output_tokens: 0 }
    let id = 'msg_own'
    try {
      const res = await post(this.t, body(this.t, this.p, true), this.signal)
      const reader = res.body!.getReader()
      const dec = new TextDecoder()
      let buf = ''
      const events: Json[] = []
      const close = () => { if (open) { events.push({ type: 'content_block_stop', index: open.index }); open = null } }
      const onChunk = (c: Json) => {
        if (c.id) id = c.id
        if (c.usage) usage = { input_tokens: c.usage.prompt_tokens ?? 0, output_tokens: c.usage.completion_tokens ?? 0 }
        const ch = c.choices?.[0]
        if (!ch) return
        const d = ch.delta ?? {}
        if (typeof d.content === 'string' && d.content) {
          if (open?.kind !== 'text') {
            close()
            const index = blocks.push({ type: 'text', text: '' }) - 1
            open = { kind: 'text', index }
            events.push({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } })
          }
          blocks[open!.index].text += d.content
          events.push({ type: 'content_block_delta', index: open!.index, delta: { type: 'text_delta', text: d.content } })
        }
        for (const tc of d.tool_calls ?? []) {
          const ti = tc.index ?? 0
          if (!toolBlocks.has(ti) || (tc.id && blocks[toolBlocks.get(ti)!]?.id && blocks[toolBlocks.get(ti)!].id !== tc.id)) {
            close()
            const index = blocks.push({ type: 'tool_use', id: tc.id || `call_${ti}_${blocks.length}`, name: tc.function?.name ?? '', input: {}, _json: '' }) - 1
            toolBlocks.set(ti, index)
            open = { kind: 'tool', index, toolIndex: ti }
            events.push({ type: 'content_block_start', index, content_block: { type: 'tool_use', id: blocks[index].id, name: blocks[index].name, input: {} } })
          } else if (open?.toolIndex !== ti) {
            // Parallel calls can interleave; keep appending to the right block without reopening it.
          }
          const bi = toolBlocks.get(ti)!
          if (tc.function?.name && !blocks[bi].name) blocks[bi].name = tc.function.name
          const frag = tc.function?.arguments
          if (typeof frag === 'string' && frag) {
            blocks[bi]._json += frag
            events.push({ type: 'content_block_delta', index: bi, delta: { type: 'input_json_delta', partial_json: frag } })
          }
        }
        if (ch.finish_reason) finish = ch.finish_reason
      }
      for (;;) {
        const { value, done } = await reader.read()
        if (value) buf += dec.decode(value, { stream: true })
        const lines = buf.split(/\r?\n/)
        buf = done ? '' : lines.pop() ?? ''
        for (const line of lines) {
          if (!line.startsWith('data:')) continue
          const data = line.slice(5).trim()
          if (!data || data === '[DONE]') continue
          try { onChunk(JSON.parse(data)) } catch { /* a malformed fragment is skipped */ }
        }
        while (events.length) yield events.shift()
        if (done) break
      }
      close()
      while (events.length) yield events.shift()
      const content = blocks.map(b => {
        if (b.type !== 'tool_use') return b
        let input: Json = {}
        try { input = b._json ? JSON.parse(b._json) : {} } catch { input = {} }
        return { type: 'tool_use', id: b.id, name: b.name, input }
      })
      const stop = stopReason(finish) === 'end_turn' && content.some(b => b.type === 'tool_use') ? 'tool_use' : stopReason(finish)
      this.resolveDone({
        id, type: 'message', role: 'assistant', model: this.t.model, content, stop_reason: stop, stop_sequence: null,
        usage: { ...usage, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
      })
    } catch (e) {
      this.rejectDone(e)
      throw e
    }
  }
}

/** Something shaped like `new Anthropic()` for the two calls the build code makes. */
export function makeCompatClient(t: CompatTarget): Json {
  return {
    messages: {
      stream: async (p: Json, opts?: { signal?: AbortSignal }) => new CompatStream(t, p, opts?.signal),
      create: async (p: Json, opts?: { signal?: AbortSignal }) => {
        if (p?.stream) return new CompatStream(t, p, opts?.signal)
        const res = await post(t, body(t, p, false), opts?.signal)
        const j = await res.json()
        const msg = j.choices?.[0]?.message ?? {}
        const content: Json[] = []
        if (msg.content) content.push({ type: 'text', text: String(msg.content) })
        for (const c of msg.tool_calls ?? []) {
          let input: Json = {}
          try { input = JSON.parse(c.function?.arguments || '{}') } catch { input = {} }
          content.push({ type: 'tool_use', id: c.id, name: c.function?.name, input })
        }
        const fin = j.choices?.[0]?.finish_reason
        return {
          id: j.id ?? 'msg_own', type: 'message', role: 'assistant', model: t.model, content,
          stop_reason: stopReason(fin) === 'end_turn' && content.some(b => b.type === 'tool_use') ? 'tool_use' : stopReason(fin), stop_sequence: null,
          usage: { input_tokens: j.usage?.prompt_tokens ?? 0, output_tokens: j.usage?.completion_tokens ?? 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
        }
      },
    },
  }
}
