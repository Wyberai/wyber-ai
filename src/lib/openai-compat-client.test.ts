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

// What real services do that a tidy test stream does not: cut messages anywhere, interleave several tool calls, send thinking text,
// skip the final marker, fail halfway.
const bytesOf = (text: string, size: number) => new ReadableStream<Uint8Array>({
  start(c) { const b = new TextEncoder().encode(text); for (let i = 0; i < b.length; i += size) c.enqueue(b.slice(i, i + size)); c.close() },
})
const sseText = (chunks: object[], done = true) => chunks.map(k => `data: ${JSON.stringify(k)}\n\n`).join('') + (done ? 'data: [DONE]\n\n' : '')

describe('streams as real services send them', () => {
  const collect = async (stream: AsyncIterable<any>) => { const ev: any[] = []; for await (const e of stream) ev.push(e); return ev }
  it('messages cut at any byte (even inside a word or an emoji) still read correctly', async () => {
    const body = sseText([
      { choices: [{ delta: { content: 'Héllo ✨ wörld' } }] },
      { choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 2, completion_tokens: 3 } },
    ])
    for (const size of [1, 2, 3, 5, 7, 64]) {
      const f = (async () => new Response(bytesOf(body, size), { status: 200 })) as unknown as typeof fetch
      const s = await makeCompatClient(target(f)).messages.stream({ messages: [] })
      const ev = await collect(s)
      expect(ev.filter(e => e.delta?.type === 'text_delta').map(e => e.delta.text).join(''), `chunk size ${size}`).toBe('Héllo ✨ wörld')
      expect((await s.finalMessage()).usage.output_tokens).toBe(3)
    }
  })
  it('two tool calls arriving interleaved each keep their own arguments', async () => {
    const f = (async () => new Response(bytesOf(sseText([
      { choices: [{ delta: { tool_calls: [{ index: 0, id: 'a', function: { name: 'write_file', arguments: '{"path":"one' } }] } }] },
      { choices: [{ delta: { tool_calls: [{ index: 1, id: 'b', function: { name: 'write_file', arguments: '{"path":"two' } }] } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '.ts"}' } }] } }] },
      { choices: [{ delta: { tool_calls: [{ index: 1, function: { arguments: '.ts"}' } }] } }] },
      { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
    ]), 11), { status: 200 })) as unknown as typeof fetch
    const s = await makeCompatClient(target(f)).messages.stream({ messages: [] })
    await collect(s)
    const fin = await s.finalMessage()
    expect(fin.content.map((b: any) => [b.id, b.input.path])).toEqual([['a', 'one.ts'], ['b', 'two.ts']])
    expect(fin.stop_reason).toBe('tool_use')
  })
  it('a service that sends thinking text, an empty first chunk, or no final marker still finishes with the answer', async () => {
    const f = (async () => new Response(bytesOf(sseText([
      { choices: [{ delta: { role: 'assistant', content: '' } }] },
      { choices: [{ delta: { reasoning_content: 'let me think' } }] },
      { choices: [{ delta: { content: 'Done.' }, finish_reason: 'stop' }] },
    ], false), 9), { status: 200 })) as unknown as typeof fetch
    const s = await makeCompatClient(target(f)).messages.stream({ messages: [] })
    const ev = await collect(s)
    expect(ev.some(e => e.delta?.text === 'let me think')).toBe(false)
    expect((await s.finalMessage()).content).toEqual([{ type: 'text', text: 'Done.' }])
  })
  it('a tool call whose arguments are not valid JSON becomes an empty input, never a crash', async () => {
    const f = (async () => new Response(bytesOf(sseText([
      { choices: [{ delta: { tool_calls: [{ index: 0, id: 'x', function: { name: 'edit_file', arguments: '{"path": "a", "sear' } }] }, finish_reason: 'length' }] },
    ]), 8), { status: 200 })) as unknown as typeof fetch
    const s = await makeCompatClient(target(f)).messages.stream({ messages: [] })
    await collect(s)
    const fin = await s.finalMessage()
    expect(fin.content[0]).toMatchObject({ type: 'tool_use', name: 'edit_file', input: {} })
    expect(fin.stop_reason).toBe('max_tokens')
  })
  it('a stream that dies halfway fails loudly instead of looking finished', async () => {
    const f = (async () => new Response(new ReadableStream({
      start(c) { c.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Par"}}]}\n\n')); c.error(new Error('connection reset')) },
    }), { status: 200 })) as unknown as typeof fetch
    const s = await makeCompatClient(target(f)).messages.stream({ messages: [] })
    await expect(collect(s)).rejects.toThrow(/connection reset/)
    await expect(s.finalMessage()).rejects.toThrow(/connection reset/)
  })
  it('a non-JSON error body still gives a readable error with the status', async () => {
    const f = (async () => new Response('<html>Bad gateway</html>', { status: 502 })) as unknown as typeof fetch
    const s = await makeCompatClient(target(f)).messages.stream({ messages: [] })
    await expect(collect(s)).rejects.toMatchObject({ status: 502, message: expect.stringContaining('502') })
  })
})

describe('services that refuse an optional field', () => {
  it('retries once without stream_options when the service says it does not know it', async () => {
    const sent: any[] = []
    const f = (async (_u: string, init: any) => {
      const b = JSON.parse(init.body); sent.push(b)
      if (b.stream_options) return new Response(JSON.stringify({ error: { message: "Unknown parameter: 'stream_options'" } }), { status: 400 })
      return new Response(bytesOf(sseText([{ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }]), 16), { status: 200 })
    }) as unknown as typeof fetch
    const s = await makeCompatClient(target(f)).messages.stream({ messages: [] })
    for await (const _ of s) void _
    expect(sent.length).toBe(2)
    expect(sent[1].stream_options).toBeUndefined()
    expect((await s.finalMessage()).content[0].text).toBe('ok')
  })
  it('falls back from tool_choice "required" to "auto", once, and gives up after that', async () => {
    const sent: any[] = []
    const f = (async (_u: string, init: any) => {
      const b = JSON.parse(init.body); sent.push(b)
      return b.tool_choice === 'required' ? new Response(JSON.stringify({ error: { message: 'tool_choice required is not supported' } }), { status: 400 })
        : new Response(JSON.stringify({ choices: [{ message: { content: 'fine' }, finish_reason: 'stop' }], usage: {} }), { status: 200 })
    }) as unknown as typeof fetch
    const r = await makeCompatClient(target(f)).messages.create({ messages: [], tools: [{ name: 'w', input_schema: {} }], tool_choice: { type: 'any' } })
    expect(r.content[0].text).toBe('fine')
    expect(sent.map(b => b.tool_choice)).toEqual(['required', 'auto'])
    const always400 = (async () => new Response(JSON.stringify({ error: { message: 'stream_options broken' } }), { status: 400 })) as unknown as typeof fetch
    const s = await makeCompatClient(target(always400)).messages.stream({ messages: [] })
    await expect((async () => { for await (const _ of s) void _ })()).rejects.toThrow(/400/)
  })
  it('an unrelated 400 is not retried', async () => {
    let calls = 0
    const f = (async () => { calls++; return new Response(JSON.stringify({ error: { message: 'model not found' } }), { status: 400 }) }) as unknown as typeof fetch
    const s = await makeCompatClient(target(f)).messages.stream({ messages: [] })
    await expect((async () => { for await (const _ of s) void _ })()).rejects.toThrow(/model not found/)
    expect(calls).toBe(1)
  })
})
