import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const TINT = { Natural: '#d9b47c', 'Light oak': '#c99c5e', 'Medium oak': '#a8743c', Walnut: '#6a4327', Smoked: '#4a372c', Whitewash: '#e8dcc8' }
const boards = () => h('div', { class: 'boards', 'aria-hidden': 'true' }, Object.values(TINT).map((c, i) => h('i', { style: `--c:${c};--i:${i}` })))

async function site() {
  const s = await api('/public/firm')
  const out = h('p', { class: 'figure', 'aria-live': 'polite' })
  const list = h('div', { class: 'stack' })
  const add = () => { const n = list.children.length + 1; list.append(h('div', { class: 'row room' }, field(`Room ${n}`, input(`name${n}`, { placeholder: 'Lounge' })), field('Width m', input(`w${n}`, { type: 'number', step: '0.1', min: 0.5, required: true })), field('Length m', input(`l${n}`, { type: 'number', step: '0.1', min: 0.5, required: true })))) }
  const rooms = (v) => Array.from(list.children, (_, i) => ({ name: v[`name${i + 1}`], w: v[`w${i + 1}`], l: v[`l${i + 1}`] }))
  add()
  const quote = form([field('Work', select('work', Object.keys(s.work).map((k) => [k, k]))), list, h('button', { type: 'button', class: 'ghost', onclick: add }, 'Add a room'), field('Finish', select('finish', s.finishes.map((k) => [k, k]))), field('Address', input('address', { required: true })), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Ask for a measure', async (v) => { const r = await api('/public/jobs', 'POST', { ...v, rooms: rooms(v) }); location.href = `/?floor=${r.token}` })
  quote.addEventListener('input', () => { const v = Object.fromEntries(new FormData(quote)); const list2 = rooms(v).filter((r) => r.w > 0 && r.l > 0); if (!list2.length) { out.textContent = ''; return } const a = list2.reduce((n, r) => n + r.w * r.l, 0); out.textContent = `About ${money(Math.max(22000, Math.round(a * s.work[v.work] / 100) * 100), s.currency)} for ${a.toFixed(1)} m²` })
  const all = Object.keys(s.work)
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, s.firm), h('nav', {}, h('a', { href: '#work' }, 'Work'), h('a', { href: '#how' }, 'How'), h('a', { href: '#quote' }, 'Quote'))),
    h('main', {},
      h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'Floors sanded, dust kept out'), h('p', {}, 'Floor sanders with sealed extraction who leave sample stains on your own boards before choosing.'), h('a', { class: 'cta', href: '#quote' }, 'Get a quote')), boards()),
      h('section', { id: 'work' }, h('h2', {}, 'What we do'), h('div', { class: 'marquee' }, h('ul', { 'aria-label': 'Our work' }, [...all, ...all].map((w, i) => h('li', { 'aria-hidden': String(i >= all.length) }, `${w} · from £${s.work[w] / 100}/m²`))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Measure and test', 'Fixed quote', 'Walk on it in two days'].map((x) => h('li', {}, x)))),
      h('section', { id: 'quote', class: 'card' }, h('h2', {}, 'Guide price'), out, quote),
      h('footer', {}, h('a', { href: '/?admin' }, 'Crew sign-in')))))
}

