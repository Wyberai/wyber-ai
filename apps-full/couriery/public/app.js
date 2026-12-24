import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, when, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
const bookingFields = () => [field('Collect from', input('pickup', { required: true })), field('Deliver to', input('dropoff', { required: true })), h('div', { class: 'row' }, field('Your name', input('contact', { required: true })), field('Email', input('email', { type: 'email', required: true }))), h('div', { class: 'row' }, field('Zones crossed', input('zones', { type: 'number', value: 1, min: 1, max: 10 })), field('Weight, kg', input('kg', { type: 'number', step: '0.1', value: 1 })), field('Urgent (90 min)', input('urgent', { type: 'checkbox' })))]
const asRun = (v) => ({ ...v, zones: Number(v.zones), grams: Math.max(1, Math.round(Number(v.kg) * 1000)), urgent: v.urgent === true || v.urgent === 'on' })

async function openRun(state, n, riders) {
  const j = await api('/runs/' + n)
  const act = guard(async (what, body = {}) => { await api(`/runs/${n}/${what}`, 'POST', body); d.close(); await state.show() })
  const d = dialog(`Run ${j.n}`, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(j.stage, j.stage === 'delivered' ? 'good' : 'warn'), j.urgent ? badge('urgent', 'bad') : null, j.late && badge('late', 'bad')), h('p', {}, `${j.pickup} → ${j.dropoff}`), h('p', {}, `${j.contact} · ${j.grams / 1000} kg · ${cash(j.price)} · due ${clock(j.due)}`), h('a', { href: '/?track=' + j.token, target: '_blank' }, 'Sender’s tracking page'),
    ['booked', 'assigned'].includes(j.stage) && form([field('Rider', select('rider', riders.map((r) => [r.id, `${r.name} · ${r.vehicle} (${r.load / 1000}/${r.capacity / 1000} kg)`]), j.rider ?? riders[0]?.id))], 'Assign', (v) => act('assign', v)),
    h('div', { class: 'row' }, j.stage === 'assigned' && h('button', { onclick: () => act('collect') }, 'Collected'), j.stage === 'assigned' && h('button', { onclick: () => act('unassign') }, 'Take back'), ['booked', 'assigned'].includes(j.stage) && h('button', { onclick: () => act('cancel') }, 'Cancel')),
    j.stage === 'collected' && form([field('Received by', input('received', { required: true }))], 'Delivered', (v) => act('deliver', v)),
    h('ul', {}, j.events.map((e) => h('li', {}, `${when(e.at)} · ${e.what}`)))))
}

const screens = {
  board: { label: 'Board', async render(state) {
    const b = await api('/board')
    const ticket = (j) => h('button', { class: `ticket${j.urgent ? ' urgent' : ''}${j.late ? ' late' : ''}`, onclick: guard(() => openRun(state, j.n, b.riders)) }, h('b', {}, `#${j.n}`), h('span', {}, j.pickup), h('span', {}, '↓ ' + j.dropoff), h('small', {}, `${j.stage} · due ${clock(j.due)}${j.late ? ' · LATE' : ''}`))
    const add = () => { const d = dialog('New run', form(bookingFields(), 'Book', async (v) => { const r = await api('/runs', 'POST', asRun(v)); toast(`Run ${r.number} · ${cash(r.price)}`); d.close(); await state.show() })) }
    const lane = (title, list, extra) => h('section', { class: 'lane' }, h('h2', {}, title), extra, list.map(ticket), !list.length && h('p', { class: 'muted' }, 'Clear'))
    return [head('Board', h('a', { href: '/?book', target: '_blank' }, 'Booking page'), h('button', { class: 'primary', onclick: add }, 'New run')), h('div', { class: 'stats' }, stat('Delivered today', b.today.delivered), stat('Value', cash(b.today.value)), stat('On time', b.today.onTime == null ? '—' : b.today.onTime + '%')), h('div', { class: 'lanes' }, lane('Unassigned', b.open.filter((j) => !j.rider)), b.riders.map((r) => lane(r.name, b.open.filter((j) => j.rider === r.id), h('a', { href: '/?rider=' + r.token, target: '_blank' }, `${r.vehicle} · rider view`)))), h('h2', {}, 'Finished'), table(['Run', 'To', 'Stage', 'Received by', 'Price'], b.done.map((j) => tr([j.n, j.dropoff, j.stage, j.received ?? '—', cash(j.price)], guard(() => openRun(state, j.n, b.riders)))), 'Nothing yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    const { riders } = await api('/board')
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company and prices (cents)'), form([field('Name', input('company', { value: s.company, required: true })), field('First zone', input('base', { type: 'number', value: s.base })), field('Each further zone', input('perZone', { type: 'number', value: s.perZone })), field('Each kg over 2', input('perKg', { type: 'number', value: s.perKg })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }), h('h3', {}, 'Riders'), riders.map((r) => h('div', { class: 'row' }, h('span', {}, `${r.name} · ${r.vehicle}`), h('button', { onclick: guard(async () => { if (!confirm(`Remove ${r.name}?`)) return; await api(`/riders/${r.id}/remove`, 'POST', {}); await state.show() }) }, 'Remove'))), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Vehicle', input('vehicle', { value: 'Bike' })), field('Carries, kg', input('kg', { type: 'number', value: 15 })))], 'Add rider', async (v) => { await api('/riders', 'POST', { name: v.name, vehicle: v.vehicle, capacity: Math.round(Number(v.kg) * 1000) }); await state.show() })), await adminCards(state.show))]
  } },
}

