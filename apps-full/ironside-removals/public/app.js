import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const plus = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const van = () => h('div', { class: 'road', 'aria-hidden': 'true' }, h('div', { class: 'van' }, h('div', { class: 'box' }, 'IRONSIDE'), h('div', { class: 'cab' }), h('i'), h('i')), h('u'))
const contents = (list) => Object.entries(list).map(([n, c]) => `${c} × ${n}`).join(', ')

async function site() {
  const f = await api('/public/firm')
  const counts = Object.fromEntries(Object.keys(f.items).map((n) => [n, input('item', { type: 'number', min: 0, max: 300, value: 0, 'aria-label': n })]))
  const figure = h('p', { class: 'figure', 'aria-live': 'polite' }, 'Count what you have to see a price')
  const box = h('div', {})
  const gather = (v) => ({ ...v, lift: !!v.lift, packing: !!v.packing, items: Object.fromEntries(Object.entries(counts).map(([n, el]) => [n, el.value])) })
  const the = form([h('fieldset', {}, h('legend', {}, 'What are we moving?'), h('div', { class: 'inventory' }, Object.entries(counts).map(([n, el]) => h('label', {}, h('span', {}, n), el)))), h('div', { class: 'row two' }, field('Moving from', input('from', { required: true })), field('Moving to', input('to', { required: true }))), h('div', { class: 'row two' }, field('Miles between', input('miles', { type: 'number', min: 0, value: 5 })), field('Flights of stairs', input('floors', { type: 'number', min: 0, value: 0 }))), h('label', { class: 'row' }, input('lift', { type: 'checkbox' }), 'There is a lift'), h('label', { class: 'row' }, input('packing', { type: 'checkbox' }), 'Pack for me'), figure, field('Date', input('date', { type: 'date', min: plus(f.today, 2), required: true })), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Get my fixed quote', async (v) => { const r = await api('/public/moves', 'POST', gather(v)); location.href = `/?move=${r.token}` })
  the.addEventListener('change', guard(async () => { const v = Object.fromEntries(new FormData(the)); const e = await api('/public/estimate', 'POST', gather(v)); figure.textContent = e.volume ? `${money(e.price, f.currency)} · ${e.volume} m³ · ${e.crew} movers, ${e.vans} van${e.vans > 1 ? 's' : ''}` : 'Count what you have to see a price' }))
  box.append(the)
  const jobs = ['Studio flat', 'Two bed house', 'Family house', 'Office move', 'Single item', 'Packing service', 'Storage month', 'Piano move']
  swap(root, h('div', { class: 'site' },
    h('section', { class: 'stack-hero' }, h('p', { class: 'eyebrow' }, f.firm), h('h1', {}, 'Your sofa, unscratched'), h('p', {}, 'Uniformed movers with blankets for everything, who quote once and do not add stairs on the day.'), h('a', { class: 'cta', href: '#quote' }, 'Get a quote'), van()),
    h('section', { id: 'jobs' }, h('h2', {}, 'Jobs we take'), h('div', { class: 'marquee' }, h('div', {}, jobs.concat(jobs).map((j, i) => h('span', { 'aria-hidden': i >= jobs.length ? 'true' : 'false' }, j))))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['List what you have', 'Fixed quote', 'Two or more movers on the day'].map((x) => h('li', {}, x)))),
    h('section', { id: 'quote', class: 'card' }, h('h2', {}, 'Get a quote'), box),
    h('footer', {}, h('a', { href: '/?admin' }, 'Yard sign-in'), h('span', {}, f.phone)),
    h('nav', { class: 'dock', 'aria-label': 'Sections' }, h('a', { href: '#jobs' }, 'Jobs'), h('a', { href: '#how' }, 'How'), h('a', { href: '#quote' }, 'Quote'))))
}

async function movePage(token, given) {
  const m = given ?? await api('/public/move/' + token)
  const post = async (body) => movePage(token, await api('/public/move/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, m.firm), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, day(m.date)), badge(m.state, m.state === 'cancelled' ? 'bad' : m.state === 'quoted' ? 'warn' : 'good')), h('p', {}, `${m.from} → ${m.to}`), h('p', { class: 'muted' }, contents(m.list)), h('p', { class: 'figure' }, money(m.price, m.currency)), h('p', {}, `${m.crew} movers, ${m.vans} van(s). This price does not change unless the list does.`), m.state === 'quoted' && (m.free ? h('button', { class: 'primary', onclick: guard(() => post({ what: 'accept' })) }, 'Accept and book') : h('p', { class: 'error' }, `The vans are full that day. Ring ${m.phone}.`)), ['quoted', 'booked'].includes(m.state) && m.date > plus(m.today, 2) && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel the move?')) await post({ what: 'cancel' }) }) }, 'Cancel')),
    ['Collect', 'Deliver'].map((end) => { const notes = m.notes.filter((n) => n.end === end), sign = m.signs.find((s) => s.end === end); return notes.length > 0 && h('div', { class: 'card stack' }, h('h2', {}, `${end === 'Collect' ? 'Loading' : 'Unloading'} condition list`), notes.map((n) => h('p', {}, `${n.item}: ${n.condition}`)), sign ? h('p', { class: 'muted' }, `Signed by ${sign.name}`) : m.state === 'booked' && m.date <= m.today && form([field('Type your name to agree', input('name', { required: true }))], 'Sign', (v) => post({ what: 'sign', end, name: v.name }))) })))
}

