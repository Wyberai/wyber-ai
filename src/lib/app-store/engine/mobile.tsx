// @ts-nocheck
// Phone app: today, swipeable list, progress, bottom tabs and sheets.
import React, { useState } from 'react'
import * as C from './core'
const { motion, AnimatePresence } = C

function SwipeRow({ spec, r, d, i, onDone, onOpen }) {
  const f = spec.fields.filter((x) => r[x.key] !== '').slice(0, 2)
  const done = r.stage === spec.stages[spec.stages.length - 1]
  return (
    <motion.div layout {...C.move(d, i)} exit={{ opacity: 0, x: 120 }} style={{ position: 'relative' }}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', paddingLeft: 18, background: 'var(--acc)', color: 'var(--on)', borderRadius: 'var(--r)', fontWeight: 700 }}>{spec.verb || 'Done'}</div>
      <motion.div drag="x" dragConstraints={{ left: 0, right: 0 }} dragElastic={{ left: 0.05, right: 0.7 }} onDragEnd={(e, info) => info.offset.x > 90 && onDone(r)} onTap={() => onOpen(r)} className="card between" style={{ position: 'relative', flexWrap: 'nowrap', cursor: 'pointer', touchAction: 'pan-y', background: 'var(--panel)' }}>
        <div className="row" style={{ flexWrap: 'nowrap', minWidth: 0 }}>
          <div style={{ width: 46, height: 46, borderRadius: d.radius > 12 ? 99 : 'var(--rb)', overflow: 'hidden', flexShrink: 0 }}><C.Art seed={spec.slug + r.title} /></div>
          <div style={{ minWidth: 0 }}><b style={{ display: 'block', textDecoration: done ? 'line-through' : 'none' }}>{r.title}</b><span className="label">{f.map((x) => C.show(spec, x, r[x.key])).join(' · ')}</span></div>
        </div>
        <span className="chip">{r.stage}</span>
      </motion.div>
    </motion.div>
  )
}

function Records({ spec, d, rows, onDone, onOpen }) {
  const last = spec.stages[spec.stages.length - 1]
  const info = (r) => spec.fields.filter((x) => r[x.key] !== '').slice(0, 2).map((x) => C.show(spec, x, r[x.key])).join(' · ')
  const tick = (r, size = 30) => <motion.button whileTap={{ scale: 0.7 }} aria-label={(spec.verb || 'Done') + ': ' + r.title} onClick={(e) => { e.stopPropagation(); onDone(r) }} style={{ width: size, height: size, flexShrink: 0, borderRadius: d.radius ? 99 : 0, border: '2px solid var(--acc)', background: r.stage === last ? 'var(--acc)' : 'transparent', color: 'var(--on)', cursor: 'pointer' }}>{r.stage === last ? '✓' : ''}</motion.button>
  const press = (r) => ({ layout: true, onClick: () => onOpen(r), style: { cursor: 'pointer' } })
  if (d.list === 'tiles') return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
      {rows.map((r, i) => <motion.div key={r.id} {...C.move(d, i)} {...press(r)} whileTap={{ scale: 0.95 }} className="card" style={{ padding: 10, cursor: 'pointer' }}><div className="cover"><C.Art seed={spec.slug + r.title} /></div><b style={{ display: 'block', margin: '8px 0 4px' }}>{r.title}</b><div className="between" style={{ flexWrap: 'nowrap' }}><span className="label">{r.stage}</span>{tick(r, 24)}</div></motion.div>)}
    </div>
  )
  if (d.list === 'checks') return (
    <div className="card" style={{ padding: '4px 14px' }}>
      {rows.map((r, i) => <motion.div key={r.id} {...C.move(d, i)} {...press(r)} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '13px 0', borderTop: i ? '1px solid var(--line)' : 0, cursor: 'pointer' }}>{tick(r)}<div style={{ flex: 1 }}><b style={{ textDecoration: r.stage === last ? 'line-through' : 'none' }}>{r.title}</b><div className="label">{info(r)}</div></div></motion.div>)}
    </div>
  )
  if (d.list === 'banners') return (
    <div className="stack">
      {rows.map((r, i) => <motion.div key={r.id} {...C.move(d, i)} {...press(r)} className="card" style={{ padding: 0, overflow: 'hidden', cursor: 'pointer' }}><div style={{ height: 84 }}><C.Art seed={spec.slug + r.title} /></div><div className="between" style={{ padding: 12, flexWrap: 'nowrap' }}><div><h3>{r.title}</h3><span className="label">{info(r)} · {r.stage}</span></div>{tick(r)}</div></motion.div>)}
    </div>
  )
  if (d.list === 'numbered') return (
    <div>
      {rows.map((r, i) => <motion.div key={r.id} {...C.move(d, i)} {...press(r)} style={{ display: 'flex', gap: 14, alignItems: 'center', padding: '14px 0', borderBottom: '1px solid var(--line)', cursor: 'pointer' }}><span className="num" style={{ color: 'var(--acc)', width: 40 }}>{String(i + 1).padStart(2, '0')}</span><div style={{ flex: 1 }}><h3>{r.title}</h3><span className="label">{info(r)}</span></div>{tick(r)}</motion.div>)}
    </div>
  )
  if (d.list === 'rail') return (
    <div style={{ borderLeft: '3px solid var(--line)', marginLeft: 10, paddingLeft: 18 }} className="stack">
      {rows.map((r, i) => <motion.div key={r.id} {...C.move(d, i)} {...press(r)} style={{ position: 'relative', cursor: 'pointer' }}><span style={{ position: 'absolute', left: -34, top: 14 }}>{tick(r, 28)}</span><div className="card" style={{ padding: 12 }}><div className="between"><b>{r.title}</b><span className="chip">{r.stage}</span></div><span className="label">{info(r)}</span></div></motion.div>)}
    </div>
  )
  return <AnimatePresence mode="popLayout">{rows.map((r, i) => <SwipeRow key={r.id} spec={spec} r={r} d={d} i={i} onDone={onDone} onOpen={onOpen} />)}</AnimatePresence>
}

