import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { DOC_NAV } from '../_nav'
import { PROVIDERS } from '@/lib/own-model'

const page = readFileSync('src/app/docs/developers/page.tsx', 'utf8')

describe('the developers page in the docs', () => {
  it('is in the docs navigation', () => {
    expect(DOC_NAV.flatMap(s => s.links).some(l => l.href === '/docs/developers')).toBe(true)
  })
  it('names every provider the own-AI panel offers', () => {
    for (const name of ['Claude', 'OpenAI', 'Google Gemini', 'DeepSeek', 'Mistral', 'xAI', 'Groq', 'OpenRouter', 'Amazon Bedrock']) expect(page).toContain(name)
    // Every provider except the "any address" one has a name the page mentions.
    expect(PROVIDERS.filter(p => p.id !== 'custom').length).toBe(9)
  })
  it('says what Developer mode does not do yet, in the same words as the Technology card', () => {
    for (const part of ['no server code', 'No automated tests', 'esm.sh', 'WordPress', 'Flutter']) expect(page.toLowerCase()).toContain(part.toLowerCase())
  })
  it('explains deploying into your own Vercel account, and says what is not built', () => {
    for (const s of ['Your own hosting', 'Deploy to my Vercel account', 'Nothing is hosted by WyberAi', 'Only Vercel works today', 'AWS or Google Cloud']) expect(page).toContain(s)
  })
  it('its claims about GitHub and secrets match the code', () => {
    expect(page).toContain('Repositories WyberAi creates are private')
    expect(readFileSync('src/app/api/github/push/route.ts', 'utf8')).toContain('private: true')
    expect(readFileSync('src/app/api/github/route.ts', 'utf8')).toContain('createRepo(conn.access_token, repoName, true)')
    expect(page).toContain('A short secret shows nothing at all')
  })
})
