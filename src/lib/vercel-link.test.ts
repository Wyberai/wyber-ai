import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { vercelImportUrl } from './vercel-link'

describe('Deploy to Vercel link', () => {
  it('opens Vercel’s import page with the repository chosen', () => {
    expect(vercelImportUrl('sumeet259/wyberai-push-test')).toBe('https://vercel.com/new/import?s=https%3A%2F%2Fgithub.com%2Fsumeet259%2Fwyberai-push-test')
  })
  it('anything that is not a repository name just opens Vercel’s new-project page', () => {
    for (const bad of ['', 'no-slash', 'a/b/c', 'https://evil.example/x', 'x/y z', '../etc']) expect(vercelImportUrl(bad)).toBe('https://vercel.com/new')
  })
})

describe('repositories WyberAi creates for people', () => {
  it('are private, in the panel path and in the older push route', () => {
    expect(readFileSync('src/app/api/github/push/route.ts', 'utf8')).toContain('private: true, auto_init: true')
    expect(readFileSync('src/app/api/github/push/route.ts', 'utf8')).not.toContain('private: false')
    expect(readFileSync('src/app/api/github/route.ts', 'utf8')).toContain('createRepo(conn.access_token, repoName, true)')
  })
})
