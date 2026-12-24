import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const pipe = () => h('div', { class: 'pipe', 'aria-hidden': 'true' }, h('i'), h('b'), h('u'))
const area = (name, label) => h('textarea', { name, rows: 3, 'aria-label': label, required: true })

async function site() {
  const f = await api('/public/firm')
  const work = select('work', f.work.map((w) => [w, w]))
  swap(root, h('div', { class: 'site' },
    h('aside', {}, h('strong', {}, f.firm), h('a', { href: '#work' }, 'Work'), h('a', { href: '#how' }, 'How'), h('a', { href: '#ask' }, 'Request'), h('span', {}, f.phone)),
    h('main', {},
      h('section', { class: 'giant' }, h('h1', {}, 'Hot water back today if we can'), h('p', {}, 'Three generations of plumbers with stocked vans and a rule that the price is agreed before the spanner.'), h('a', { class: 'cta', href: '#ask' }, 'Request a plumber'), pipe()),
      h('section', { id: 'work' }, h('h2', {}, 'What we fix'), h('div', { class: 'tilts' }, f.work.map((w) => h('button', { class: 'tilt', onclick: () => { work.value = w; document.getElementById('ask').scrollIntoView({ behavior: 'smooth' }) } }, w)))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Tell us the problem', 'We give an arrival window', 'Price agreed before work'].map((x) => h('li', {}, x)))),
      h('section', { id: 'ask', class: 'card' }, h('h2', {}, 'Request a plumber'), h('p', { class: 'muted' }, `Water coming through the ceiling or a smell of gas: ring first. ${f.phone}`), form([field('Job', work), field('How soon', select('urgency', f.urgency.map((u) => [u, u]), 'This week')), field('What is happening?', area('problem', 'What is happening?')), field('Address', input('address', { required: true })), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Send request', async (v) => { const r = await api('/public/jobs', 'POST', v); location.href = `/?job=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Team sign-in')))))
}

async function jobPage(token, given) {
  const j = given ?? await api('/public/job/' + token)
  const post = async (body) => jobPage(token, await api('/public/job/' + token, 'POST', body))
  const label = { asked: 'finding a window', booked: 'window booked', priced: 'price to agree', working: 'work under way', done: 'finished', cancelled: 'cancelled' }[j.state]
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, j.firm), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, j.work), badge(label, j.state === 'priced' ? 'warn' : j.state === 'cancelled' ? 'bad' : 'good')), h('p', {}, j.address), j.date && h('p', {}, `${j.plumber} · ${day(j.date)} · ${j.slot}`), j.price && [h('p', {}, j.detail), h('p', { class: 'figure' }, money(j.price, j.currency))], j.state === 'priced' && j.agreed && h('p', { class: 'muted' }, `You agreed ${money(j.agreed, j.currency)} before. This is a new price for more work.`), j.state === 'priced' && h('button', { class: 'primary', onclick: guard(() => post({ what: 'agree', price: j.price })) }, 'Agree this price'), j.state === 'done' && h('p', {}, j.paid ? 'Paid, thank you.' : 'To pay.'), ['asked', 'booked', 'priced'].includes(j.state) && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this job?')) await post({ what: 'cancel' }) }) }, 'Cancel')), h('p', { class: 'muted' }, `Ring ${j.call}.`)))
}

function card(j, state, d) {
  const post = async (body) => { await api(`/jobs/${j.id}`, 'POST', body); await state.show() }
  return h('details', { class: 'card', open: state.open === j.id, ontoggle: (e) => { if (e.target.open) state.open = j.id } }, h('summary', {}, `${j.work} · ${j.address} `, badge(j.urgency, j.urgency === 'Emergency' ? 'bad' : ''), ' ', badge(j.state, j.state === 'working' ? 'good' : 'warn')), h('p', {}, j.problem), h('p', { class: 'muted' }, `${j.name} · ${j.phone}`),
    ['asked', 'booked', 'priced'].includes(j.state) && form([h('div', { class: 'row' }, field('Plumber', select('plumber', d.plumbers.map((p) => [p.id, `${p.name}${p.gas ? ' (gas)' : ''}`]), j.plumber ?? d.plumbers[0].id)), field('Day', input('date', { type: 'date', min: d.today, value: j.date ?? d.today })), field('Window', select('slot', d.slots.map((s) => [s, s]), j.slot ?? d.slots[0])))], 'Send window', (v) => post({ what: 'window', ...v })),
    ['booked', 'priced', 'working'].includes(j.state) && form([h('div', { class: 'row' }, field('Price', input('price', { type: 'number', step: '0.01', value: j.price ? j.price / 100 : '', required: true })), field('What it covers', input('detail', { value: j.detail, required: true })))], j.state === 'working' ? 'Send new price' : 'Send price', (v) => post({ what: 'price', price: toCents(v.price), detail: v.detail })),
    j.state === 'working' && h('button', { class: 'primary', onclick: guard(() => post({ what: 'done' })) }, `Finished at ${money(j.agreed, d.currency)}`), j.state === 'done' && h('button', { class: 'primary', onclick: guard(() => post({ what: 'paid' })) }, `Paid ${money(j.agreed, d.currency)}`), j.state !== 'done' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this job?')) await post({ what: 'cancel' }) }) }, 'Cancel job'))
}

const admin = () => shell({ root, appName: 'Harrow and Sons Plumbing', screens: {
  queue: { label: 'Queue', async render(state) { const d = await api('/dispatch'); return [head('Queue'), d.jobs.map((j) => card(j, state, d)), !d.jobs.length && h('p', { class: 'muted' }, 'Nothing open.')] } },
  rounds: { label: 'Rounds', async render() { const d = await api('/dispatch'); return [head('Rounds'), d.plumbers.map((p) => { const list = d.jobs.filter((j) => j.plumber === p.id && j.date && j.state !== 'done').sort((a, b) => (a.date + a.slot).localeCompare(b.date + b.slot)); return h('div', { class: 'card' }, h('h2', {}, p.name), list.map((j) => h('p', {}, `${day(j.date)} ${j.slot} · ${j.work} · ${j.address}`)), !list.length && h('p', { class: 'muted' }, 'Free.')) }), h('p', {}, `Taken so far: ${money(d.takings, d.currency)}`)] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), h('div', { class: 'card' }, h('h2', {}, 'Add a plumber'), form([field('Name', input('name', { required: true })), h('label', { class: 'row' }, input('gas', { type: 'checkbox' }), 'May do gas work')], 'Add', async (v) => { await api('/plumbers', 'POST', { name: v.name, gas: !!v.gas }); await state.show() })), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('job')) guard(() => jobPage(q.get('job')))()
else guard(site)()