async function floorPage(token, given) {
  const j = given ?? await api('/public/floor/' + token)
  const post = async (body) => floorPage(token, await api('/public/floor/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, j.firm), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, j.work), badge({ asked: 'to be measured', measured: 'measured', quoted: 'quote ready', accepted: 'accepted', booked: 'booked', done: 'finished', dropped: 'closed' }[j.state], j.state === 'dropped' ? 'bad' : 'good')), h('p', {}, `${j.address} · ${j.area} m² · ${j.finish}`), j.tooDamp && h('p', { class: 'warn' }, `Your floor read ${j.damp}% moisture. It needs to dry before we sand.`), h('p', { class: 'figure' }, j.price ? money(j.price, j.currency) : `about ${money(j.guide, j.currency)}`), j.price && h('p', {}, `Fixed price · ${j.days} working day${j.days > 1 ? 's' : ''}`), j.start && h('p', {}, `Start ${day(j.start)} · walk on it ${day(j.walk)} · furniture back ${day(j.furniture)}`), j.stain && h('p', {}, `Colour: ${j.stain}`)),
    j.state === 'quoted' && h('div', { class: 'card stack' }, h('h2', {}, 'Pick your sample'), h('div', { class: 'row' }, j.stains.map((s) => h('button', { class: 'swatch', style: `--c:${TINT[s]}`, onclick: guard(async () => { if (confirm(`Accept the quote with ${s}?`)) await post({ what: 'accept', stain: s }) }) }, s))), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Turn down the quote?')) await post({ what: 'decline' }) }) }, 'No thanks')), h('p', { class: 'muted' }, `Ring ${j.phone}`)))
}

function card(j, state, d) {
  const post = async (body) => { await api(`/jobs/${j.id}`, 'POST', body); await state.show() }
  const boxes = d.stains.map((s) => [s, h('input', { type: 'checkbox', checked: j.stains.includes(s) })])
  return h('details', { class: 'card', open: state.open === j.id, ontoggle: (e) => { if (e.target.open) state.open = j.id } }, h('summary', {}, `${j.name} · ${j.address} · ${j.work} `, badge(j.state, j.state === 'done' ? 'good' : 'warn'), j.damp > 12 ? badge('damp', 'bad') : null), h('p', { class: 'muted' }, `${j.phone} · ${j.email} · ${j.area} m² · ${j.finish} · guide ${money(j.guide, d.currency)}${j.price ? ` · quoted ${money(j.price, d.currency)}` : ''}${j.stain ? ` · ${j.stain}` : ''}${j.start ? ` · starts ${day(j.start)}` : ''}`), h('p', {}, j.rooms.map((r) => `${r.name} ${r.w}×${r.l}`).join(', ')),
    ['asked', 'measured'].includes(j.state) && form([field('Moisture reading %', input('damp', { type: 'number', step: '0.1', value: j.damp ?? '', required: true }))], 'Save reading', (v) => post({ what: 'measure', ...v })),
    ['measured', 'quoted'].includes(j.state) && form([h('div', { class: 'row' }, field('Fixed price', input('price', { type: 'number', step: '0.01', value: (j.price ?? j.guide) / 100 })), field('Working days', input('days', { type: 'number', min: 1, value: j.days ?? 2 }))), h('fieldset', {}, h('legend', {}, 'Samples left'), boxes.map(([s, b]) => h('label', { class: 'row' }, b, s)))], 'Send quote', (v) => post({ what: 'quote', price: toCents(v.price), days: v.days, stains: boxes.filter(([, b]) => b.checked).map(([s]) => s) })),
    ['accepted', 'booked'].includes(j.state) && form([field('Start date', input('date', { type: 'date', min: d.today, value: j.start ?? '', required: true }))], 'Book it', (v) => post({ what: 'start', ...v })),
    h('div', { class: 'row' }, j.state === 'booked' && h('button', { class: 'primary', onclick: guard(() => post({ what: 'done' })) }, 'Finished'), j.state !== 'done' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Drop this job?')) await post({ what: 'drop' }) }) }, 'Drop')))
}

const admin = () => shell({ root, appName: 'Ironwood Flooring', screens: {
  floors: { label: 'Floors', async render(state) { const d = await api('/van'); return [head('Floors'), d.jobs.map((j) => card(j, state, d)), !d.jobs.length && h('p', { class: 'muted' }, 'No floors yet.')] } },
  diary: { label: 'Diary', async render() { const d = await api('/van'); const list = d.jobs.filter((j) => j.start && j.state === 'booked'); return [head('Diary'), list.map((j) => h('div', { class: 'card row between' }, `${day(j.start)} · ${j.address} · ${j.days} days`, badge(j.stain))), !list.length && h('p', { class: 'muted' }, 'Nothing booked.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('floor')) guard(() => floorPage(q.get('floor')))()
else guard(site)()
