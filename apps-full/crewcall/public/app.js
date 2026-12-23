import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const tone = { pencilled: 'warn', offered: 'warn', accepted: '', confirmed: 'good', declined: 'bad', released: '' }
const today = () => new Date().toLocaleDateString('en-CA')

async function open(state, id) {
  const j = await api('/jobs/' + id)
  const again = async () => { d.close(); await state.show(); await open(state, id) }
  const set = (hold, s) => guard(async () => { await api('/holds/' + hold, 'POST', { state: s }); await again() })
  const d = dialog(j.title, h('div', { class: 'stack' }, h('p', {}, `${j.client} · ${j.location} · ${j.start}${j.days > 1 ? ' to ' + j.end : ''} · call ${j.call_time}`), h('p', {}, `Crew ${cash(j.cost)}${j.budget ? ' of ' + cash(j.budget) : ''} `, j.over && badge('over budget', 'bad')),
    j.items.map((r) => { const free = j.suggestions.filter((c) => !r.holds.some((x) => x.crew_id === c.id)).sort((a, b) => (a.trade === r.trade ? -1 : 1) - (b.trade === r.trade ? -1 : 1)); const filled = r.holds.some((x) => x.state === 'confirmed'); return h('div', { class: 'card stack' }, h('div', { class: 'row' }, h('b', {}, r.trade), h('small', {}, cash(r.rate) + ' a day'), filled ? badge('filled', 'good') : badge('open', 'bad')),
      r.holds.map((x, i) => h('div', { class: 'row hold ' + x.state }, h('small', {}, `${i + 1}.`), h('span', {}, x.name), badge(x.state, tone[x.state]), x.warning && x.state !== 'declined' && badge(x.warning, 'bad'), x.state === 'pencilled' && h('button', { onclick: set(x.id, 'offered') }, 'Offer'), !filled && ['pencilled', 'offered', 'accepted'].includes(x.state) && h('button', { class: 'primary', onclick: set(x.id, 'confirmed') }, 'Confirm'), !['declined', 'released'].includes(x.state) && h('button', { onclick: set(x.id, 'declined') }, 'Drop'))),
      !filled && free.length > 0 && form([field('Pencil in', select('crewId', free.map((c) => [c.id, `${c.name} · ${c.trade} · ${cash(c.rate)}`]), free[0].id))], 'Pencil', async (v) => { await api(`/roles/${r.id}/pencil`, 'POST', v); await again() })) }),
    form([h('div', { class: 'row' }, field('Role', input('trade', { required: true })), field('Day rate', input('rate', { type: 'number', required: true })))], 'Add role', async (v) => { await api(`/jobs/${id}/roles`, 'POST', { trade: v.trade, rate: toCents(v.rate) }); await again() })))
}

const screens = {
  jobs: { label: 'Jobs', async render(state) {
    const rows = await api('/jobs')
    const add = () => { const d = dialog('New job', form([field('Job', input('title', { required: true })), field('Client', input('client', { required: true })), field('Location', input('location', { required: true })), h('div', { class: 'row' }, field('First day', input('start', { type: 'date', value: today() })), field('Days', input('days', { type: 'number', value: 1, min: 1 })), field('Call time', input('callTime', { type: 'time', value: '08:00' }))), field('Crew budget', input('budget', { type: 'number', value: 0 })), field('Notes for the call sheet', h('textarea', { name: 'notes', rows: 3 }))], 'Create', async (v) => { await api('/jobs', 'POST', { ...v, days: Number(v.days), budget: toCents(v.budget || 0) }); d.close(); await state.show() })) }
    return [head('Jobs', h('button', { class: 'primary', onclick: add }, 'New job')), h('div', { class: 'boards' }, rows.map((j) => h('button', { class: 'clap', onclick: guard(() => open(state, j.id)) }, h('span', { class: 'stripes' }), h('b', {}, j.title), h('small', {}, `${j.client} · ${j.location}`), h('span', { class: 'date' }, j.start + (j.days > 1 ? ` · ${j.days} days` : '')), h('span', { class: 'slots' }, Array.from({ length: j.roles }, (_, i) => h('i', { class: i < j.filled ? 'on' : '' }))), h('small', {}, `${j.filled}/${j.roles} filled · ${cash(j.cost)}`), j.over && badge('over budget', 'bad')))), !rows.length && h('p', { class: 'muted' }, 'Create your first job.')]
  } },
  crew: { label: 'Crew', async render(state) {
    const rows = await api('/crew')
    return [head('Crew'), table(['Name', 'Trade', 'Day rate', 'Email', ''], rows.map((c) => tr([c.name, c.trade, cash(c.rate), c.email, h('a', { href: '/?me=' + c.token, target: '_blank' }, 'Their page')])), 'No crew yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Trade', input('trade', { required: true })), field('Day rate', input('rate', { type: 'number', required: true })))], 'Add', async (v) => { await api('/crew', 'POST', { ...v, rate: toCents(v.rate) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: state.data.company, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function mePage(token, given) {
  const m = given ?? await api('/public/me/' + token)
  currency = m.currency
  const send = async (body) => { await mePage(token, await api('/public/me/' + token, 'POST', body)); toast('Saved') }
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, m.company), h('h1', {}, m.name), m.holds.map((x) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, badge(x.state, tone[x.state]), h('b', {}, `${x.title} · ${x.trade}`)), h('p', {}, `${x.start}, ${x.days} day(s) · ${cash(x.rate)} a day`), x.state === 'confirmed' && h('div', { class: 'sheet' }, h('p', {}, `Call ${x.callTime} at ${x.location}`), x.notes && h('p', {}, x.notes), h('p', {}, 'With: ' + x.with.map((w) => `${w.name} (${w.trade})`).join(', '))), ['pencilled', 'offered'].includes(x.state) && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(() => send({ hold: x.id, state: 'accepted' })) }, 'I can do it'), h('button', { onclick: guard(() => send({ hold: x.id, state: 'declined' })) }, 'I can’t')))), !m.holds.length && h('p', {}, 'Nothing asked of you just now.'),
    h('h2', {}, 'Days you are away'), h('div', { class: 'row' }, m.away.map((d) => h('button', { onclick: guard(() => send({ away: d, remove: true })), title: 'Remove' }, d + ' ✕'))), form([field('Add a day', input('away', { type: 'date', min: today(), required: true }))], 'Mark away', (v) => send(v))))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Crewcall', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.company, ...s } } })
guard(() => (q.has('me') ? mePage(q.get('me')) : app.show()))()
