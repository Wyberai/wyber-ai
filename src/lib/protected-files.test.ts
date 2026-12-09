import { describe, it, expect } from 'vitest'
import { protectedPatterns, isProtected, protectedContents, changedSince } from './protected-files'
import { PROJECT_RULES_TEMPLATE } from './project-rules-template'

describe('reading the list from project knowledge', () => {
  it('reads files on the same line', () => {
    expect(protectedPatterns('## Project rules\n- Never change these files: src/lib/pay.ts, `App.css`\n- Do one task at a time')).toEqual(['src/lib/pay.ts', 'App.css'])
  })
  it('reads indented bullets underneath, and stops at the next rule', () => {
    expect(protectedPatterns('- Never change these files:\n  - ./src/auth/\n  - theme.json\n- Only add a package if I ask\n  - lodash.js')).toEqual(['src/auth/', 'theme.json'])
  })
  it('protects nothing for the untouched starter headings, ordinary sentences or no list', () => {
    expect(protectedPatterns(PROJECT_RULES_TEMPLATE)).toEqual([])
    expect(protectedPatterns('- Never change these files: the payment ones')).toEqual([])
    expect(protectedPatterns('We never change files without asking. Never change prices.')).toEqual([])
    expect(protectedPatterns('')).toEqual([])
  })
})

describe('which files are protected', () => {
  it.each([
    ['src/lib/pay.ts', 'src/lib/pay.ts', true], ['src/auth/login.tsx', 'src/auth/', true], ['src/styles/App.css', 'App.css', true],
    ['src/a/x.test.ts', 'src/*.test.ts', true], ['src/lib/payment.ts', 'src/lib/pay.ts', false], ['src/MyApp.css', 'App.css', false], ['other/pay.ts', 'src/lib/pay.ts', false],
  ])('%s against %s', (path, pattern, expected) => expect(isProtected(path, [pattern])).toBe(expected))

  it('finds changed and deleted protected files only', () => {
    const before = protectedContents({ 'a.ts': { content: '1' }, 'b.ts': { content: '2' }, 'c.ts': { content: '3' } }, ['a.ts', 'b.ts'])
    expect(changedSince(before, { 'a.ts': { content: 'changed' }, 'c.ts': { content: 'also changed' } })).toEqual(['a.ts', 'b.ts'])
    expect(changedSince(before, { 'a.ts': { content: '1' }, 'b.ts': { content: '2' } })).toEqual([])
  })
})
