// @vitest-environment node
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { loginKitFiles } from './install'
import { cleanExtras, extraCore, extraGate } from './extras'
import { CORE_TS, WEB_GATE_TSX } from './source'

const input = { url: 'https://abcdefghijklmnopqrst.supabase.co', key: 'sb_publishable_abcdefghijklmnop', name: 'Shop' }
const app = { 'src/App.tsx': 'export default function App() { return <div /> }' }
const parses = (code: string, name: string) => (ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX) as unknown as { parseDiagnostics: unknown[] }).parseDiagnostics

describe('extra ways to sign in', () => {
  it('leaves an app that asks for none exactly as before', () => {
    const plain = loginKitFiles(app, input)
    expect(plain.ok && plain.written['wyber-login/core.ts' in plain.written ? 'wyber-login/core.ts' : 'src/wyber-login/core.ts']).toBe(CORE_TS)
    expect(plain.ok && plain.written['src/wyber-login/LoginGate.tsx']).toBe(WEB_GATE_TSX)
  })
  it('adds them as code that still reads as code, and keeps them on update', () => {
    const added = loginKitFiles(app, { ...input, extras: { phone: true, sso: true, captchaKey: '0x4AAAAAAAabcdef' } })
    if (!added.ok) throw new Error(added.reason)
    expect(parses(added.written['src/wyber-login/core.ts'], 'core.ts')).toEqual([])
    expect(parses(added.written['src/wyber-login/LoginGate.tsx'], 'LoginGate.tsx')).toEqual([])
    const again = loginKitFiles({ ...app, ...added.written }, input)
    expect(again.ok && again.written['src/wyber-login/config.ts']).toContain('"phone":true')
  })
  it('refuses a key that is not a site key', () => {
    expect(cleanExtras({ captchaKey: '"; alert(1)//' })).toEqual({})
  })
  it('still finds its places in the fixed code', () => {
    expect(() => { extraCore(CORE_TS); extraGate(WEB_GATE_TSX) }).not.toThrow()
  })
})
