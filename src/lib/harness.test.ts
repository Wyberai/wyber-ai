import { describe, it, expect } from 'vitest'
import { blockedMessage, readHarness, unsafeReasons } from './harness'

describe('standing checks', () => {
  it('start with testing on and both publish blocks off, so nobody is stopped by surprise', () => {
    expect(readHarness(undefined)).toEqual({ testAfterBuild: true, blockUnsafe: false, blockBroken: false })
    expect(readHarness({ harness: { blockUnsafe: true, testAfterBuild: false, blockBroken: 'yes' } })).toEqual({ testAfterBuild: false, blockUnsafe: true, blockBroken: false })
  })
  it('blocks a table anyone can read and a password written in the code', () => {
    const open = unsafeReasons({ 'src/a.ts': "supabase.from('orders').select('*')", 'supabase/schema.sql': 'create table orders (id uuid primary key);' })
    expect(open.join(' ')).toMatch(/row-level security/)
    expect(unsafeReasons({ 'src/Login.tsx': "if (password === 'admin123') signIn()" }).length).toBeGreaterThan(0)
  })
  it('does not block an ordinary page, or an app that only keeps things in the browser', () => {
    expect(unsafeReasons({ 'src/App.tsx': 'export default () => <h1>Hello</h1>' })).toEqual([])
    expect(unsafeReasons({ 'src/App.tsx': "localStorage.setItem('a', 'b')" })).toEqual([])
  })
  it('says how to switch it off', () => { expect(blockedMessage(['x'])).toContain('My standing checks') })
})
