// @ts-nocheck
// SaaS shell: workspace navigation, overview, record views, command bar, roles.
import React, { useEffect, useRef, useState } from 'react'
import * as C from './core'
const { motion, AnimatePresence } = C

export default function Saas({ spec }) {
  const d = spec.design
  const data = C.useRecords(spec)
  const views = C.availableViews(spec)
  const [tab, setTab] = useState('overview')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(null)
  const [palette, setPalette] = useState(false)
  const [role, setRole] = useState('Owner')
  const file = useRef(null)
  const rows = data.rows.filter((r) => Object.values(r).join(' ').toLowerCase().includes(q.toLowerCase()))
  const s = C.summary(spec, data.rows)
  const readOnly = role === 'Viewer'

  useEffect(() => {
    const k = (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((x) => !x) } }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  const tabs = [['overview', 'Overview'], ...views.map((v) => [v, C.VIEWS[v][0]])]
  const nav = d.layout
  const vertical = nav === 'side' || nav === 'rail' || nav === 'right'
  const Nav = (
    <nav aria-label="Sections" style={{ display: 'flex', flexDirection: vertical ? 'column' : 'row', gap: 4, flexWrap: 'wrap', justifyContent: nav === 'center' || nav === 'dock' ? 'center' : 'flex-start' }}>
      {tabs.map(([id, label]) => (
        <button key={id} onClick={() => setTab(id)} className="btn ghost" style={{ position: 'relative', justifyContent: vertical ? 'flex-start' : 'center', fontSize: nav === 'rail' ? 11.5 : 14, padding: nav === 'rail' ? '0 6px' : undefined }}>
          {tab === id && <motion.span layoutId="nav" style={{ position: 'absolute', inset: 0, borderRadius: 'var(--rb)', background: 'color-mix(in oklab,var(--acc) 16%,transparent)' }} transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
          <span style={{ position: 'relative' }}>{label}</span>
        </button>
      ))}
    </nav>
  )
  const Brand = <div style={{ font: `${d.weight} 20px var(--fd)`, padding: '4px 8px' }}>{nav === 'rail' ? spec.name.slice(0, 2) : spec.name}</div>
  const Tools = (
    <div className="row">
      <input aria-label={'Search ' + spec.plural} placeholder={'Search ' + spec.plural.toLowerCase()} value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 200 }} />
      <button className="btn hide-s" onClick={() => setPalette(true)}>Ctrl K</button>
      <select aria-label="View as" title="Preview what each role sees" value={role} onChange={(e) => setRole(e.target.value)} style={{ width: 110 }}><option>Owner</option><option>Member</option><option>Viewer</option></select>
      {!readOnly && <motion.button whileTap={{ scale: 0.94 }} className="btn primary" onClick={() => setOpen({})}>New {spec.noun.toLowerCase()}</motion.button>}
    </div>
  )

  const stats = [
    [s.num ? s.num.label + ' total' : spec.plural, s.total, s.num?.type === 'money'],
    ['Open', s.open],
    [spec.stages[spec.stages.length - 1], s.done],
  ]

  const Overview = (
    <div className="stack">
      {d.density === 'tight' && <C.Gallery spec={spec} d={d} rows={rows.slice(0, 4)} onOpen={setOpen} />}
      <div style={{ order: -1, textAlign: d.layout === 'center' || d.layout === 'dock' ? 'center' : 'left' }}>
        <h1>{spec.tagline}</h1>
        <p className="mute" style={{ marginTop: 6 }}>{s.open} open {spec.plural.toLowerCase()} today.</p>
      </div>
      <div className="grid" style={{ gridTemplateColumns: d.hero === 'lead' ? 'minmax(0,2fr) minmax(0,1fr) minmax(0,1fr)' : undefined }}>
        {stats.map(([label, v, isMoney], i) => (
          <C.Enter key={label} d={d} i={i} className="card" whileHover={{ y: -4 }} style={d.hero === 'filled' && i === 0 ? { background: 'var(--acc)', color: 'var(--on)' } : undefined}>
            <div className="label" style={d.hero === 'filled' && i === 0 ? { color: 'var(--on)' } : undefined}>{label}</div>
            <div className="num"><C.Count value={v} format={(n) => (isMoney ? C.money(spec, Math.round(n)) : Math.round(n).toLocaleString())} /></div>
          </C.Enter>
        ))}
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(320px,100%),1fr))' }}>
        <C.Enter d={d} i={3} className="card"><h3>By status</h3><C.Bars data={s.byStage} /></C.Enter>
        <C.Enter d={d} i={4} className="card">
          {d.hero === 'ring'
            ? <div className="row" style={{ gap: 20 }}><C.Ring value={s.done / Math.max(1, data.rows.length)}><b>{Math.round((s.done / Math.max(1, data.rows.length)) * 100)}%</b></C.Ring><div><h3>{spec.stages[spec.stages.length - 1]}</h3><p className="mute">{s.done} of {data.rows.length}</p></div></div>
            : <><h3>{s.num ? s.num.label : 'Activity'}</h3><C.Spark values={data.rows.slice(0, 12).map((r) => (s.num ? r[s.num.key] : r.title.length))} height={130} /></>}
        </C.Enter>
      </div>
      {d.density === 'airy' && C.fieldOf(spec, 'date') ? <C.Timeline spec={spec} d={d} rows={rows.slice(0, 4)} onOpen={setOpen} /> : <C.Table spec={spec} rows={rows.slice(0, 5)} onOpen={setOpen} />}
    </div>
  )

  const big = (label, v, isMoney, size) => <><div className="label">{label}</div><div className="num" style={size ? { fontSize: size } : undefined}><C.Count value={v} format={(n) => (isMoney ? C.money(spec, Math.round(n)) : Math.round(n).toLocaleString())} /></div></>
  const Head = <div><h1>{spec.tagline}</h1><p className="mute" style={{ marginTop: 6 }}>{s.open} open {spec.plural.toLowerCase()} today.</p></div>
  const Chart = <C.Enter d={d} i={2} className="card"><h3>By status</h3><C.Bars data={s.byStage} /></C.Enter>
  const Recent = <C.Table spec={spec} rows={rows.slice(0, 6)} onOpen={setOpen} />
  const Dash = {
    classic: Overview,
    side: (
      <div className="stack">
        {Head}
        <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit,minmax(min(300px,100%),1fr))', alignItems: 'start' }}>
          <div className="stack">{stats.map(([l, v, m], i) => <C.Enter key={l} d={d} i={i} className="card between">{big(l, v, m)}</C.Enter>)}{Chart}</div>
          <C.Ranking spec={spec} rows={rows.slice(0, 6)} onOpen={setOpen} />
        </div>
      </div>
    ),
    band: (
      <div className="stack">
        <C.Enter d={d} style={{ background: 'var(--acc)', color: 'var(--on)', borderRadius: 'var(--r)', padding: '30px 28px' }}>
          <h1>{spec.tagline}</h1>
          <div className="row" style={{ gap: 44, marginTop: 20 }}>{stats.map(([l, v, m]) => <div key={l}><div>{l}</div><div className="num"><C.Count value={v} format={(n) => (m ? C.money(spec, Math.round(n)) : Math.round(n).toLocaleString())} /></div></div>)}</div>
        </C.Enter>
        <C.Gallery spec={spec} d={d} rows={rows.slice(0, 4)} onOpen={setOpen} />
        {Chart}
      </div>
    ),
    pipeline: (
      <div className="stack">
        {Head}
        <div className="scroll"><div style={{ display: 'grid', gridAutoFlow: 'column', gridAutoColumns: 'minmax(170px,1fr)', gap: 4 }}>
          {s.byStage.map((b, i) => <C.Enter key={b.label} d={d} i={i} className="card" style={{ borderBottom: '6px solid color-mix(in oklab,var(--acc) ' + (30 + i * (70 / spec.stages.length)) + '%,var(--line))' }}>{big(b.label, b.value)}{rows.filter((r) => r.stage === b.label).slice(0, 3).map((r) => <button key={r.id} className="btn ghost sm" style={{ display: 'block', width: '100%', textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis' }} onClick={() => setOpen(r)}>{r.title}</button>)}</C.Enter>)}
        </div></div>
        {Recent}
      </div>
    ),
    spotlight: (
      <div className="stack" style={{ textAlign: 'center', alignItems: 'stretch' }}>
        {Head}
        <C.Enter d={d} className="card" style={{ display: 'grid', placeItems: 'center', padding: 32 }}><C.Ring value={s.done / Math.max(1, data.rows.length)} size={220}><div>{big(stats[0][0], stats[0][1], stats[0][2], 26)}</div></C.Ring><div className="row" style={{ justifyContent: 'center', marginTop: 18 }}>{s.byStage.map((b) => <span key={b.label} className="chip">{b.label} {b.value}</span>)}</div></C.Enter>
        <div style={{ textAlign: 'left' }}><C.Board spec={spec} d={d} rows={rows.slice(0, 8)} onOpen={setOpen} onMove={(id, stage) => !readOnly && data.update(id, { stage })} /></div>
      </div>
    ),
  }[d.dash]

  const View = tab === 'overview' ? null : C.VIEWS[tab][1]
  const Main = (
    <main style={{ padding: 'calc(22px*var(--sp))', minWidth: 0, maxWidth: d.width, margin: '0 auto', width: '100%', paddingBottom: nav === 'dock' ? 100 : 40 }}>
      {Tools}
      <div style={{ height: 20 }} />
      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.2 }}>
          {tab === 'overview' ? Dash : (
            <View spec={spec} d={d} rows={rows} onOpen={setOpen}
              onMove={(id, patch) => !readOnly && data.update(id, typeof patch === 'string' ? { stage: patch } : patch)} />
          )}
          {!rows.length && <p className="mute" style={{ padding: 30, textAlign: 'center' }}>Nothing matches “{q}”.</p>}
        </motion.div>
      </AnimatePresence>
      <footer className="row" style={{ marginTop: 26 }}>
        <button className="btn sm" onClick={() => C.exportCsv(spec, data.rows)}>Export CSV</button>
        {!readOnly && <button className="btn sm" onClick={() => file.current.click()}>Import CSV</button>}
        <input ref={file} type="file" accept=".csv" hidden onChange={async (e) => { const f = e.target.files[0]; if (!f) return; try { const list = C.parseCsv(spec, await f.text()); data.replace([...list, ...data.rows]); data.say(list.length + ' imported') } catch (err) { data.say(err.message) } e.target.value = '' }} />
        {!readOnly && <button className="btn sm ghost" onClick={() => data.replace(C.sample(spec))}>Reset sample data</button>}
      </footer>
    </main>
  )

  const aside = { padding: 14, borderColor: 'var(--line)', position: 'sticky', top: 0, height: '100vh', background: 'var(--panel)' }
  return (
    <C.Root design={d}>
      {vertical ? (
        <div style={{ display: 'grid', gridTemplateColumns: nav === 'right' ? 'minmax(0,1fr) auto' : 'auto minmax(0,1fr)' }} className="shell">
          <style>{'@media (max-width:760px){.shell{grid-template-columns:1fr!important}.shell>aside{position:static!important;height:auto!important;order:-1}.shell>aside nav{flex-direction:row!important}}'}</style>
          {nav !== 'right' && <aside className="stack" style={{ ...aside, width: nav === 'side' ? 220 : 'auto', minWidth: 76, borderRight: '1px solid var(--line)' }}>{Brand}{Nav}</aside>}
          {Main}
          {nav === 'right' && <aside className="stack" style={{ ...aside, width: 200, borderLeft: '1px solid var(--line)' }}>{Brand}{Nav}</aside>}
        </div>
      ) : (
        <>
          <header className={nav === 'center' ? 'stack' : 'between'} style={{ padding: '12px 22px', borderBottom: '1px solid var(--line)', alignItems: 'center', background: 'var(--panel)' }}>
            {Brand}{nav !== 'dock' && Nav}
          </header>
          {Main}
          {nav === 'dock' && <div className="card" style={{ position: 'fixed', left: '50%', bottom: 14, transform: 'translateX(-50%)', padding: 6, zIndex: 20, maxWidth: '96vw' }}>{Nav}</div>}
        </>
      )}
      <C.Sheet open={!!open} onClose={() => setOpen(null)} side={d.sheet} title={open?.id ? open.title : 'New ' + spec.noun.toLowerCase()}>
        {open && (readOnly
          ? <p className="mute">Viewers can look but not change records.</p>
          : <C.RecordForm spec={spec} value={open.id ? open : null}
              onSave={(v) => { open.id ? data.update(open.id, v) : data.add(v); setOpen(null) }}
              onDelete={open.id && role === 'Owner' ? () => { data.remove(open.id); setOpen(null) } : null} />)}
      </C.Sheet>
      <C.Sheet open={palette} onClose={() => setPalette(false)} side="center" title="Jump to">
        <div className="stack">
          <input autoFocus placeholder="Type a name" value={q} onChange={(e) => setQ(e.target.value)} />
          {tabs.map(([id, label]) => <button key={id} className="btn" onClick={() => { setTab(id); setPalette(false) }}>{label}</button>)}
          {q && rows.slice(0, 5).map((r) => <button key={r.id} className="btn ghost" onClick={() => { setPalette(false); setOpen(r) }}>{r.title}</button>)}
        </div>
      </C.Sheet>
      <C.Toast text={data.note} />
    </C.Root>
  )
}