const admin = () => shell({ root, appName: 'Ironside Removals', screens: {
  diary: { label: 'Diary', async render(state) {
    const d = await api('/yard')
    return [head('Diary'), d.moves.map((m) => h('details', { class: 'card stack', open: state.open === m.id, ontoggle: (e) => { if (e.target.open) state.open = m.id } }, h('summary', {}, `${day(m.date)} · ${m.name} · ${m.crew} movers, ${m.vans} van · ${money(m.price, d.currency)} `, badge(m.state, m.state === 'quoted' ? 'warn' : 'good')), h('p', {}, `${m.from} → ${m.to} · ${m.miles} miles · ${m.floors} flights${m.lift ? ' (lift)' : ''}${m.packing ? ' · packing' : ''}`), h('p', { class: 'muted' }, `${contents(m.list)} · ${m.volume} m³ · ${m.phone}`), m.notes.map((n) => h('p', {}, `${n.end}: ${n.item}, ${n.condition} (${n.by_})`)), m.state === 'booked' && form([h('div', { class: 'row' }, field('End', select('end', [['Collect', 'Loading'], ['Deliver', 'Unloading']])), field('Item', input('item', { required: true })), field('Condition', input('condition', { required: true, placeholder: 'Scratch on left arm' })))], 'Add note', async (v) => { await api(`/moves/${m.id}/note`, 'POST', v); await state.show() }), m.state === 'booked' && m.date <= d.today && h('button', { class: 'primary', onclick: guard(async () => { await api(`/moves/${m.id}/finish`, 'POST', {}); await state.show() }) }, `Finish (${m.signs.length}/2 signed)`))), !d.moves.length && h('p', { class: 'muted' }, 'No moves yet.')]
  } },
  rates: { label: 'Rates', owner: true, async render(state) {
    const d = await api('/yard')
    return [head('Rates'), h('div', { class: 'card' }, form([field('Vans', input('vans', { type: 'number', value: d.vans })), field('Per van', input('base', { type: 'number', value: d.rates.base / 100 })), field('Per cubic metre', input('metre', { type: 'number', value: d.rates.metre / 100 })), field('Per mile per van', input('mile', { type: 'number', step: '0.01', value: d.rates.mile / 100 }))], 'Save rates', async (v) => { await api('/settings', 'PATCH', { vans: String(v.vans), base: String(toCents(v.base)), metre: String(toCents(v.metre)), mile: String(toCents(v.mile)) }); await state.show() }))]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('move')) guard(() => movePage(q.get('move')))()
else guard(site)()
