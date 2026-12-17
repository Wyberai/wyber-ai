import { describe, it, expect } from 'vitest'
import { publishNotices } from './publish-notices'

const f = (src: string) => ({ 'src/App.tsx': { content: src } })

describe('notices after publishing', () => {
  it('says so when a Pay button only pretends, with where to fix it', () => {
    const n = publishNotices('Shop', f('export default () => { const [p,setPaid]=useState(false); return <button onClick={() => setPaid(true)}>Pay now $20</button> }'), false)
    expect(n.map(x => x.id)).toContain('fake-payment-success')
    expect(n.find(x => x.id === 'fake-payment-success')?.fixIn).toBe('payments')
  })
  it('says so when the app looks like a shop but cannot take money', () => {
    expect(publishNotices('Shop', f('export default () => <div><p>Tee $20</p><button>Add to cart</button></div>'), false).map(x => x.id)).toEqual(['no-real-payment'])
  })
  it('says so when sign-in or records would be lost, unless a database is connected', () => {
    const app = f("const [orders,setOrders]=useState([{ id: 1, item: 'x' }]); export default () => <form onSubmit={add}>{orders.map(o => <li key={o.id}>{o.item}</li>)}</form>")
    expect(publishNotices('App', app, false).map(x => x.id)).toEqual(['data-not-saved'])
    expect(publishNotices('App', app, true)).toEqual([])
  })
  it('is silent for an app with nothing to pay and nothing to save, and never throws', () => {
    expect(publishNotices('Site', f('export default () => <h1>Hello</h1>'), false)).toEqual([])
    expect(publishNotices('Site', null as never, false)).toEqual([])
  })
})
