import { afterEach, describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { isInternalSecret, verifyParams, signParams } from './internal-auth'

const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]))
const saved = { a: process.env.MCP_INTERNAL_SECRET, b: process.env.CRON_SECRET }
afterEach(() => { process.env.MCP_INTERNAL_SECRET = saved.a ?? ''; process.env.CRON_SECRET = saved.b ?? '' })

describe('an unset secret lets nobody in', () => {
  it('refuses an empty header, a missing header and a self-made signature', () => {
    process.env.MCP_INTERNAL_SECRET = ''
    process.env.CRON_SECRET = ''
    expect(isInternalSecret('')).toBe(false)
    expect(isInternalSecret(null)).toBe(false)
    expect(verifyParams({ user: 'u' }, signParams({ user: 'u' }))).toBe(false)
  })
  it('still lets the real secret through', () => {
    process.env.MCP_INTERNAL_SECRET = 'a-long-random-value'
    expect(isInternalSecret('a-long-random-value')).toBe(true)
    expect(isInternalSecret('a-long-random-valuf')).toBe(false)
  })
  it('no route compares the secret by hand', () => {
    expect(walk('src/app/api').filter(f => /route\.ts$/.test(f) && /===\s*internalSecret\(\)/.test(readFileSync(f, 'utf8')))).toEqual([])
  })
})
