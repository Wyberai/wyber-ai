// A fake GitHub, so we can see what happens to a push when the token is wrong, the rate limit is hit, the repository is missing or empty,
// or GitHub is down halfway. Nobody's token is used.
import { describe, it, expect } from 'vitest'
import { pushFilesToGitHub } from './client'
import { GitHubNotice, githubMessage } from './notice'

const TOKEN = 'GHTOKENVALUE-abcdef123456'
type Fail = { match: RegExp; status: number; body?: unknown; headers?: Record<string, string> } | { match: RegExp; crash: true }

function fakeGitHub(opts: { empty?: boolean; fail?: Fail[] } = {}) {
  const calls: string[] = []
  let inFlight = 0, peak = 0
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    const line = `${(init?.method ?? 'GET').toUpperCase()} ${url.pathname}`
    calls.push(line)
    inFlight++; peak = Math.max(peak, inFlight)
    await new Promise(r => setTimeout(r, 5))
    inFlight--
    for (const f of opts.fail ?? []) {
      if (!f.match.test(line)) continue
      if ('crash' in f) throw new TypeError('fetch failed')
      return new Response(JSON.stringify(f.body ?? { message: 'failed' }), { status: f.status, headers: { 'content-type': 'application/json', ...(f.headers ?? {}) } })
    }
    const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
    if (/GET .*\/git\/ref\//.test(line)) return opts.empty ? ok({ message: 'Git Repository is empty.' }, 409) : ok({ object: { sha: 'base1' } })
    if (/GET .*\/git\/commits\//.test(line)) return ok({ tree: { sha: 'tree0' } })
    if (/PUT .*\/contents\//.test(line)) return ok({ commit: { sha: 'init1', tree: { sha: 'tree0' } } }, 201)
    if (/POST .*\/git\/blobs/.test(line)) return ok({ sha: 'blob' + calls.length }, 201)
    if (/POST .*\/git\/trees/.test(line)) return ok({ sha: 'tree1' }, 201)
    if (/POST .*\/git\/commits/.test(line)) return ok({ sha: 'commit1' }, 201)
    if (/PATCH .*\/git\/refs\//.test(line)) return ok({ ref: 'refs/heads/main' })
    return ok({ message: 'unexpected ' + line }, 500)
  }) as typeof fetch
  return { fetchImpl, calls, peak: () => peak }
}

const files = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`src/file${i}.ts`, { content: `export const n = ${i}` }]))
const push = (gh: ReturnType<typeof fakeGitHub>, n = 3) => pushFilesToGitHub({ token: TOKEN, owner: 'sam', repo: 'shop', branch: 'main', files: files(n), message: 'Update', fetch: gh.fetchImpl })

describe('what the person is told', () => {
  it('keeps a sentence we wrote, and does not turn it into "could not be reached"', () => {
    expect(githubMessage(new GitHubNotice('More than 100 files changed on GitHub, which is too many to bring in here'))).toBe('More than 100 files changed on GitHub, which is too many to bring in here')
  })
  it('does not show a programming error from our own code', () => {
    expect(githubMessage(new TypeError("Cannot read properties of undefined (reading 'x')"))).not.toMatch(/Cannot read|undefined/)
  })
})

describe('pushing to GitHub', () => {
  it('works on a repository with history, as one commit', async () => {
    const gh = fakeGitHub()
    const r = await push(gh)
    expect(r.sha).toBe('commit1')
    expect(gh.calls.filter(c => c.startsWith('POST') && c.includes('/git/commits'))).toHaveLength(1)
  })

  it('works on an empty repository (the first push)', async () => {
    const gh = fakeGitHub({ empty: true })
    const r = await push(gh)
    expect(r.sha).toBe('commit1')
    expect(gh.calls.some(c => c.startsWith('PUT') && c.includes('/contents/README.md'))).toBe(true)
  })

  it('does not hit GitHub with every file at once: a big project is sent a few at a time', async () => {
    const gh = fakeGitHub()
    await push(gh, 120)
    expect(gh.calls.filter(c => c.includes('/git/blobs'))).toHaveLength(120)
    expect(gh.peak()).toBeLessThanOrEqual(6)
  })

  const CASES: Array<{ name: string; fail: Fail; says: RegExp }> = [
    { name: 'a token GitHub does not accept', fail: { match: /GET .*\/git\/ref\//, status: 401, body: { message: 'Bad credentials' } }, says: /reconnect GitHub/ },
    { name: 'a rate limit', fail: { match: /POST .*\/git\/blobs/, status: 403, body: { message: 'You have exceeded a secondary rate limit.' } }, says: /limiting how fast/ },
    { name: 'a rate limit signalled only by its header', fail: { match: /POST .*\/git\/blobs/, status: 403, headers: { 'x-ratelimit-remaining': '0' } }, says: /limiting how fast/ },
    { name: 'a token that may not write to the repository', fail: { match: /POST .*\/git\/blobs/, status: 403, body: { message: 'Resource not accessible by personal access token' } }, says: /permission to write/ },
    { name: 'an organisation that needs single sign-on', fail: { match: /POST .*\/git\/blobs/, status: 403, body: { message: 'Resource protected by organization SAML enforcement.' } }, says: /single sign-on/ },
    { name: 'a repository that is not there', fail: { match: /(GET .*\/git\/ref\/|PUT .*\/contents\/)/, status: 404, body: { message: 'Not Found' } }, says: /could not find that repository/ },
    { name: 'GitHub being down halfway', fail: { match: /POST .*\/git\/trees/, status: 502, body: { message: 'Server Error' } }, says: /not answering/ },
    { name: 'the network dropping', fail: { match: /POST .*\/git\/commits/, crash: true }, says: /not answering/ },
    { name: 'the branch moving while we push', fail: { match: /PATCH .*\/git\/refs\//, status: 422, body: { message: 'Update is not a fast forward' } }, says: /pull its changes/ },
  ]
  for (const c of CASES) {
    it(`${c.name}: stops, says so in plain words, and leaks nothing`, async () => {
      const gh = fakeGitHub({ fail: [c.fail] })
      const err = await push(gh).then(() => null, e => e)
      expect(err, 'it should have failed').not.toBeNull()
      const said = githubMessage(err)
      expect(said).toMatch(c.says)
      expect(said).not.toContain(TOKEN)
      expect(said).not.toMatch(/Bad credentials|Not Found|Server Error|fast forward|rate limit\./)
      expect((err as Error).message).not.toContain(TOKEN)
    })
  }

  it('a refused token is not mistaken for an empty repository (nothing is written to a repository we cannot reach)', async () => {
    const gh = fakeGitHub({ fail: [{ match: /GET .*\/git\/ref\//, status: 401 }] })
    await push(gh).catch(() => {})
    expect(gh.calls.some(c => c.startsWith('PUT'))).toBe(false)
    expect(gh.calls.some(c => c.includes('/git/blobs'))).toBe(false)
  })

  it('an outage when looking for the branch is not mistaken for an empty repository either', async () => {
    const gh = fakeGitHub({ fail: [{ match: /GET .*\/git\/ref\//, status: 503 }] })
    await push(gh).catch(() => {})
    expect(gh.calls.some(c => c.startsWith('PUT'))).toBe(false)
  })
})
