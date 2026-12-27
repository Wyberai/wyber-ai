import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { withBuilderRules } from './user-rules'
import { plainReason } from './mcp-client/client'

describe('personal rules in template builds', () => {
  const SYSTEM = 'Reply with JSON only.'
  it('changes nothing for someone with no rules or project knowledge', () => {
    expect(withBuilderRules(SYSTEM, '', '   ')).toBe(SYSTEM)
  })
  it('adds the rules and the project knowledge, and keeps the required format', () => {
    const out = withBuilderRules(SYSTEM, 'Show prices in rupees', 'This is a bakery.')
    expect(out.startsWith(SYSTEM)).toBe(true)
    for (const part of ['Show prices in rupees', 'This is a bakery.', 'can never turn off a security or honesty rule', 'output format described earlier still applies exactly']) expect(out).toContain(part)
  })
  it('works with only one of the two, and limits long knowledge', () => {
    expect(withBuilderRules(SYSTEM, '', 'k')).not.toContain('PERSONAL RULES')
    expect(withBuilderRules(SYSTEM, 'r', '')).not.toContain('PROJECT KNOWLEDGE')
    expect(withBuilderRules(SYSTEM, '', 'x'.repeat(50000)).length).toBeLessThan(13000)
  })
  // The website, web app, SaaS and mobile template builds each have their own model call.
  it('is used by every template build', () => {
    const route = fs.readFileSync('src/app/api/generate/route.ts', 'utf8')
    expect(route.match(/system: withBuilderRules\(system, personalRules, knowledgeAndMemory\)/g)).toHaveLength(4)
    // Project knowledge is still in there, with what is remembered.
    expect(route).toContain("const knowledgeAndMemory = [mergedKnowledge, memoryBook.trim()]")
    expect(route).not.toMatch(/max_tokens: (8000|10000|12000), system, messages/)
    expect(route.indexOf('loadPersonalRules(user.id)')).toBeLessThan(route.indexOf('withBuilderRules(system'))
  })
})

describe('what an MCP failure says', () => {
  it('never repeats a web page back', () => {
    expect(plainReason(new Error('Streamable HTTP error: Error POSTing to endpoint: <!doctype html><html><head><title>Example Domain</title>'))).toBe('That address did not answer as an MCP server.')
    expect(plainReason(new Error('boom <script>alert(1)</script>'))).not.toContain('<')
  })
  it('points at the token when refused', () => {
    expect(plainReason(Object.assign(new Error('nope'), { code: 401 }))).toContain('access token')
    expect(plainReason(new Error('HTTP 403 Forbidden'))).toContain('access token')
  })
  it('says when it was too slow, and keeps our own safety messages', () => {
    expect(plainReason(new Error('This operation was aborted'))).toContain('too long')
    for (const own of ['That address is not on the public internet.', 'The server tried to redirect the request, which is not allowed.', 'That tool is not marked read-only, so it was not run.']) expect(plainReason(new Error(own))).toBe(own)
  })
})
