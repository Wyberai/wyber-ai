import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { COMPACT_ABOVE, compactProgress } from './progress-lines'

const count = (n: number) => `Building… ${n} files so far.`

describe('what the chat shows while a build runs', () => {
  it('a small build keeps showing its steps', () => {
    const steps = ['Planning your site', 'Wrote src/App.tsx', 'Wrote src/index.css']
    expect(compactProgress(steps, COMPACT_ABOVE, count)).toEqual(steps)
    expect(compactProgress(steps, 2, count)).toEqual(steps)
  })
  it('a big build shows one line with the number of files, not a line for each file', () => {
    const steps = Array.from({ length: 43 }, (_, i) => `Wrote docs/wyber/file-${i}.md`)
    expect(compactProgress(steps, 43, count)).toEqual(['Building… 43 files so far.'])
    expect(compactProgress([], 12, count)).toEqual(['Building… 12 files so far.'])
  })
  it('the chat uses it, and the wording is short and has no list or emoji', () => {
    expect(readFileSync('src/components/editor/ChatPanel.tsx', 'utf8')).toContain('compactProgress(steps, fileTagCount')
    const dict = readFileSync('src/lib/i18n/dict/editor-chatpanel.ts', 'utf8')
    const line = /bigBuildNoticeMsg: '([^']+)'/.exec(dict)?.[1] ?? ''
    expect(line).toContain('{count}')
    expect(line).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u)
    expect(line.length).toBeLessThan(80)
  })
})
