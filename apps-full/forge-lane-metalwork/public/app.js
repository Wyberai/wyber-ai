import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const STATE = { asked: 'enquiry', visit: 'site visit', drawing: 'drawing', approved: 'approved', forging: 'in the fire', galvanising: 'galvanising', ready: 'ready to hang', hung: 'hung', dropped: 'dropped' }
// Draws the gate from its own figures.
const gate = (bars, top) => { const d = h('div', { class: 'gate' }); const n = Math.max(2, Math.min(bars || 9, 30)); const y = (x) => top === 'Flat' ? 30 : 30 + (top === 'Arched' ? -1 : 1) * 22 * Math.sin(Math.PI * (x - 10) / 280); d.innerHTML = `<svg viewBox="0 0 300 180" role="img" aria-label="${top} top, ${n} bars"><path d="M10 ${y(10)}Q150 ${top === 'Flat' ? 30 : top === 'Arched' ? -14 : 74} 290 30M10 150H290M10 20V170M290 20V170"/>` + Array.from({ length: n }, (_, i) => { const x = 10 + 280 * (i + 1) / (n + 1); return `<path style="--i:${i}" d="M${x} ${y(x)}V150"/>` }).join('') + '</svg>'; return d }

async function site() {
  const s = await api('/public/forge')
  swap(root, h('div', { class: 'site' },
    h('main', {},
      h('section', { class: 'hero' }, h('div', {}, h('h1', {}, 'Gates that close properly for decades'), h('p', {}, 'A blacksmith working hot iron, with drawings you approve and galvanising where weather asks for it.'), h('a', { class: 'cta', href: '#ask' }, 'Commission a piece')), h('div', { class: 'mosaic' }, gate(11, 'Arched'), gate(7, 'Flat'), gate(5, 'Dipped'), h('i', { 'aria-hidden': 'true' }))),
      h('section', { id: 'make' }, h('h2', {}, 'We forge'), h('div', { class: 'grid' }, s.pieces.map((p) => h('a', { class: 'tile', href: '#ask' }, p)))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Site visit', 'Drawing and sample', 'Forged and hung'].map((x) => h('li', {}, x)))),
      h('section', { id: 'ask', class: 'card' }, h('h2', {}, 'Tell us about the piece'), form([field('Piece', select('piece', s.pieces.map((p) => [p, p]))), h('label', { class: 'row' }, input('outdoor', { type: 'checkbox' }), 'It will live outdoors'), field('What you have in mind', h('textarea', { name: 'idea', rows: 4, required: true })), field('Your name', input('name', { required: true })), field('Address', input('address', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Ask for a visit', async (v) => { const r = await api('/public/commissions', 'POST', { ...v, outdoor: !!v.outdoor }); location.href = `/?piece=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Forge sign-in'))),
    h('aside', {}, h('strong', {}, s.forge), h('a', { href: '#make' }, 'We forge'), h('a', { href: '#how' }, 'How'), h('a', { href: '#ask' }, 'Commission'), h('a', { href: `tel:${s.phone}` }, s.phone))))
}

async function piecePage(token, given) {
  const p = given ?? await api('/public/piece/' + token)
  const post = async (body) => piecePage(token, await api('/public/piece/' + token, 'POST', body))
  const last = p.drawings.at(-1)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, p.forge), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, p.piece), badge(STATE[p.state], p.state === 'dropped' ? 'bad' : 'good')), h('p', {}, p.address), p.state === 'visit' && h('p', {}, `We visit on ${day(p.visit)}`), p.width && h('p', {}, `${p.width} × ${p.height} cm${p.galvanise ? ' · galvanised' : ''}`), p.price && h('p', { class: 'figure' }, money(p.price, p.currency)), p.paid > 0 && h('p', {}, `Paid ${money(p.paid, p.currency)}`), p.state === 'approved' && h('p', {}, 'Half now lets us buy the iron.'), p.hang && p.state === 'ready' && h('p', {}, `Hanging on ${day(p.hang)}`)),
    last && h('div', { class: 'card stack' }, h('h2', {}, `Drawing ${last.rev}`), gate(last.bars, last.top), h('p', {}, last.note), last.gap !== null && h('p', { class: 'muted' }, `${last.bars} bars, ${last.gap} mm apart`),
      p.state === 'drawing' && !last.verdict ? [h('button', { class: 'primary', onclick: guard(async () => { if (confirm('Approve this drawing? We forge exactly this.')) await post({ what: 'approve', rev: last.rev }) }) }, `Approve drawing ${last.rev}`), form([field('Or tell us what to change', input('comment', { required: true }))], 'Ask for a change', (v) => post({ what: 'change', ...v }))] : last.comment && h('p', {}, `You asked: ${last.comment}`)),
    h('p', { class: 'muted' }, `Questions: ${p.phone}`)))
}

