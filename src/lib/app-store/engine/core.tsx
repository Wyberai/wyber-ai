// @ts-nocheck
// Shared by all four app types: data, motion, forms, charts and the views.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence, MotionConfig, animate, useInView, LayoutGroup, Reorder } from 'framer-motion'
import { css, fontHref } from './theme'

export { motion, AnimatePresence, LayoutGroup, Reorder }

/* ---------- sample data ---------- */
const PEOPLE = ['Asha Menon', 'Tom Okafor', 'Lena Fischer', 'Ravi Iyer', 'Mei Tan', 'Jonas Berg', 'Sara Haddad', 'Diego Ruiz', 'Noor Ali', 'Peter Novak', 'Ifeoma Obi', 'Kenji Sato', 'Clara Dubois', 'Arman Petrosyan']

export function rng(seed) {
  let s = 2166136261
  for (let i = 0; i < seed.length; i++) s = Math.imul(s ^ seed.charCodeAt(i), 16777619)
  return () => { s = Math.imul(s ^ (s >>> 15), 2246822507); s = Math.imul(s ^ (s >>> 13), 3266489909); return ((s ^= s >>> 16) >>> 0) / 4294967296 }
}

export const day = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toISOString().slice(0, 10) }

export function sample(spec) {
  const r = rng(spec.slug)
  return spec.items.map((title, i) => {
    const row = { id: 'r' + (i + 1), title, stage: spec.stages[Math.floor(r() * spec.stages.length)] }
    for (const f of spec.fields) {
      if (f.type === 'money' || f.type === 'num') row[f.key] = Math.round(f.min + r() * (f.max - f.min))
      else if (f.type === 'date') row[f.key] = day(Math.floor(r() * 24) - 9)
      else if (f.type === 'select') row[f.key] = f.options[Math.floor(r() * f.options.length)]
      else if (f.type === 'person') row[f.key] = PEOPLE[Math.floor(r() * PEOPLE.length)]
      else row[f.key] = ''
    }
    return row
  })
}

/* ---------- storage: the bundled server when present, else this browser ---------- */
const served = () => typeof window !== 'undefined' && window.__WYBER_SERVER__ === true
const read = (k, fallback) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback } catch { return fallback } }
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} }

