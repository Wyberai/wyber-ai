import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { DOC_NAV } from '../_nav'
import { PROVIDERS } from '@/lib/own-model'
import { TESTS_AND_TERMINAL } from '@/lib/tech-facts'
import { LIMITS as SANDBOX, PROGRAMS } from '@/lib/sandbox/policy'
import { LIMITS as SNAP } from '@/lib/data-snapshot/engine'
import { safePath } from '../../../../public/wyber.mjs'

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
    for (const part of ['no server code', 'esm.sh', 'WordPress', 'Flutter']) expect(page.toLowerCase()).toContain(part.toLowerCase())
    // The tests-and-terminal sentence comes from one constant, shared with the Technology card, the blog and the handover post.
    expect(page).toContain('{TESTS_AND_TERMINAL}')
    expect(TESTS_AND_TERMINAL).toMatch(/No automated tests/)
    expect(TESTS_AND_TERMINAL).not.toMatch(/no terminal/i)
  })
  it('explains deploying into your own Vercel account, and says what is not built', () => {
    for (const s of ['Your own hosting', 'Deploy to my Vercel account', 'Nothing is hosted by WyberAi', 'the one we have tested end to end', 'AWS or Google Cloud']) expect(page).toContain(s)
  })
  it('its claims about GitHub and secrets match the code', () => {
    expect(page).toContain('Repositories WyberAi creates are private')
    expect(readFileSync('src/app/api/github/push/route.ts', 'utf8')).toContain('private: true')
    expect(readFileSync('src/app/api/github/route.ts', 'utf8')).toContain('createRepo(conn.access_token, repoName, true)')
    expect(page).toContain('A short secret shows nothing at all')
  })
  it('the review, lock, terminal and snapshot sections match the code', () => {
    for (const s of ['Review what the AI changed', 'Keep all', 'Undo all', 'Open after every build', 'Revert file', 'Never change these files', 'The terminal', 'Data snapshots', 'Take a snapshot', 'Problems list']) expect(page).toContain(s)
    // The page prints the real program list and limits from the policy, so they cannot drift.
    expect(page).toContain("PROGRAMS.join(' ')")
    expect(page).toContain('SANDBOX.sandboxMs / 60000')
    expect(SANDBOX.files).toBe(30)
    expect(PROGRAMS).toContain('npm')
    // The snapshot limits quoted on the page are the engine's.
    expect(SNAP.rowsPerTable).toBe(100_000)
    expect(page).toContain('100,000 rows per table')
    expect(SNAP.totalChars).toBe(30_000_000)
    // The two daily terminal limits quoted on the page are the ones the route enforces.
    const route = readFileSync('src/app/api/sandbox/route.ts', 'utf8')
    expect(route).toMatch(/sandbox-start:[^\n]*20, 86_400_000/)
    expect(route).toMatch(/sandbox-run:[^\n]*200, 86_400_000/)
    expect(page).toContain('20 sessions and 200 commands')
  })
  it('the command line tool is published, and the docs describe what it really does', () => {
    const tool = readFileSync('public/wyber.mjs', 'utf8')
    expect(tool).toContain('https://wyberai.com/wyber.mjs')
    // Every command the page names is one the file handles.
    for (const c of ['projects', 'pull', 'push', 'dev', 'tools', 'call', '--dry']) { expect(page).toContain(c); expect(tool).toContain(c) }
    expect(page).toContain('wyberai.com/wyber.mjs')
    expect(page).toContain('Node 18')
    expect(tool).toContain('Node 18')
    // The safety claims: paths stay inside the folder, secrets and package folders are never sent, a stale file is refused.
    expect(tool).toMatch(/\.env/); expect(tool).toMatch(/node_modules/); expect(tool).toContain('expected_sha')
    expect(safePath('/tmp/p', 'src/a.ts')).toBeTruthy()
    for (const bad of ['../x', 'a/../../x', '/etc/passwd', 'C:\\x', '\\x', '']) expect(safePath('/tmp/p', bad)).toBeNull()
    // An API error ends the run by throwing, not process.exit(1): exiting with a network connection still closing crashes Node on Windows.
    expect(tool).not.toMatch(/process\.exit\(1\)/)
    // It holds no key of its own.
    expect(tool).not.toMatch(/wyb_[A-Za-z0-9]{20,}/)
  })
})
