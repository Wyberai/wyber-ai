import { describe, it, expect } from 'vitest'
import { day100Path } from './path'

const f = (code: string, extra: Record<string, string> = {}) => ({ 'src/App.tsx': { content: code }, ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, { content: v }])) })
const base = { published: false, copyTaken: false }
const ids = (p: ReturnType<typeof day100Path>) => p.steps.map(s => s.id)

describe('day100Path', () => {
  it('starts an app with no database at the database, then sign-in, roles and publishing', () => {
    const p = day100Path({ ...base, projectType: 'app', files: f('export default function App(){ return <div>Tiffin</div> }') })
    expect(ids(p)).toEqual(['data', 'login', 'roles', 'publish'])
    expect(p.next?.id).toBe('data')
    expect(p.done).toBe(0)
  })
  it('moves on once the database and sign-in are really there', () => {
    const code = `import { createClient } from '@supabase/supabase-js'\nconst s = createClient(a,b)\nawait s.auth.signInWithPassword({})`
    const p = day100Path({ ...base, projectType: 'app', files: f(code) })
    expect(p.steps.find(s => s.id === 'data')!.done).toBe(true)
    expect(p.steps.find(s => s.id === 'login')!.done).toBe(true)
    expect(p.next?.id).toBe('roles')
  })
  it('offers payments only to an app that sells, and marks it done once the gateway is wired', () => {
    const sells = f('function Cart(){ return <button>Checkout</button> }')
    expect(ids(day100Path({ ...base, projectType: 'app', files: sells }))).toContain('payments')
    expect(ids(day100Path({ ...base, projectType: 'app', files: f('function A(){ return <p>hi</p> }') }))).not.toContain('payments')
    const wired = day100Path({ ...base, projectType: 'app', files: f('function A(){ return <p>hi</p> }', { 'src/lib/app-functions.ts': 'export const pay = 1' }) })
    expect(wired.steps.find(s => s.id === 'payments')?.done).toBe(true)
  })
  it('keeps a plain website short: publish, and nothing about logins or payments', () => {
    const p = day100Path({ ...base, projectType: 'website', files: f('<section>Welcome</section>') })
    expect(ids(p)).toEqual(['publish'])
  })
  it('keeps a phone app to data and sign-in and publishing, never payments or roles', () => {
    const p = day100Path({ ...base, projectType: 'mobile', files: f('function Cart(){ return <button>Checkout</button> }') })
    expect(ids(p)).toEqual(['data', 'login', 'publish'])
  })
  it('adds "take a copy with you" only once there is a database, and counts it when taken', () => {
    const code = `import { createClient } from '@supabase/supabase-js'\ncreateClient(a, b)`
    const open = day100Path({ ...base, projectType: 'app', files: f(code) })
    expect(ids(open)).toContain('copy')
    const done = day100Path({ published: true, copyTaken: true, projectType: 'app', files: f(code + '\nsupabase.auth.getUser()\nconst isAdmin = true') })
    expect(done.steps.find(s => s.id === 'copy')!.done).toBe(true)
  })
  it('has no next step when everything that applies is done', () => {
    const code = `import { createClient } from '@supabase/supabase-js'\nconst supabase = createClient(a, b)\nsupabase.auth.getUser()\nconst isAdmin = true`
    const p = day100Path({ published: true, copyTaken: true, projectType: 'app', files: f(code) })
    expect(p.next).toBeNull()
    expect(p.done).toBe(p.total)
  })
  it('every step says why in plain words and never promises more than it does', () => {
    const p = day100Path({ ...base, projectType: 'app', files: f('<button>Checkout</button>') })
    for (const s of p.steps) { expect(s.why.length).toBeGreaterThan(20); expect(s.why).not.toMatch(/guarantee|100%|never fails|unhackable/i) }
  })
})