export default function Mobile({ spec }) {
  const d = spec.design
  const data = C.useRecords(spec)
  const [tab, setTab] = useState('home')
  const [open, setOpen] = useState(null)
  const [filter, setFilter] = useState('All')
  const s = C.summary(spec, data.rows)
  const last = spec.stages[spec.stages.length - 1]
  const share = s.done / Math.max(1, data.rows.length)
  const done = (r) => { data.update(r.id, { stage: r.stage === last ? spec.stages[0] : last }); data.say(r.title + ' · ' + (r.stage === last ? spec.stages[0] : last)) }
  const shown = data.rows.filter((r) => filter === 'All' || r.stage === filter)
  const hello = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening'

  const Hero = d.hero === 'ring' ? (
    <div className="card row" style={{ flexWrap: 'nowrap', gap: 18 }}><C.Ring value={share}><b>{Math.round(share * 100)}%</b></C.Ring><div><h2>{s.open} to go</h2><p className="mute">{s.done} {last.toLowerCase()}</p></div></div>
  ) : d.hero === 'filled' ? (
    <div style={{ background: 'var(--acc)', color: 'var(--on)', borderRadius: 'var(--r)', padding: 24 }}><div className="num" style={{ fontSize: 54 }}><C.Count value={s.total} format={(n) => (s.num?.type === 'money' ? C.money(spec, Math.round(n)) : Math.round(n).toLocaleString())} /></div><div>{s.num ? s.num.label : spec.plural} this week</div></div>
  ) : d.hero === 'lead' ? (
    <div style={{ display: 'flex', gap: 12, overflowX: 'auto', scrollSnapType: 'x mandatory', margin: '0 -16px', padding: '4px 16px' }}>
      {data.rows.slice(0, 5).map((r, i) => (
        <motion.button key={r.id} {...C.move(d, i)} whileTap={{ scale: 0.96 }} onClick={() => setOpen(r)} className="card" style={{ flex: '0 0 72%', scrollSnapAlign: 'start', textAlign: 'left', font: 'inherit', color: 'inherit', padding: 10 }}>
          <div className="cover"><C.Art seed={spec.slug + r.title} /></div><h3 style={{ marginTop: 8 }}>{r.title}</h3><span className="label">{r.stage}</span>
        </motion.button>
      ))}
    </div>
  ) : (
    <div className="card"><C.Bars data={s.byStage} height={120} /></div>
  )

  const screens = {
    home: (
      <div className="stack">
        <div><span className="label">{hello}</span><h1 style={{ fontSize: 28 }}>{spec.tagline}</h1></div>
        {Hero}
        <h3>Up next</h3>
        <Records spec={spec} d={d} rows={data.rows.filter((r) => r.stage !== last).slice(0, 4)} onDone={done} onOpen={setOpen} />
        {d.list === 'rows' && <p className="label" style={{ textAlign: 'center' }}>Swipe right to finish one</p>}
      </div>
    ),
    list: (
      <div className="stack">
        <h2>{spec.plural}</h2>
        <div style={{ display: 'flex', gap: 8, overflowX: 'auto' }}>{['All', ...spec.stages].map((x) => <button key={x} className={'btn sm' + (filter === x ? ' primary' : '')} onClick={() => setFilter(x)}>{x}</button>)}</div>
        <Records spec={spec} d={d} rows={shown} onDone={done} onOpen={setOpen} />
        {!shown.length && <p className="mute">Nothing here yet.</p>}
      </div>
    ),
    stats: (
      <div className="stack">
        <h2>Progress</h2>
        <div className="card" style={{ display: 'grid', placeItems: 'center' }}><C.Ring value={share} size={180}><div><div className="num">{s.done}</div><span className="label">{last}</span></div></C.Ring></div>
        <div className="card"><h3>By status</h3><C.Bars data={s.byStage} /></div>
        {s.num && <div className="card"><h3>{s.num.label}</h3><C.Spark values={data.rows.map((r) => r[s.num.key])} /></div>}
        {C.fieldOf(spec, 'num') || C.fieldOf(spec, 'money') ? <C.Ranking spec={spec} rows={data.rows.slice(0, 5)} onOpen={setOpen} /> : null}
      </div>
    ),
  }
  const tabs = [['home', 'Today'], ['list', spec.plural], ['stats', 'Progress']]
  const floating = d.layout === 'dock' || d.layout === 'center'
  const topTabs = d.layout === 'top'

  const Tabs = (
    <nav aria-label="Tabs" style={{ display: 'flex', alignItems: 'center', gap: 4, padding: 6 }}>
      {tabs.map(([id, label]) => (
        <button key={id} onClick={() => setTab(id)} className="btn ghost" style={{ flex: 1, position: 'relative', fontSize: 12.5, padding: '0 6px' }}>
          {tab === id && <motion.span layoutId="tab" style={{ position: 'absolute', inset: 0, borderRadius: 'var(--rb)', background: 'color-mix(in oklab,var(--acc) 18%,transparent)', borderBottom: d.layout === 'rail' ? '3px solid var(--acc)' : 0 }} />}
          <span style={{ position: 'relative' }}>{label}</span>
        </button>
      ))}
      <motion.button whileTap={{ scale: 0.8, rotate: 90 }} className="btn primary" aria-label={'Add ' + spec.noun} onClick={() => setOpen({})} style={{ width: 44, padding: 0, fontSize: 22, borderRadius: d.radius ? 99 : 0 }}>+</motion.button>
    </nav>
  )

  return (
    <C.Root design={d}>
      <div style={{ maxWidth: 430, margin: '0 auto', minHeight: '100vh', display: 'flex', flexDirection: 'column', position: 'relative' }}>
        <header className="between" style={{ padding: '14px 16px 0' }}>
          <b style={{ font: `${d.weight} 19px var(--fd)` }}>{spec.name}</b>
          <span className="chip">{s.open} open</span>
        </header>
        {topTabs && Tabs}
        <main style={{ flex: 1, padding: '16px 16px 100px' }}>
          <AnimatePresence mode="wait">
            <motion.div key={tab} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.18 }}>{screens[tab]}</motion.div>
          </AnimatePresence>
        </main>
        {!topTabs && <div style={{ position: 'fixed', bottom: floating ? 14 : 0, left: '50%', transform: 'translateX(-50%)', width: floating ? 'min(398px,94vw)' : 'min(430px,100%)', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: floating ? 'var(--r)' : 0, zIndex: 20 }}>{Tabs}</div>}
      </div>
      <C.Sheet open={!!open} onClose={() => setOpen(null)} side="bottom" title={open?.id ? open.title : 'New ' + spec.noun.toLowerCase()}>
        {open && <C.RecordForm spec={spec} value={open.id ? open : null} onSave={(v) => { open.id ? data.update(open.id, v) : data.add(v); setOpen(null) }} onDelete={open.id ? () => { data.remove(open.id); setOpen(null) } : null} />}
      </C.Sheet>
      <C.Toast text={data.note} />
    </C.Root>
  )
}