async function riderPage(token, given) {
  const r = given ?? await api('/public/rider/' + token)
  const act = guard(async (run, action, extra = {}) => { await riderPage(token, await api('/public/rider/' + token, 'POST', { run, action, ...extra })) })
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, r.name), r.runs.map((j) => h('article', { class: 'card stack' + (j.urgent ? ' urgent' : '') }, h('b', {}, `#${j.n} · due ${clock(j.due)}`), h('p', {}, 'From: ' + j.pickup), h('p', {}, 'To: ' + j.dropoff), h('p', {}, j.contact), h('a', { href: 'https://maps.google.com/?q=' + encodeURIComponent(j.stage === 'assigned' ? j.pickup : j.dropoff), target: '_blank', rel: 'noreferrer' }, 'Open in maps'), j.stage === 'assigned' ? h('button', { class: 'primary big', onclick: () => act(j.n, 'collect') }, 'Collected') : [form([field('Received by', input('received', { required: true }))], 'Delivered', (v) => act(j.n, 'deliver', v)), h('button', { onclick: () => { const reason = prompt('Why could it not be delivered?'); if (reason) act(j.n, 'fail', { reason }) } }, 'Could not deliver')])), !r.runs.length && h('p', {}, 'No runs right now.'), h('button', { onclick: guard(() => riderPage(token)) }, 'Refresh')))
}
async function bookPage() {
  const c = await api('/public/company')
  currency = c.currency
  swap(root, h('div', { class: 'page card stack' }, h('h1', {}, c.company), form(bookingFields(), 'Book a collection', async (v) => { const r = await api('/public/book', 'POST', asRun(v)); location.search = '?track=' + r.token })))
}
async function trackPage(token) {
  const t = await api('/public/track/' + token)
  const steps = ['booked', 'assigned', 'collected', 'delivered']
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, t.company), h('h1', {}, `Run ${t.number}`), t.stage === 'cancelled' ? badge('cancelled', 'bad') : h('div', { class: 'route' }, steps.map((s, i) => h('span', { class: i <= steps.indexOf(t.stage) ? 'on' : '' }, s))), h('p', {}, `To ${t.dropoff} · expected by ${clock(t.due)}`), t.received && h('p', {}, 'Received by ' + t.received), h('ul', {}, t.events.map((e) => h('li', {}, `${when(e.at)} · ${e.what}`)))))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Couriery', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.company, ...s } } })
guard(() => (q.has('track') ? trackPage(q.get('track')) : q.has('rider') ? riderPage(q.get('rider')) : q.has('book') ? bookPage() : app.show()))()
