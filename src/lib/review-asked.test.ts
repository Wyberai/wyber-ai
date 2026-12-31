import { describe, expect, it } from 'vitest'
import { filesForReading, MAX_FILES_CHARS, readMissing } from './review-asked'

describe('reading the app against what was asked', () => {
  it('puts app source first and says when it had to cut', () => {
    const out = filesForReading({ 'readme.md': 'r', 'src/App.tsx': { content: 'a' }, 'node_modules/x.js': 'no' })
    expect(out).toEqual({ text: '--- src/App.tsx\na\n--- readme.md\nr\n', cut: false })
    expect(filesForReading({ 'src/big.ts': 'x'.repeat(MAX_FILES_CHARS) }).cut).toBe(true)
  })

  it('never turns an unreadable reply into "nothing missing"', () => {
    expect(readMissing('Here: [{"asked":"Search box","evidence":"","done":false},{"asked":"New heading","evidence":"Welcome","done":true}]')).toEqual(['Search box'])
    expect(readMissing('[]')).toEqual([])
    expect(readMissing('All good!')).toBeNull()
    expect(readMissing('[1, 2]')).toBeNull()
    expect(readMissing('["No search box"]')).toBeNull()
  })
})

describe('what the second reader is shown', () => {
  it('still reads the schema when the design kit does not fit', () => {
    const read = filesForReading({ 'src/wyber-ui.tsx': 'x'.repeat(MAX_FILES_CHARS), 'src/App.tsx': 'app', 'supabase/schema.sql': 'create table t' })
    expect(read.text).toContain('create table t')
    // Leaving out only the design kit is not worth telling the person about.
    expect(read.cut).toBe(false)
  })
})