async function api(path, method, body) {
  const res = await fetch('/api' + path, { method: method || 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Request failed')
  return res.json()
}

export function useRecords(spec) {
  const key = 'wy:' + spec.slug
  const [rows, setRows] = useState(() => (served() ? [] : read(key, null) || sample(spec)))
  const [note, setNote] = useState('')
  useEffect(() => {
    if (!served()) return
    api('/records').then(async (list) => {
      if (!list.length && window.__OWNER__ === false) return setRows(sample(spec))
      if (!list.length) { const seeded = sample(spec); await api('/records/import', 'POST', seeded); list = seeded }
      setRows(list)
    }).catch((e) => setNote(e.message))
  }, [])
  useEffect(() => { if (!served()) write(key, rows) }, [rows])
  useEffect(() => { if (note) { const t = setTimeout(() => setNote(''), 2400); return () => clearTimeout(t) } }, [note])
  const fail = (e) => setNote(e.message)
  return {
    rows, note, say: setNote,
    add(row) { const full = { id: 'r' + Date.now().toString(36), stage: spec.stages[0], ...row }; setRows((l) => [full, ...l]); if (served()) api('/records', 'POST', full).catch(fail); setNote(spec.noun + ' added'); return full },
    update(id, patch) { setRows((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x))); if (served()) api('/records/' + id, 'PATCH', patch).catch(fail) },
    remove(id) { setRows((l) => l.filter((x) => x.id !== id)); if (served()) api('/records/' + id, 'DELETE').catch(fail); setNote(spec.noun + ' removed') },
    replace(list) { setRows(list); if (served()) api('/records/import', 'POST', list).catch(fail) },
  }
}

export const money = (spec, n) => (spec.currency || '$') + Number(n || 0).toLocaleString()
export const show = (spec, f, v) => (f.type === 'money' ? money(spec, v) : f.type === 'date' && v ? new Date(v + 'T00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : String(v ?? ''))
export const fieldOf = (spec, type) => spec.fields.find((f) => f.type === type)

/* ---------- motion ---------- */
const MOVES = {
  rise: { initial: { opacity: 0, y: 26 }, animate: { opacity: 1, y: 0 } },
  slide: { initial: { opacity: 0, x: -34 }, animate: { opacity: 1, x: 0 } },
  zoom: { initial: { opacity: 0, scale: 0.9 }, animate: { opacity: 1, scale: 1 } },
  blur: { initial: { opacity: 0, filter: 'blur(14px)' }, animate: { opacity: 1, filter: 'blur(0px)' } },
  flip: { initial: { opacity: 0, rotateX: -40, transformPerspective: 800 }, animate: { opacity: 1, rotateX: 0 } },
  drop: { initial: { opacity: 0, y: -28, rotate: -2 }, animate: { opacity: 1, y: 0, rotate: 0 } },
  wipe: { initial: { clipPath: 'inset(0 100% 0 0)' }, animate: { clipPath: 'inset(0 0% 0 0)' } },
}
export const move = (d, i = 0) => ({ ...MOVES[d.motion], transition: { type: 'spring', stiffness: d.spring, damping: 24, delay: Math.min(i, 14) * 0.045 } })
export function Enter({ d, i, children, ...p }) { return <motion.div {...move(d, i)} {...p}>{children}</motion.div> }

export function Count({ value, format = (n) => Math.round(n).toLocaleString() }) {
  const ref = useRef(null)
  const seen = useInView(ref, { once: true })
  useEffect(() => {
    if (!seen || !ref.current) return
    const c = animate(0, value, { duration: 1.1, ease: [0.2, 0.8, 0.2, 1], onUpdate: (n) => { if (ref.current) ref.current.textContent = format(n) } })
    return () => c.stop()
  }, [seen, value])
  return <span ref={ref}>{format(0)}</span>
}

export function Root({ design, children }) {
  artStyle = design.art
  return (
    <MotionConfig reducedMotion="user">
      <link rel="stylesheet" href={fontHref(design)} />
      <style>{css(design)}</style>
      <div className="page">{children}</div>
    </MotionConfig>
  )
}

export function Sheet({ open, onClose, side = 'right', title, children }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
  const from = side === 'right' ? { x: '100%' } : side === 'bottom' ? { y: '100%' } : { opacity: 0, scale: 0.94 }
  return (
    <AnimatePresence>
      {open && (
        <React.Fragment key="s">
          <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div className={'drawer ' + side} role="dialog" aria-label={title} initial={from} animate={{ x: 0, y: 0, opacity: 1, scale: 1 }} exit={from} transition={{ type: 'spring', stiffness: 340, damping: 34 }}>
            <div className="between" style={{ marginBottom: 16 }}><h2>{title}</h2><button className="btn ghost sm" onClick={onClose}>Close</button></div>
            {children}
          </motion.div>
        </React.Fragment>
      )}
    </AnimatePresence>
  )
}

export function Toast({ text }) {
  return <AnimatePresence>{text && <motion.div key={text} className="toast" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{text}</motion.div>}</AnimatePresence>
}

export function RecordForm({ spec, value, onSave, onDelete }) {
  const [v, setV] = useState(() => value || { title: '', stage: spec.stages[0] })
  const set = (k) => (e) => setV({ ...v, [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.value })
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); if (v.title.trim()) onSave(v) }}>
      <label className="stack" style={{ gap: 4 }}><span className="label">{spec.noun}</span><input required value={v.title} onChange={set('title')} /></label>
      <label className="stack" style={{ gap: 4 }}><span className="label">Status</span><select value={v.stage} onChange={set('stage')}>{spec.stages.map((s) => <option key={s}>{s}</option>)}</select></label>
      {spec.fields.map((f) => (
        <label key={f.key} className="stack" style={{ gap: 4 }}>
          <span className="label">{f.label}</span>
          {f.type === 'select'
            ? <select value={v[f.key] || f.options[0]} onChange={set(f.key)}>{f.options.map((o) => <option key={o}>{o}</option>)}</select>
            : <input type={f.type === 'money' || f.type === 'num' ? 'number' : f.type === 'date' ? 'date' : 'text'} value={v[f.key] ?? ''} onChange={set(f.key)} />}
        </label>
      ))}
      <div className="between">
        <button className="btn primary" type="submit">Save</button>
        {onDelete && <button className="btn ghost" type="button" onClick={onDelete}>Delete</button>}
      </div>
    </form>
  )
}

