import { beforeAll, describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

beforeAll(() => { process.env.SECRETS_ENCRYPTION_KEY = 'ab'.repeat(32) })

describe('GitHub tokens are stored sealed', () => {
  it('seals, opens, and still understands an old plain one', async () => {
    const { sealToken, openToken, useToken } = await import('./token')
    const sealed = sealToken('gho_exampletoken123')
    expect(sealed).not.toContain('gho_')
    expect(openToken(sealed)).toBe('gho_exampletoken123')
    expect(openToken('gho_oldplaintoken')).toBe('gho_oldplaintoken')
    let saved = ''
    const db = { from: () => ({ update: (v: { access_token: string }) => ({ eq: () => ({ eq: async () => { saved = v.access_token } }) }) }) }
    expect(await useToken(db, 'u1', 'gho_oldplaintoken')).toBe('gho_oldplaintoken')
    expect(openToken(saved)).toBe('gho_oldplaintoken')
    expect(saved).not.toContain('gho_')
  })
  it('is never written or used raw', () => {
    expect(readFileSync('src/app/api/auth/github/callback/route.ts', 'utf8')).toContain('access_token: sealToken(accessToken)')
    for (const file of ['github/route.ts', 'github/push/route.ts', 'projects/import-github/route.ts', 'user-rules/learn/github/route.ts']) {
      expect(readFileSync(`src/app/api/${file}`, 'utf8'), file).toMatch(/useToken\(|openToken\(/)
    }
  })
})
