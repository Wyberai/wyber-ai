import { describe, it, expect } from 'vitest'
import { dataModeOf, shouldOfferDatabase } from './data-mode'

const f = (src: string) => ({ 'src/App.tsx': { content: src } })
const LOGIN_APP = `export default function App(){ const [users]=useState([{ id: 1, name: 'A' }]); return <form onSubmit={signIn}><input type="password" /></form> }`
const ORDERS_APP = `const [orders,setOrders]=useState([{ id: 1, item: 'x' }]); export default () => <form onSubmit={add}>{orders.map(o => <li key={o.id}>{o.item}</li>)}</form>`

describe('where an app keeps its data', () => {
  it('knows the platform local-first store is browser-only, not in-memory', () => {
    expect(dataModeOf(`import { useCollection } from '../wyber-store'; const [items] = useCollection('items')`)).toBe('browser-only')
  })
  it('knows a connected database', () => {
    expect(dataModeOf(`import { createClient } from '@supabase/supabase-js'; supabase.auth.getSession()`)).toBe('database-with-login')
  })
})

describe('the database offer after a build', () => {
  it('offers one for sign-in or business-records apps whose data stays in memory or in the browser', () => {
    expect(shouldOfferDatabase(f(LOGIN_APP), false).offer).toBe(true)
    expect(shouldOfferDatabase(f(ORDERS_APP), false).offer).toBe(true)
  })
  it('stays quiet when a database is connected, when one is already used, or when there is nothing to save', () => {
    expect(shouldOfferDatabase(f(LOGIN_APP), true).offer).toBe(false)
    expect(shouldOfferDatabase(f(`import { createClient } from '@supabase/supabase-js'; supabase.auth.getSession(); ${LOGIN_APP}`), false).offer).toBe(false)
    expect(shouldOfferDatabase(f(`export default () => <main><h1>Welcome</h1><p>We sell rice.</p></main>`), false).offer).toBe(false)
    expect(shouldOfferDatabase({}, false).offer).toBe(false)
  })
  it('stays quiet for a plain calculator or landing page that merely maps a list', () => {
    expect(shouldOfferDatabase(f(`const tips=['a','b']; export default () => <ul>{tips.map(t => <li>{t}</li>)}</ul>`), false).offer).toBe(false)
  })
})
