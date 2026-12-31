import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { hasLogin, loginKitFiles, ownSignIn } from './install'

const input = { url: 'https://abcdefghijklmnopqrst.supabase.co', key: 'sb_publishable_abc123def456', name: 'Tiffin' }
const plain = { 'src/App.tsx': 'export default function App() { return null }', 'src/main.tsx': 'render(<App />)' }
const wired = { ...plain, 'src/components/AuthScreen.tsx': 'await supabase.auth.signUp({ email, password })' }

describe('one sign-in, never two', () => {
  it('adds the login to an app that has none, and its own files do not count against it', () => {
    const added = loginKitFiles(plain, input)
    expect(added.ok).toBe(true)
    const after = { ...plain, ...(added.ok ? added.written : {}) }
    expect([hasLogin(after), ownSignIn(after)]).toEqual([true, false])
    expect(loginKitFiles(after, input).ok).toBe(true)
  })
  it('refuses to put a second sign-in in front of the app’s own', () => {
    const out = loginKitFiles(wired, input)
    expect(out.ok).toBe(false)
    expect(out.ok ? '' : out.reason).toMatch(/sign in twice/)
  })
  it('free sign-in is never turned into a paid chat request', () => {
    const chat = readFileSync('src/components/editor/ChatPanel.tsx', 'utf8')
    // The sign-in step opens the database panel, where adding it costs nothing.
    expect(chat).toContain("if (a.kind === 'supabase') { window.dispatchEvent(new CustomEvent('wyber-open-supabase')); return; }")
    expect(chat).not.toContain('Connect Supabase for real auth and database')
  })
})

describe('a form that is already there is not sold again', () => {
  it('drops the contact form suggestion for a site that has one', () => {
    expect(readFileSync('src/components/editor/ChatPanel.tsx', 'utf8')).toContain("...(hasForm ? [] : ['Add a contact form'])")
  })
})