function card(j, state, d) {
  const post = async (body) => { await api(`/commissions/${j.id}`, 'POST', body); await state.show() }
  const last = j.drawings.at(-1)
  return h('details', { class: 'card', open: state.open === j.id, ontoggle: (e) => { if (e.target.open) state.open = j.id } }, h('summary', {}, `${j.name} · ${j.piece} `, badge(STATE[j.state], 'warn'), last?.verdict === 'changes' && j.state === 'drawing' ? badge('change asked', 'bad') : null), h('p', { class: 'muted' }, `${j.address} · ${j.phone} · ${j.email}${j.visit ? ` · visit ${j.visit}` : ''}`), h('p', {}, j.idea), last?.comment && h('p', { class: 'error' }, last.comment), j.price && h('p', {}, `${money(j.price, d.currency)} · paid ${money(j.paid, d.currency)}`),
    ['asked', 'visit'].includes(j.state) && form([field('Visit date', input('date', { type: 'date', min: d.today, value: j.visit ?? d.today }))], 'Book visit', (v) => post({ what: 'visit', ...v })),
    ['visit', 'drawing'].includes(j.state) && form([h('div', { class: 'row' }, field('Width cm', input('width', { type: 'number', value: j.width ?? '', required: true })), field('Height cm', input('height', { type: 'number', value: j.height ?? '', required: true })), field('Bars', input('bars', { type: 'number', value: last?.bars ?? 0 }))), h('div', { class: 'row' }, field('Top', select('top', d.tops.map((t) => [t, t]), last?.top ?? 'Flat')), field('Price', input('price', { type: 'number', step: '0.01', value: j.price ? j.price / 100 : '', required: true }))), field('What the drawing shows', input('note', { required: true })), h('label', { class: 'row' }, input('galvanise', { type: 'checkbox' }), 'Galvanise (always for outdoor pieces)')], 'Send drawing', (v) => post({ what: 'drawing', ...v, galvanise: !!v.galvanise, price: toCents(v.price) })),
    j.price && !['drawing', 'visit', 'asked'].includes(j.state) && j.paid < j.price && form([field('Payment received', input('amount', { type: 'number', step: '0.01', required: true }))], 'Record payment', (v) => post({ what: 'payment', amount: toCents(v.amount) })),
    ['approved', 'forging', 'galvanising', 'ready'].includes(j.state) && form([(j.state === 'galvanising' || j.state === 'forging' && !j.galvanise) && field('Hanging date', input('hang', { type: 'date', min: d.today, required: true }))], 'Move on', (v) => post({ what: 'next', ...v })),
    !j.paid && j.state !== 'hung' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Drop this job?')) await post({ what: 'drop' }) }) }, 'Drop'))
}

const admin = () => shell({ root, appName: 'Forge Lane Metalwork', screens: {
  jobs: { label: 'Jobs', async render(state) { const d = await api('/forge'); return [head('Jobs'), d.jobs.map((j) => card(j, state, d)), !d.jobs.length && h('p', { class: 'muted' }, 'No commissions yet.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('piece')) guard(() => piecePage(q.get('piece')))()
else guard(site)()
