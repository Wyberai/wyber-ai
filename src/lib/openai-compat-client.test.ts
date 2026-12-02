import { describe, it, expect } from 'vitest'
import { makeCompatClient, toOpenAiMessages, toOpenAiTools, toOpenAiToolChoice } from './openai-compat-client'

const sse = (chunks: object[]) => new Response(
  new ReadableStream({ start(c) { const e = new TextEncoder(); for (const k of chunks) c.enqueue(e.encode(`data: ${JSON.stringify(k)}\n\n`)); c.enqueue(e.encode('data: [DONE]\n\n')); c.close() } }),
  { status: 200 },
)
const target = (fetchImpl: typeof fetch) => ({ baseUrl: 'https://api.example.com/v1', key: 'k', model: 'm-1', tokensParam: 'max_tokens' as const, fetchImpl })

describe('turning Claude-shaped requests into OpenAI-shaped ones', () => {
  it('system, text, images and tool turns', () => {
    const out = toOpenAiMessages([{ type: 'text', text: 'Be brief.', cache_control: { type: 'ephemeral' } }], [
      { role: 'user', content: [{ type: 'text', text: 'build it' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAA' } }] },
      { role: 'assistant', content: [{ type: 'text', text: 'ok' }, { type: 'tool_use', id: 't1', name: 'write_file', input: { path: 'a' } }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'done' }, { type: 'text', text: 'next' }] },
    ])
    expect(out[0]).toEqual({ role: 'system', content: 'Be brief.' })
    expect(out[1].content[1]).toEqual({ type: 'image_url', image_url: { url: 'data:image/png;base64,AAA' } })
    expect(out[2]).toMatchObject({ role: 'assistant', content: 'ok', tool_calls: [{ id: 't1', function: { name: 'write_file', arguments: '{"path":"a"}' } }] })
    expect(out[3]).toEqual({ role: 'tool', tool_call_id: 't1', content: 'done' })
    expect(out[4]).toEqual({ role: 'user', content: 'next' })
  })
  it('tools and tool choice', () => {
    expect(toOpenAiTools([{ name: 'w', description: 'd', input_schema: { type: 'object' } }])).toEqual([{ type: 'function', function: { name: 'w', description: 'd', parameters: { type: 'object' } } }])
    expect(toOpenAiTools([])).toBeUndefined()
    expect(toOpenAiToolChoice({ type: 'any' })).toBe('required')
    expect(toOpenAiToolChoice({ type: 'tool', name: 'w' })).toEqual({ type: 'function', function: { name: 'w' } })
  })
})

describe('streaming', () => {
  it('turns text and a tool call into Claude-shaped events and a final message', async () => {
    let sent: any
    const f = (async (_u: string, init: any) => { sent = JSON.parse(init.body); return sse([
      { id: 'c1', choices: [{ delta: { content: 'Hel' } }] },
      { choices: [{ delta: { content: 'lo' } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_a', function: { name: 'write_file', arguments: '{"path":' } }] } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"x.ts"}' } }] } }] },
      { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
      { choices: [], usage: { prompt_tokens: 11, completion_tokens: 7 } },
    ]) }) as unknown as typeof fetch
    const stream = await makeCompatClient(target(f)).messages.stream({ model: 'claude-x', max_tokens: 99, system: 'S', messages: [{ role: 'user', content: 'hi' }], tools: [{ name: 'write_file', input_schema: {} }] })
    const types: string[] = []; let text = ''; let json = ''
    for await (const e of stream) {
      types.push(e.type)
      if (e.delta?.type === 'text_delta') text += e.delta.text
      if (e.delta?.type === 'input_json_delta') json += e.delta.partial_json
    }
    expect(types).toEqual(['content_block_start', 'content_block_delta', 'content_block_delta', 'content_block_stop', 'content_block_start', 'content_block_delta', 'content_block_delta', 'content_block_stop'])
    expect(text).toBe('Hello'); expect(json).toBe('{"path":"x.ts"}')
    const fin = await stream.finalMessage()
    expect(fin.stop_reason).toBe('tool_use')
    expect(fin.content).toEqual([{ type: 'text', text: 'Hello' }, { type: 'tool_use', id: 'call_a', name: 'write_file', input: { path: 'x.ts' } }])
    expect(fin.usage).toMatchObject({ input_tokens: 11, output_tokens: 7, cache_read_input_tokens: 0 })
    expect(sent).toMatchObject({ model: 'm-1', stream: true, max_tokens: 99 })
  })
  it('finalMessage works without iterating, and "length" means max_tokens', async () => {
    const f = (async () => sse([{ choices: [{ delta: { content: 'cut' }, finish_reason: 'length' }] }])) as unknown as typeof fetch
    const fin = await (await makeCompatClient(target(f)).messages.stream({ messages: [] })).finalMessage()
    expect(fin.stop_reason).toBe('max_tokens'); expect(fin.content[0].text).toBe('cut')
  })
  it('a rejected key surfaces as an error that names the provider answer', async () => {
    const f = (async () => new Response(JSON.stringify({ error: { message: 'bad key' } }), { status: 401 })) as unknown as typeof fetch
    const s = await makeCompatClient(target(f)).messages.stream({ messages: [] })
    await expect((async () => { for await (const _ of s) void _ })()).rejects.toThrow(/401: bad key/)
  })
})

describe('plain (non-streaming) calls', () => {
  it('returns text with usage, using the provider-specific token field', async () => {
    let sent: any
    const f = (async (_u: string, init: any) => { sent = JSON.parse(init.body); return new Response(JSON.stringify({ choices: [{ message: { content: 'hi' }, finish_reason: 'stop' }], usage: { prompt_tokens: 3, completion_tokens: 1 } })) }) as unknown as typeof fetch
    const r = await makeCompatClient({ ...target(f), tokensParam: 'max_completion_tokens' }).messages.create({ max_tokens: 5, messages: [{ role: 'user', content: 'x' }] })
    expect(r.content).toEqual([{ type: 'text', text: 'hi' }]); expect(r.stop_reason).toBe('end_turn')
    expect(sent.max_completion_tokens).toBe(5); expect(sent.max_tokens).toBeUndefined()
  })
})
