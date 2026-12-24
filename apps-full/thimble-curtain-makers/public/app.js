import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d.slice(0, 10) + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long' })
const STEP = { measure: 'to measure', quoted: 'quoted', accepted: 'deposit due', cutting: 'cutting', sewing: 'sewing', ready: 'made', fitted: 'hung', dropped: 'closed' }

async function site() {
  const s = await api('/public/workroom')
  const times = h('div', { 'aria-live': 'polite' })
  const look = async ({ date }) => {
    const free = await api('/public/slots?date=' + date)
    swap(times, free.length ? h('div', { class: 'card stack' }, h('h3', {}, day(date)), form([field('Time', select('slot', free.map((x) => [x, x]))), field('What are we measuring for?', h('textarea', { name: 'wants', rows: 3, required: true })), field('Your name', input('name', { required: true })), field('Address', input('address', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Book the measure', async (v) => { const r = await api('/public/measures', 'POST', { ...v, date }); location.href = `/?job=${r.token}` })) : h('p', {}, 'Nothing free that day.'))
  }
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, s.workroom), h('nav', {}, h('a', { href: '#make' }, 'We make'), h('a', { href: '#how' }, 'How'), h('a', { href: '#measure' }, 'Measure'))),
    h('main', {},
      h('section', { class: 'giant' }, h('h1', {}, 'Lined, weighted and hung'), h('div', { class: 'drapes', 'aria-hidden': 'true' }, h('i'), h('i')), h('p', {}, 'A workroom that measures every window itself, so the hem lands where it should.'), h('a', { class: 'cta', href: '#measure' }, 'Book a measure')),
      h('section', { id: 'make' }, h('h2', {}, 'We make'), h('div', { class: 'marquee' }, h('ul', {}, [...s.styles, ...s.styles].map((n, i) => h('li', { 'aria-hidden': String(i >= s.styles.length) }, n))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Home measure', 'Fabric samples', 'Made and fitted'].map((x) => h('li', {}, x)))),
      h('section', { id: 'measure', class: 'card' }, h('h2', {}, 'Choose a day'), form([field('Date', input('date', { type: 'date', min: s.today, required: true }))], 'Show times', look), times),
      h('footer', {}, `Ring ${s.phone} · `, h('a', { href: '/?admin' }, 'Workroom sign-in')))))
}

const line = (w, currency) => h('div', { class: 'window' }, h('strong', {}, `${w.room} · ${w.style}`), h('p', { class: 'muted' }, `${w.width} × ${w.drop ?? w.drop_} cm${w.fabric ? ` · ${w.fabric}` : ''}`), w.metres ? h('p', {}, `${w.widths} width${w.widths > 1 ? 's' : ''} × ${w.cut} cm cut = ${w.metres} m`) : null, h('b', {}, money(w.total, currency)))

async function jobPage(token, given) {
  const j = given ?? await api('/public/job/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, j.workroom), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, j.ref), badge(STEP[j.state], j.state === 'dropped' ? 'bad' : 'good')), h('p', {}, j.address), h('p', {}, `Measure ${day(j.date)} at ${j.slot}`), j.fit && h('p', {}, `Fitting ${day(j.fit)}`)),
    j.quote && h('div', { class: 'card stack' }, h('h2', {}, 'Your quote'), j.windows.map((w) => line(w, j.currency)), h('p', { class: 'figure' }, money(j.quote, j.currency)), h('p', { class: 'muted' }, j.paid ? `Paid ${money(j.paid, j.currency)}` : 'Half now, half when hung'), j.state === 'quoted' && h('button', { class: 'primary', onclick: guard(async () => jobPage(token, await api(`/public/job/${token}/accept`, 'POST', {}))) }, 'Accept the quote')), h('p', { class: 'muted' }, `Ring ${j.phone}`)))
}

function card(o, state, d) {
  const post = async (body) => { await api(`/orders/${o.id}`, 'POST', body); await state.show() }
  const measuring = ['measure', 'quoted'].includes(o.state)
  return h('details', { class: 'card', open: state.open === o.id, ontoggle: (e) => { if (e.target.open) state.open = o.id } }, h('summary', {}, `${o.ref} · ${o.name} · ${day(o.measure_date)} ${o.slot} `, badge(STEP[o.state], o.state === 'fitted' ? 'good' : 'warn')), h('p', { class: 'muted' }, `${o.address} · ${o.phone} · ${o.email}${o.quote ? ` · ${money(o.quote, d.currency)}, paid ${money(o.paid, d.currency)}` : ''}${o.fit ? ` · fit ${day(o.fit)}` : ''}`), h('p', {}, o.wants),
    o.windows.map((w) => h('div', {}, line(w, d.currency), measuring && h('button', { class: 'ghost', 'aria-label': `Remove ${w.room}`, onclick: guard(() => post({ what: 'unwindow', window: w.id })) }, 'Remove'))),
    measuring && form([h('div', { class: 'row' }, field('Window', input('room', { required: true })), field('Style', select('style', d.styles.map((x) => [x, x])))), h('div', { class: 'row' }, field('Width cm', input('width', { type: 'number', required: true })), field('Drop cm', input('drop', { type: 'number', required: true }))), h('div', { class: 'row' }, field('Fabric', input('fabric')), field('Fabric width cm', input('fabric_width', { type: 'number', value: 137 })), field('Repeat cm', input('repeat', { type: 'number', value: 0 })), field('Price per metre', input('per_metre', { type: 'number', step: '0.01', value: 0 })))], 'Add window', (v) => post({ what: 'window', ...v, per_metre: toCents(v.per_metre || 0) })),
    o.state === 'measure' && o.windows.length > 0 && h('button', { class: 'primary', onclick: guard(() => post({ what: 'quote' })) }, `Send quote ${money(o.working, d.currency)}`),
    o.quote && !['measure', 'fitted'].includes(o.state) && o.paid < o.quote ? form([field('Payment received', input('amount', { type: 'number', step: '0.01', required: true }))], 'Record payment', (v) => post({ what: 'payment', amount: toCents(v.amount) })) : null,
    ['cutting', 'sewing'].includes(o.state) && h('button', { class: 'primary', onclick: guard(() => post({ what: 'advance' })) }, o.state === 'cutting' ? 'Cut, on to sewing' : 'Sewn and ready'),
    o.state === 'ready' && [form([field('Fitting date', input('date', { type: 'date', min: d.today, value: o.fit ?? d.today }))], 'Set fitting', (v) => post({ what: 'fit', ...v })), o.fit && o.fit <= d.today && h('button', { class: 'primary', onclick: guard(() => post({ what: 'fitted' })) }, 'Hung')],
    !o.paid && o.state !== 'fitted' ? h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Close this job?')) await post({ what: 'drop' }) }) }, 'Close') : null)
}

const admin = () => shell({ root, appName: 'Thimble Curtain Makers', screens: {
  jobs: { label: 'Jobs', async render(state) { const d = await api('/workroom'); return [head('Jobs'), d.orders.map((o) => card(o, state, d)), !d.orders.length && h('p', { class: 'muted' }, 'No jobs yet.')] } },
  cutting: { label: 'Cutting list', async render() { const d = await api('/workroom'); const list = d.orders.filter((o) => o.state === 'cutting').flatMap((o) => o.windows.filter((w) => w.metres).map((w) => ({ ...w, ref: o.ref }))); return [head('Cutting list'), list.map((w) => h('div', { class: 'card row between' }, `${w.ref} · ${w.room} · ${w.fabric || 'fabric'} · ${w.widths} × ${w.cut} cm`, badge(`${w.metres} m`, 'good'))), !list.length && h('p', { class: 'muted' }, 'Nothing to cut.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('job')) guard(() => jobPage(q.get('job')))()
else guard(site)()