/* ---------- import and export ---------- */
export function exportCsv(spec, rows) {
  const cols = ['title', 'stage', ...spec.fields.map((f) => f.key)]
  const q = (x) => { let s = String(x ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"' }
  const text = [cols.join(','), ...rows.map((r) => cols.map((c) => q(r[c])).join(','))].join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
  a.download = spec.slug + '.csv'
  a.click()
}

export function parseCsv(spec, text) {
  const lines = []
  let cell = '', line = [], quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') quoted = false; else cell += c }
    else if (c === '"') quoted = true
    else if (c === ',') { line.push(cell); cell = '' }
    else if (c === '\n') { line.push(cell); lines.push(line); line = []; cell = '' }
    else if (c !== '\r') cell += c
  }
  if (cell || line.length) { line.push(cell); lines.push(line) }
  const [head, ...body] = lines
  if (!head || !head.includes('title')) throw new Error('The file needs a "title" column')
  return body.map((l, n) => {
    const row = { id: 'i' + Date.now().toString(36) + n }
    head.forEach((h, i) => { const f = spec.fields.find((x) => x.key === h); row[h] = f && (f.type === 'money' || f.type === 'num') ? Number(l[i]) || 0 : l[i] })
    if (!spec.stages.includes(row.stage)) row.stage = spec.stages[0]
    return row
  })
}

/* ---------- charts ---------- */
export function Bars({ data, height = 150 }) {
  const max = Math.max(1, ...data.map((d) => d.value))
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height }}>
      {data.map((b, i) => (
        <div key={b.label} style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', height: '100%', gap: 6, minWidth: 0 }}>
          <b style={{ fontSize: 12 }}>{b.value}</b>
          <motion.div initial={{ height: 0 }} whileInView={{ height: `${(b.value / max) * 70}%` }} viewport={{ once: true }} transition={{ type: 'spring', stiffness: 90, damping: 16, delay: i * 0.07 }} style={{ width: '100%', background: i % 2 ? 'var(--acc2)' : 'var(--acc)', borderRadius: 'var(--rb) var(--rb) 0 0', minHeight: 3 }} />
          <span className="label" style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.label}</span>
        </div>
      ))}
    </div>
  )
}

