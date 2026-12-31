import { describe, expect, it } from 'vitest'
import { diffForReading, readFindings } from './pull-review'

const part = (path: string, body: string) => `diff --git a/${path} b/${path}\n${body}\n`

describe('reading a pull request', () => {
  it('leaves out lock files and says when something was too big to read', () => {
    const out = diffForReading(part('src/a.ts', '+one') + part('package-lock.json', '+junk') + part('src/big.ts', 'x'.repeat(70_000)) + part('src/c.ts', '+two'))
    expect(out.text).toContain('+one')
    expect(out.text).toContain('+two')
    expect(out.text).not.toContain('junk')
    expect(out.cut).toBe(true)
  })

  it('reads findings and refuses an answer that is not a list', () => {
    expect(readFindings('Here: [{"file":"a.ts","problem":"crashes"},{"nope":1}]')).toEqual([{ file: 'a.ts', problem: 'crashes' }])
    expect(readFindings('[]')).toEqual([])
    expect(readFindings('all good')).toBeNull()
  })
})
