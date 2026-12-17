import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { appUrl } from './app-url'

const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]))

describe('no localhost links on the live site', () => {
  it('falls back to the real address when the setting is missing', () => {
    expect(appUrl({ NODE_ENV: 'production' })).toBe('https://wyberai.com')
    expect(appUrl({ VERCEL_ENV: 'preview' })).toBe('https://wyberai.com')
    expect(appUrl({ NEXT_PUBLIC_APP_URL: 'https://wyberai.com/' })).toBe('https://wyberai.com')
    expect(appUrl({})).toBe('http://localhost:3000')
  })
  it('no file builds a link from the bare setting or its own localhost fallback', () => {
    const bad = walk('src').filter(f => /\.tsx?$/.test(f) && !/\.test\.|app-url\.ts$/.test(f))
      .filter(f => /NEXT_PUBLIC_APP_URL\s*(\?\?|\|\|)\s*['"`]http:\/\/localhost|\$\{process\.env\.NEXT_PUBLIC_APP_URL\}/.test(readFileSync(f, 'utf8')))
    expect(bad).toEqual([])
  })
})
