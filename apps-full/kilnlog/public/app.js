import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const tone = { loading: 'warn', firing: 'bad', cooling: '', unloaded: 'good' }
const hm = (m) => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}`

function graph(curve, readings = [], width = 560) {
  const maxT = Math.max(curve.at(-1)[0], readings.at(-1)?.minute ?? 0, 1), maxC = 1350
  const x = (m) => (m / maxT * (width - 20) + 10).toFixed(1), y = (c) => (150 - c / maxC * 140).toFixed(1)
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', `0 0 ${width} 160`); svg.setAttribute('class', 'curve'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Planned and logged temperature')
  const line = (cls, pts) => { const p = document.createElementNS(ns, 'polyline'); p.setAttribute('class', cls); p.setAttribute('points', pts.map(([m, c]) => `${x(m)},${y(c)}`).join(' ')); p.setAttribute('pathLength', '1'); svg.append(p) }
  line('plan', curve)
  if (readings.length) line('actual', [[0, 20], ...readings.map((r) => [r.minute, r.temp])])
  for (const r of readings) { const c = document.createElementNS(ns, 'circle'); c.setAttribute('cx', x(r.minute)); c.setAttribute('cy', y(r.temp)); c.setAttribute('r', '3.5'); svg.append(c) }
  return svg
}

async function open(state, n) {
  const [f, list, members] = await Promise.all([api('/firings/' + n), api('/firings'), api('/members')])
  const again = async () => { d.close(); await state.show(); await open(state, n) }
  const post = async (what, body = {}) => { await api(`/firings/${n}/${what}`, 'POST', body); await again() }
  const d = dialog(`Firing ${f.n} · ${f.programme}`, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(f.stage, tone[f.stage]), h('span', {}, f.date), f.started && h('span', {}, hm(f.minutes) + ' since lighting'), f.peak && h('span', {}, `peak ${f.peak}°C`)), graph(f.curve, f.readings),
    ['firing', 'cooling'].includes(f.stage) && form([field('Temperature now, °C', input('temp', { type: 'number', min: 0, max: 1400, required: true }))], 'Log reading', (v) => post('reading', { temp: Number(v.temp) })),
    h('div', { class: 'row' }, f.stage === 'loading' && h('button', { class: 'primary', onclick: guard(() => post('start')) }, 'Light the kiln'), f.stage === 'firing' && h('button', { onclick: guard(() => post('cool')) }, 'Elements off: cooling')),
    f.stage === 'cooling' && form([field('Notes on the firing', input('notes'))], 'Unload', (v) => post('unload', v)),
    h('h3', {}, 'Shelves'), h('div', { class: 'kiln' }, Array.from({ length: list.shelves }, (_, i) => h('div', { class: 'shelf' }, h('small', {}, `shelf ${i + 1}`), f.items.filter((p) => p.shelf === i + 1).map((p) => h('button', { class: 'pot', title: `${p.member}: ${p.what}`, onclick: guard(async () => { if (f.stage !== 'unloaded') return; const result = prompt(`How did “${p.what}” come out?`, p.result); if (result != null) { await api(`/pieces/${p.id}/result`, 'POST', { result }); await again() } }) }, `${p.what} · ${p.member}${p.result ? ' · ' + p.result : ''}`))))),
    f.stage === 'loading' && (members.length ? form([h('div', { class: 'row' }, field('Member', select('memberId', members.map((m) => [m.id, m.name]), members[0].id)), field('Piece', input('what', { required: true })), field('Shelf', input('shelf', { type: 'number', value: 1, min: 1, max: list.shelves })), field(`Size (of ${list.perShelf} a shelf)`, input('units', { type: 'number', value: 2, min: 1 })))], 'Put on shelf', (v) => post('pieces', { ...v, shelf: Number(v.shelf), units: Number(v.units) })) : h('p', {}, 'Add members first.'))))
}

const screens = {
  kiln: { label: 'Kiln', async render(state) {
    const d = await api('/firings')
    const plan = () => { const x = dialog('Plan a firing', form([field('Programme', select('programmeId', d.programmes.map((p) => [p.id, p.name]), d.programmes[0]?.id)), field('Date', input('date', { type: 'date', value: d.today, min: d.today }))], 'Plan', async (v) => { const r = await api('/firings', 'POST', v); x.close(); await state.show(); await open(state, r.number) })) }
    return [head('Kiln', d.programmes.length > 0 && h('button', { class: 'primary', onclick: plan }, 'Plan firing')), h('div', { class: 'firings' }, d.firings.map((f) => h('button', { class: 'firing ' + f.stage, onclick: guard(() => open(state, f.n)) }, h('div', { class: 'row' }, h('b', {}, `${f.n} · ${f.programme}`), badge(f.stage, tone[f.stage])), graph(f.curve, f.last ? [f.last] : [], 300), h('small', {}, `${f.date} · ${f.pieces} piece(s)${f.last ? ` · ${f.last.temp}°C (${f.last.off > 0 ? '+' : ''}${f.last.off} on plan)` : ''}`)))), !d.firings.length && h('p', { class: 'muted' }, 'Plan your first firing.')]
  } },
  programmes: { label: 'Programmes', async render(state) {
    const d = await api('/firings')
    return [head('Programmes'), d.programmes.map((p) => h('div', { class: 'card stack' }, h('b', {}, `${p.name} · ${cash(p.rate)} a unit · ${hm(p.curve.at(-1)[0])}`), graph(p.curve), h('small', {}, p.segments.map((s) => `${s.rate}°C/h to ${s.to}°C${s.hold ? `, hold ${s.hold}m` : ''}`).join(' → ')))), state.me.role === 'owner' && h('div', { class: 'card' }, form([field('Name', input('name', { required: true })), field('Segments as rate,target,hold; …', input('segments', { required: true, placeholder: '80,600,0; 150,1060,10' })), field('Price per unit of shelf', input('rate', { type: 'number', step: '0.01', value: 1.5 }))], 'Add programme', async (v) => { await api('/programmes', 'POST', { ...v, rate: toCents(v.rate) }); await state.show() }))]
  } },
  members: { label: 'Members', async render(state) {
    const rows = await api('/members')
    return [head('Members'), table(['Name', 'Owing', '', ''], rows.map((m) => tr([m.name, cash(m.owing), h('a', { href: '/?member=' + m.token, target: '_blank' }, 'Their page'), state.me.role === 'owner' && m.owing > 0 && h('button', { onclick: guard(async () => { if (!confirm(`Mark ${cash(m.owing)} paid by ${m.name}?`)) return; await api(`/members/${m.id}/settle`, 'POST', {}); await state.show() }) }, 'Settle')])), 'No members.'), h('div', { class: 'card' }, form([field('Name', input('name', { required: true }))], 'Add member', async (v) => { await api('/members', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Studio'), form([field('Name', input('studio', { value: s.studio, required: true })), field('Shelves in the kiln', input('shelves', { type: 'number', value: s.shelves })), field('Units a shelf', input('perShelf', { type: 'number', value: s.perShelf })), field('Safe to open at or below, °C', input('safeTemp', { type: 'number', value: s.safeTemp })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function memberPage(token) {
  const m = await api('/public/member/' + token)
  currency = m.currency
  const owing = m.pieces.filter((p) => !p.billed && p.stage === 'unloaded').reduce((n, p) => n + p.cost, 0)
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, m.studio), h('h1', {}, m.name), h('p', {}, `Owing: ${cash(owing)}`), table(['Date', 'Piece', 'Programme', 'Status', 'Cost'], m.pieces.map((p) => tr([p.date, p.what + (p.result ? ' — ' + p.result : ''), p.programme, badge(p.stage === 'unloaded' ? 'ready to collect' : p.stage, tone[p.stage]), cash(p.cost)])), 'Nothing in the kiln yet.')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Kilnlog', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.studio, ...s } } })
guard(() => (q.has('member') ? memberPage(q.get('member')) : app.show()))()
