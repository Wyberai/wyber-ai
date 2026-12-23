// @ts-nocheck
// Customer-facing web app: browse, pick, check out, then staff work the queue.
import React, { useState } from 'react'
import * as C from './core'
const { motion, AnimatePresence } = C

export default function WebApp({ spec }) {
  const d = spec.design
  // spec.fields/stages describe the catalogue; orders reuse the same store under its own key.
  const data = C.useRecords(spec)
  const price = C.fieldOf(spec, 'money')
  const cat = C.fieldOf(spec, 'select')
  const [side, setSide] = useState('shop')
  const [filter, setFilter] = useState('All')
  const [q, setQ] = useState('')
  const [cart, setCart] = useState({})
  const [open, setOpen] = useState(null)
  const [checkout, setCheckout] = useState(false)
  const [orders, setOrders] = useState(() => { try { return JSON.parse(localStorage.getItem('wy:o:' + spec.slug)) || [] } catch { return [] } })
  const keep = (list) => { setOrders(list); try { localStorage.setItem('wy:o:' + spec.slug, JSON.stringify(list)) } catch {} }
  const [who, setWho] = useState({ name: '', contact: '' })

  const live = typeof window !== 'undefined' && window.__WYBER_SERVER__ === true
  const owner = !live || window.__OWNER__ === true
  const send = (path, method, body) => fetch('/api' + path, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then((r) => { if (!r.ok) throw new Error('That did not go through. Try again.'); return r.json() })
  const [edit, setEdit] = useState(null)
  // Staff see every order; a customer sees how their own are getting on.
  React.useEffect(() => {
    if (!live) return
    const refresh = () => {
      if (owner) return send('/orders', 'GET').then(setOrders).catch(() => {})
      const ids = orders.map((o) => o.id).join(',')
      if (ids) send('/order-status?ids=' + ids, 'GET').then((s) => keep(orders.map((o) => ({ ...o, step: s.find((x) => x.id === o.id)?.step ?? o.step })))).catch(() => {})
    }
    refresh()
    const t = setInterval(refresh, 8000)
    return () => clearInterval(t)
  }, [side, orders.length])
  const move = (o) => { setOrders(orders.map((x) => (x.id === o.id ? { ...x, step: x.step + 1 } : x))); if (live) send('/orders/' + o.id, 'PATCH', { step: o.step + 1 }).catch((e) => data.say(e.message)) }

  const list = data.rows.filter((r) => (filter === 'All' || r[cat?.key] === filter) && r.title.toLowerCase().includes(q.toLowerCase()))
  const picked = Object.entries(cart).map(([id, n]) => ({ r: data.rows.find((x) => x.id === id), n })).filter((x) => x.r)
  const total = picked.reduce((s, x) => s + (price ? x.r[price.key] : 0) * x.n, 0)
  const count = picked.reduce((s, x) => s + x.n, 0)
  const add = (r, step = 1) => setCart((c) => { const n = (c[r.id] || 0) + step; const next = { ...c, [r.id]: n }; if (n <= 0) delete next[r.id]; return next })
  const place = async (e) => {
    e.preventDefault()
    let order = { id: 'o' + Date.now().toString(36), ...who, total, lines: picked.map((x) => `${x.n}× ${x.r.title}`), step: 0 }
    if (live) { try { order = await send('/orders', 'POST', { ...who, lines: picked.map((x) => ({ id: x.r.id, n: x.n })) }) } catch (err) { return data.say(err.message) } }
    keep([order, ...orders])
    setCart({}); setCheckout(false); setSide('orders'); data.say('Order placed. No payment has been taken')
  }
  const steps = ['Received', 'In progress', 'Ready', 'Completed']
  const action = (r) => <motion.button whileTap={{ scale: 0.85 }} className="btn sm primary" onClick={(e) => { e.stopPropagation(); add(r); data.say(r.title + ' added') }}>{spec.verb || 'Add'}{price ? ' · ' + C.money(spec, r[price.key]) : ''}</motion.button>

  const Catalogue = d.hero === 'list' ? (
    <div className="stack">
      {list.map((r, i) => (
        <C.Enter key={r.id} d={d} i={i} className="card between" onClick={() => setOpen(r)} style={{ cursor: 'pointer' }}>
          <div className="row"><div style={{ width: 84 }} className="cover"><C.Art seed={spec.slug + r.title} /></div><div><h3>{r.title}</h3><span className="mute">{r[cat?.key]}</span></div></div>
          {action(r)}
        </C.Enter>
      ))}
    </div>
  ) : d.hero === 'feature' && list.length ? (
    <div className="stack">
      <C.Enter d={d} className="card grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(300px,100%),1fr))', alignItems: 'center' }}>
        <div className="cover"><C.Art seed={spec.slug + list[0].title} /></div>
        <div className="stack"><span className="chip" style={{ alignSelf: 'flex-start' }}>Featured</span><h2>{list[0].title}</h2><p className="mute">{list[0][cat?.key]}</p><div>{action(list[0])}</div></div>
      </C.Enter>
      <C.Gallery spec={spec} d={d} rows={list.slice(1)} onOpen={setOpen} action={action} />
    </div>
  ) : <C.Gallery spec={spec} d={d} rows={list} onOpen={setOpen} action={action} />

  const Orders = (
    <div className="stack">
      <h2>{side === 'staff' ? 'Work queue' : 'Your orders'}</h2>
      {side === 'staff' && (
        <div className="card stack">
          <div className="between"><h3>{spec.plural}</h3><button className="btn sm primary" onClick={() => setEdit({})}>Add {spec.noun.toLowerCase()}</button></div>
          <div className="row">{data.rows.map((r) => <button key={r.id} className="btn sm" onClick={() => setEdit(r)}>{r.title}</button>)}</div>
        </div>
      )}
      {!orders.length && <p className="card mute">No orders yet. Add something from the list and check out.</p>}
      <AnimatePresence>
        {orders.map((o) => (
          <motion.div layout key={o.id} initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="card stack">
            <div className="between"><b>{o.name} · {o.lines.join(', ')}</b><b>{price ? C.money(spec, o.total) : ''}</b></div>
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${steps.length},1fr)`, gap: 6 }}>
              {steps.map((s, i) => (
                <div key={s}><div style={{ height: 6, borderRadius: 9, background: 'var(--line)', overflow: 'hidden' }}><motion.div animate={{ width: i <= o.step ? '100%' : '0%' }} style={{ height: '100%', background: 'var(--acc)' }} /></div><span className="label">{s}</span></div>
              ))}
            </div>
            {side === 'staff' && o.step < steps.length - 1 && <button className="btn sm primary" style={{ alignSelf: 'flex-start' }} onClick={() => move(o)}>Move to {steps[o.step + 1]}</button>}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )

  const sidebar = d.layout === 'side' || d.layout === 'rail' || d.layout === 'right'
  const cats = ['All', ...(cat?.options || [])]
  const Filters = (
    <div className="row filters" style={sidebar ? { flexDirection: 'column', alignItems: 'stretch' } : undefined}>
      {cats.map((c) => (
        <button key={c} onClick={() => setFilter(c)} className={'btn sm' + (filter === c ? ' primary' : '')}>{c}</button>
      ))}
    </div>
  )

  return (
    <C.Root design={d}>
      <header className="between" style={{ padding: '14px clamp(16px,4vw,40px)', borderBottom: '1px solid var(--line)', position: 'sticky', top: 0, zIndex: 20, background: 'color-mix(in oklab,var(--bg) 85%,transparent)', backdropFilter: 'blur(14px)' }}>
        <b style={{ font: `${d.weight} 22px var(--fd)` }}>{spec.name}</b>
        <div className="row">
          {!owner && <a className="btn sm ghost" href="/staff">Staff sign-in</a>}
          {[['shop', 'Browse'], ['orders', 'My orders'], ...(owner ? [['staff', 'Staff']] : [])].map(([id, label]) => <button key={id} className={'btn sm' + (side === id ? ' primary' : ' ghost')} onClick={() => setSide(id)}>{label}</button>)}
          <motion.button key={count} initial={{ scale: 1.2 }} animate={{ scale: 1 }} className="btn sm" onClick={() => setCheckout(true)}>Basket {count}</motion.button>
        </div>
      </header>
      <main style={{ maxWidth: d.width, margin: '0 auto', padding: 'clamp(16px,4vw,36px)' }} className="stack">
        {side === 'shop' ? (
          <>
            <div style={{ textAlign: d.layout === 'center' ? 'center' : 'left', padding: 'calc(18px*var(--sp)) 0' }}>
              <motion.h1 {...C.move(d)}>{spec.tagline}</motion.h1>
              <input aria-label="Search" placeholder={'Search ' + spec.plural.toLowerCase()} value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 360, marginTop: 14 }} />
            </div>
            <div style={sidebar ? { display: 'grid', gridTemplateColumns: d.layout === 'right' ? 'minmax(0,1fr) 180px' : '180px minmax(0,1fr)', gap: 20, alignItems: 'start' } : undefined} className="split">
              <style>{'@media (max-width:760px){.split{grid-template-columns:1fr!important}.split .filters{flex-direction:row!important}}'}</style>
              {d.layout !== 'right' && <div style={{ marginBottom: sidebar ? 0 : 16 }}>{Filters}</div>}
              {Catalogue}
              {d.layout === 'right' && Filters}
            </div>
          </>
        ) : Orders}
      </main>
      <AnimatePresence>
        {count > 0 && side === 'shop' && (
          <motion.button initial={{ y: 90 }} animate={{ y: 0 }} exit={{ y: 90 }} className="btn primary" onClick={() => setCheckout(true)} style={{ position: 'fixed', left: '50%', marginLeft: -120, width: 240, bottom: 16, zIndex: 25 }}>
            {count} selected · {price ? C.money(spec, total) : 'Continue'}
          </motion.button>
        )}
      </AnimatePresence>
      <C.Sheet open={checkout} onClose={() => setCheckout(false)} side={d.sheet} title="Your basket">
        {!count ? <p className="mute">Your basket is empty.</p> : (
          <form className="stack" onSubmit={place}>
            {picked.map((x) => (
              <div key={x.r.id} className="between"><span>{x.r.title}</span><span className="row"><button type="button" className="btn sm" aria-label="One less" onClick={() => add(x.r, -1)}>−</button>{x.n}<button type="button" className="btn sm" aria-label="One more" onClick={() => add(x.r)}>+</button></span></div>
            ))}
            {price && <div className="between"><b>Total</b><b className="num">{C.money(spec, total)}</b></div>}
            <input required placeholder="Your name" value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} />
            <input required placeholder="Email or phone" value={who.contact} onChange={(e) => setWho({ ...who, contact: e.target.value })} />
            <button className="btn primary">Place order</button>
            <p className="label">Test mode: no money is taken.</p>
          </form>
        )}
      </C.Sheet>
      <C.Sheet open={!!open} onClose={() => setOpen(null)} side={d.sheet} title={open?.title || ''}>
        {open && (side === 'shop' ? (
          <div className="stack">
            <div className="cover"><C.Art seed={spec.slug + open.title} /></div>
            {spec.fields.map((f) => <div key={f.key} className="between"><span className="mute">{f.label}</span><b>{C.show(spec, f, open[f.key])}</b></div>)}
            {action(open)}
          </div>
        ) : null)}
      </C.Sheet>
      <C.Sheet open={!!edit} onClose={() => setEdit(null)} side={d.sheet} title={edit?.id ? edit.title : 'New ' + spec.noun.toLowerCase()}>
        {edit && <C.RecordForm spec={spec} value={edit.id ? edit : null} onSave={(v) => { edit.id ? data.update(edit.id, v) : data.add(v); setEdit(null) }} onDelete={edit.id ? () => { data.remove(edit.id); setEdit(null) } : null} />}
      </C.Sheet>
      <C.Toast text={data.note} />
    </C.Root>
  )
}
