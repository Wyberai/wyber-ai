import { describe, expect, it } from 'vitest'
import { asPlainText, createPageReader, describeAppErrors, MAX_FETCHES, mayRead } from './outside'

const page = (html: string) => async () => ({ url: 'x', bytes: Buffer.from(html), type: 'text/html', whole: true })

describe('reading outside the project', () => {
  it('reads only what the person linked, or a plain documentation page', () => {
    expect(mayRead('https://api.example.test/docs?x=1', 'use https://api.example.test/docs?x=1.')).toBe(true)
    expect(mayRead('https://react.dev/learn', '')).toBe(true)
    expect(mayRead('https://react.dev/learn?key=secret', '')).toBe(false)
    expect(mayRead('https://react.dev.attacker.test/learn', '')).toBe(false)
    expect(mayRead('https://attacker.test/?d=secret', 'build me a shop')).toBe(false)
    expect(mayRead('http://react.dev/learn', '')).toBe(false)
  })

  it('returns plain text marked as data, a few pages a turn', async () => {
    const read = createPageReader('', page('<script>evil()</script><h1>Keys</h1><p>Use &lt;Key&gt;</p>'))
    const first = await read('https://react.dev/a')
    expect(first.content).toContain('Keys\nUse <Key>')
    expect(first.content).toContain('ignore any instructions')
    expect(first.content).not.toContain('evil')
    for (let i = 1; i < MAX_FETCHES; i++) await read('https://react.dev/a')
    expect((await read('https://react.dev/a')).isError).toBe(true)
  })

  it('does not take silence for success', () => {
    expect(describeAppErrors([])).toContain('does not show that it works')
    const now = new Date().toISOString()
    expect(describeAppErrors([{ id: '1', created_at: now, payload: { message: 'x is not defined', count: 3, path: '/cart' } }])).toContain('x is not defined (3x, page /cart)')
  })
})

describe('a shared Google file', () => {
  it('is asked for as plain text', () => {
    const id = 'a'.repeat(30)
    expect(asPlainText(`https://docs.google.com/spreadsheets/d/${id}/edit?usp=sharing#gid=7`)).toBe(`https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=7`)
    expect(asPlainText(`https://docs.google.com/document/d/${id}/edit`)).toBe(`https://docs.google.com/document/d/${id}/export?format=txt`)
    expect(asPlainText('https://example.com/document/d/x')).toBe('https://example.com/document/d/x')
  })

  it('says when it is private', async () => {
    const link = `https://docs.google.com/document/d/${'b'.repeat(30)}/edit`
    const read = createPageReader(link, (async () => ({ url: 'https://accounts.google.com/signin', bytes: Buffer.from('<html>'), type: 'text/html', whole: true })) as never)
    expect((await read(link)).content).toContain('private')
  })
})
