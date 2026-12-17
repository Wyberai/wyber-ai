import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterAnswer } from './after-answer'

const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(d, e.name)) : e.name === 'route.ts' ? [join(d, e.name)] : []))

describe('emails are not cut off', () => {
  it('never throws, even outside a request', () => {
    expect(() => afterAnswer(Promise.reject(new Error('mail down')))).not.toThrow()
  })
  it('no route starts an email and walks away', () => {
    const loose = walk('src/app/api').flatMap(file => readFileSync(file, 'utf8').split('\n')
      .filter(line => /^\s*send\w*(Email|Alert|Report)\([^\n]*\)\.catch\(/.test(line))
      .map(line => `${file}: ${line.trim().slice(0, 60)}`))
    expect(loose).toEqual([])
  })
})
