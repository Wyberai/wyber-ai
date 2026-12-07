import { describe, it, expect, beforeEach } from 'vitest'
import { buildFilesUrl, verifyBuildFilesLink, BUILD_LINK_MS } from './build-files-link'

beforeEach(() => { process.env.MCP_INTERNAL_SECRET = 'test-secret' })
const params = (url: string) => new URL(url).searchParams

describe('build files link', () => {
  const url = () => buildFilesUrl('https://wyberai.com', 'p1', 1000)
  it('works for its own project inside its time', () => {
    expect(verifyBuildFilesLink(params(url()), 2000)).toBe(true)
  })
  it('expires', () => {
    expect(verifyBuildFilesLink(params(url()), 1001 + BUILD_LINK_MS)).toBe(false)
  })
  it('cannot be pointed at another project or given more time', () => {
    const other = params(url()); other.set('projectId', 'p2')
    expect(verifyBuildFilesLink(other, 2000)).toBe(false)
    const later = params(url()); later.set('exp', String(Number(later.get('exp')) + 1))
    expect(verifyBuildFilesLink(later, 2000)).toBe(false)
  })
  it('never contains the server secret, and the old fixed password opens nothing', () => {
    expect(url()).not.toContain('test-secret')
    expect(verifyBuildFilesLink(new URLSearchParams({ projectId: 'p1', secret: 'anything' }), 2000)).toBe(false)
  })
  it('is refused when the server has no secret', () => {
    const p = params(url())
    delete process.env.MCP_INTERNAL_SECRET
    delete process.env.CRON_SECRET
    expect(verifyBuildFilesLink(p, 2000)).toBe(false)
  })
})