export function Spark({ values, height = 70 }) {
  const max = Math.max(1, ...values), min = Math.min(...values)
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 300},${height - 6 - ((v - min) / Math.max(1, max - min)) * (height - 12)}`).join(' L')
  return (
    <svg viewBox={`0 0 300 ${height}`} width="100%" height={height} preserveAspectRatio="none" role="img" aria-label="Trend">
      <motion.path d={'M' + pts} fill="none" stroke="var(--acc)" strokeWidth="3" vectorEffect="non-scaling-stroke" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.3 }} />
    </svg>
  )
}

export function Ring({ value, size = 120, children }) {
  const c = 2 * Math.PI * 44
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg viewBox="0 0 100 100" width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx="50" cy="50" r="44" fill="none" stroke="var(--line)" strokeWidth="9" />
        <motion.circle cx="50" cy="50" r="44" fill="none" stroke="var(--acc)" strokeWidth="9" strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - Math.min(1, value)) }} transition={{ duration: 1.2, ease: 'easeOut' }} />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center' }}>{children}</div>
    </div>
  )
}

/* ---------- artwork drawn from the record name, so nothing is a stock photo ---------- */
let artStyle = 'shapes'
export function Art({ seed, style }) {
  const r = rng(seed)
  const n = (k) => Array.from({ length: k }, (_, i) => i)
  const col = (i) => (i % 2 ? 'var(--acc2)' : 'var(--acc)')
  const draw = {
    shapes: () => n(5).map((i) => { const x = r() * 100, y = r() * 75, s = 12 + r() * 42, o = 0.3 + r() * 0.6; return i % 3 === 0 ? <circle key={i} cx={x} cy={y} r={s / 2} fill={col(i)} opacity={o} /> : <rect key={i} x={x - s / 2} y={y - s / 2} width={s} height={s} rx={s / 6} fill={col(i)} opacity={o} transform={`rotate(${s * 3} ${x} ${y})`} /> }),
    waves: () => n(6).map((i) => { const y = 14 + i * 11 + r() * 6, a = 5 + r() * 16; return <path key={i} d={`M0 ${y} C25 ${y - a} 45 ${y + a} 70 ${y} S95 ${y - a} 100 ${y}V75H0Z`} fill={col(i)} opacity={0.22 + i * 0.1} /> }),
    blocks: () => n(48).map((i) => <rect key={i} x={(i % 8) * 12.5} y={Math.floor(i / 8) * 12.5} width="11.6" height="11.6" fill={col(Math.floor(r() * 2))} opacity={r() > 0.35 ? 0.2 + r() * 0.8 : 0} />),
    rings: () => { const x = 15 + r() * 70, y = 10 + r() * 55; return n(8).map((i) => <circle key={i} cx={x} cy={y} r={6 + i * 9} fill="none" stroke={col(i)} strokeWidth={1.5 + r() * 5} opacity={0.3 + r() * 0.6} />) },
    bars: () => n(14).map((i) => { const h = 10 + r() * 62; return <rect key={i} x={i * 7.4} y={75 - h} width="5.4" height={h} rx="2.7" fill={col(i)} opacity={0.35 + r() * 0.65} /> }),
    lines: () => n(11).map((i) => <path key={i} d={`M${-10 + i * 12} -5 L${-40 + i * 12 + r() * 45} 80`} stroke={col(i)} strokeWidth={1 + r() * 7} opacity={0.3 + r() * 0.6} />),
    arcs: () => n(12).map((i) => { const x = (i % 4) * 25, y = Math.floor(i / 4) * 25, t = Math.floor(r() * 4) * 90; return <path key={i} d={`M${x} ${y}h25a25 25 0 0 1-25 25Z`} fill={col(i + Math.floor(r() * 2))} opacity={0.35 + r() * 0.65} transform={`rotate(${t} ${x + 12.5} ${y + 12.5})`} /> }),
    letter: () => <><circle cx={20 + r() * 60} cy={20 + r() * 35} r={18 + r() * 20} fill="var(--acc2)" opacity=".55" /><text x="50" y="52" textAnchor="middle" fontSize="44" fontWeight="700" fill="var(--ink)" style={{ fontFamily: 'var(--fd)' }}>{((seed.match(/[A-Z][a-z]/) || seed.match(/[a-z]{2}/) || ['Aa'])[0]).replace(/^./, (c) => c.toUpperCase())}</text></>,
  }
  return <svg viewBox="0 0 100 75" preserveAspectRatio="xMidYMid slice" style={{ display: 'block', width: '100%', height: '100%', background: 'color-mix(in oklab,var(--acc) 22%,var(--panel))', ...style }} aria-hidden="true">{(draw[artStyle] || draw.shapes)()}</svg>
}

/* ---------- views of the same records ---------- */
const chips = (spec, row) => spec.fields.filter((f) => f.type !== 'text' && row[f.key] !== '' && row[f.key] != null).slice(0, 3)

export function Board({ spec, d, rows, onMove, onOpen }) {
  const [over, setOver] = useState(null)
  const cols = useRef({})
  const hit = (p) => spec.stages.find((s) => { const b = cols.current[s]?.getBoundingClientRect(); return b && p.x >= b.left + window.scrollX && p.x <= b.right + window.scrollX && p.y >= b.top + window.scrollY && p.y <= b.bottom + window.scrollY })
  return (
    <LayoutGroup>
      <div className="scroll"><div style={{ display: 'grid', gridTemplateColumns: `repeat(${spec.stages.length},minmax(200px,1fr))`, gap: 12, alignItems: 'start' }}>
        {spec.stages.map((s) => (
          <div key={s} ref={(el) => (cols.current[s] = el)} className="stack" style={{ gap: 8, padding: 8, minHeight: 220, borderRadius: 'var(--r)', background: over === s ? 'color-mix(in oklab,var(--acc) 14%,transparent)' : 'var(--raise)' }}>
            <div className="between"><b>{s}</b><span className="chip">{rows.filter((r) => r.stage === s).length}</span></div>
            {rows.filter((r) => r.stage === s).map((r, i) => (
              <motion.div key={r.id} layout layoutId={r.id} {...move(d, i)} drag dragSnapToOrigin dragElastic={1} whileDrag={{ scale: 1.05, rotate: 2, zIndex: 30 }} whileHover={{ y: -2 }}
                onDrag={(e, info) => setOver(hit(info.point) || null)}
                onDragEnd={(e, info) => { const to = hit(info.point); setOver(null); if (to && to !== r.stage) onMove(r.id, to) }}
                onTap={() => onOpen(r)} className="card" style={{ padding: 12, cursor: 'grab', position: 'relative', touchAction: 'none' }}>
                <b style={{ display: 'block', marginBottom: 6 }}>{r.title}</b>
                <div className="row" style={{ gap: 6 }}>{chips(spec, r).map((f) => <span key={f.key} className="label">{show(spec, f, r[f.key])}</span>)}</div>
              </motion.div>
            ))}
          </div>
        ))}
      </div></div>
    </LayoutGroup>
  )
}

export function Table({ spec, rows, onOpen }) {
  const [sort, setSort] = useState({ key: 'title', dir: 1 })
  const sorted = [...rows].sort((a, b) => (a[sort.key] > b[sort.key] ? sort.dir : a[sort.key] < b[sort.key] ? -sort.dir : 0))
  const head = [{ key: 'title', label: spec.noun }, { key: 'stage', label: 'Status' }, ...spec.fields]
  return (
    <div className="card scroll"><table>
      <thead><tr>{head.map((h) => <th key={h.key} onClick={() => setSort({ key: h.key, dir: sort.key === h.key ? -sort.dir : 1 })}>{h.label} {sort.key === h.key ? (sort.dir > 0 ? '↑' : '↓') : ''}</th>)}</tr></thead>
      <tbody>{sorted.map((r) => (
        <motion.tr layout key={r.id} onClick={() => onOpen(r)} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <td><b>{r.title}</b></td><td><span className="chip">{r.stage}</span></td>
          {spec.fields.map((f) => <td key={f.key}>{show(spec, f, r[f.key])}</td>)}
        </motion.tr>
      ))}</tbody>
    </table></div>
  )
}

export function Calendar({ spec, rows, onOpen, onMove }) {
  const f = fieldOf(spec, 'date')
  const [from, setFrom] = useState(-((new Date().getDay() + 6) % 7))
  const days = Array.from({ length: 14 }, (_, i) => day(from + i))
  const [drag, setDrag] = useState(null)
  return (
    <div className="stack">
      <div className="row"><button className="btn sm" onClick={() => setFrom(from - 7)}>Earlier</button><button className="btn sm" onClick={() => setFrom(from + 7)}>Later</button><span className="mute">Drag to a new day</span></div>
      <div className="scroll"><div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,minmax(120px,1fr))', gap: 8 }}>
        {days.map((k) => (
          <div key={k} onDragOver={(e) => e.preventDefault()} onDrop={() => drag && onMove(drag, { [f.key]: k })} className="card" style={{ padding: 8, minHeight: 130, outline: k === day(0) ? '2px solid var(--acc)' : 'none' }}>
            <div className="label">{new Date(k + 'T00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })}</div>
            {rows.filter((r) => r[f.key] === k).map((r) => (
              <motion.button layout layoutId={'cal' + r.id} key={r.id} draggable onDragStart={() => setDrag(r.id)} onClick={() => onOpen(r)} className="chip" style={{ display: 'block', width: '100%', marginTop: 6, textAlign: 'left', border: 0, cursor: 'grab', whiteSpace: 'normal' }}>{r.title}</motion.button>
            ))}
          </div>
        ))}
      </div></div>
    </div>
  )
}

export function Timeline({ spec, d, rows, onOpen }) {
  const f = fieldOf(spec, 'date')
  const list = [...rows].sort((a, b) => String(a[f.key]).localeCompare(String(b[f.key])))
  return (
    <div style={{ borderLeft: '2px solid var(--line)', marginLeft: 8, paddingLeft: 22 }} className="stack">
      {list.map((r, i) => (
        <motion.button key={r.id} {...move(d, i)} onClick={() => onOpen(r)} className="card" style={{ textAlign: 'left', position: 'relative', cursor: 'pointer', font: 'inherit', color: 'inherit' }}>
          <span style={{ position: 'absolute', left: -30, top: 22, width: 14, height: 14, borderRadius: 9, background: 'var(--acc)' }} />
          <div className="between"><b>{r.title}</b><span className="chip">{r.stage}</span></div>
          <div className="mute">{show(spec, f, r[f.key])}</div>
        </motion.button>
      ))}
    </div>
  )
}

export function Gallery({ spec, d, rows, onOpen, action }) {
  return (
    <motion.div layout className="grid">
      <AnimatePresence>
        {rows.map((r, i) => (
          <motion.article layout key={r.id} {...move(d, i)} exit={{ opacity: 0, scale: 0.8 }} whileHover={{ y: -6 }} className="card" onClick={() => onOpen(r)} style={{ cursor: 'pointer' }}>
            <div className="cover"><Art seed={spec.slug + r.title} /></div>
            <h3 style={{ margin: '12px 0 4px' }}>{r.title}</h3>
            <div className="between">
              <span className="mute">{chips(spec, r).slice(0, 2).map((f) => show(spec, f, r[f.key])).join(' · ')}</span>
              {action ? action(r) : <span className="chip">{r.stage}</span>}
            </div>
          </motion.article>
        ))}
      </AnimatePresence>
    </motion.div>
  )
}

export function Ranking({ spec, rows, onOpen }) {
  const f = fieldOf(spec, 'money') || fieldOf(spec, 'num')
  const list = [...rows].sort((a, b) => (b[f.key] || 0) - (a[f.key] || 0))
  const max = Math.max(1, list[0]?.[f.key] || 1)
  return (
    <div className="stack">
      {list.map((r, i) => (
        <motion.button layout key={r.id} onClick={() => onOpen(r)} className="card" style={{ display: 'grid', gridTemplateColumns: '36px 1fr auto', gap: 12, alignItems: 'center', textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer', padding: 12 }}>
          <span className="num" style={{ fontSize: 22 }}>{i + 1}</span>
          <span><b>{r.title}</b>
            <motion.span initial={{ width: 0 }} animate={{ width: `${((r[f.key] || 0) / max) * 100}%` }} transition={{ delay: i * 0.05, type: 'spring', stiffness: 80 }} style={{ display: 'block', height: 6, marginTop: 6, background: 'var(--acc)', borderRadius: 9 }} />
          </span>
          <b>{show(spec, f, r[f.key])}</b>
        </motion.button>
      ))}
    </div>
  )
}

export function Spaces({ spec, rows, onOpen }) {
  return (
    <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fill,minmax(130px,1fr))' }}>
      {rows.map((r, i) => {
        const n = spec.stages.indexOf(r.stage)
        return (
          <motion.button key={r.id} onClick={() => onOpen(r)} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.03, type: 'spring' }} whileHover={{ scale: 1.06 }} whileTap={{ scale: 0.95 }}
            style={{ aspectRatio: '1', borderRadius: 'var(--r)', border: '1px solid var(--line)', background: `color-mix(in oklab,var(--acc) ${8 + n * 16}%,var(--panel))`, color: 'var(--ink)', font: '600 13px var(--fb)', cursor: 'pointer', padding: 10 }}>
            {r.title}<br /><span className="label" style={{ color: 'var(--ink)' }}>{r.stage}</span>
          </motion.button>
        )
      })}
    </div>
  )
}

export const VIEWS = { board: ['Board', Board], table: ['Table', Table], calendar: ['Calendar', Calendar], timeline: ['Timeline', Timeline], gallery: ['Cards', Gallery], ranking: ['Ranking', Ranking], spaces: ['Floor', Spaces] }

export function availableViews(spec) {
  const date = fieldOf(spec, 'date'), num = fieldOf(spec, 'money') || fieldOf(spec, 'num')
  const ok = (v) => (v === 'calendar' || v === 'timeline' ? !!date : v === 'ranking' ? !!num : !!VIEWS[v])
  return [...new Set([spec.view, 'table', 'board', date && 'calendar'].filter(Boolean))].filter(ok)
}

export function summary(spec, rows) {
  const num = fieldOf(spec, 'money') || fieldOf(spec, 'num')
  const done = spec.stages[spec.stages.length - 1]
  return {
    num,
    total: num ? rows.reduce((s, r) => s + (Number(r[num.key]) || 0), 0) : rows.length,
    done: rows.filter((r) => r.stage === done).length,
    open: rows.filter((r) => r.stage !== done).length,
    byStage: spec.stages.map((s) => ({ label: s, value: rows.filter((r) => r.stage === s).length })),
  }
}
