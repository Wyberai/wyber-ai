import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', shown = null
const cash = (c) => money(c, currency)
const tone = { booked: '', 'on ramp': 'warn', parts: 'bad', ready: 'good', cancelled: 'bad' }
const hours = (open, close) => Array.from({ length: close - open }, (_, i) => [open + i, `${open + i}:00`])
const bookingFields = (today, open, close, long) => [h('div', { class: 'row' }, field('Registration', input('reg', { required: true })), field('Vehicle', input('vehicle', { required: true }))), field('What is wrong', h('textarea', { name: 'problem', rows: 3, required: true })), h('div', { class: 'row' }, field('Your name', input('owner', { required: true })), field('Email', input('email', { type: 'email', required: true }))), h('div', { class: 'row' }, field('Date', input('date', { type: 'date', value: today, min: today })), field('From', select('hour', hours(open, close), open + 1)), long && field('Hours', input('hours', { type: 'number', value: 1, min: 1 })))]

async function openJob(state, n) {
  const j = await api('/jobs/' + n)
  const past = (await api('/history/' + encodeURIComponent(j.reg))).filter((x) => x.n !== j.n)
  const post = async (path, body = {}) => { await api(path, 'POST', body); d.close(); await state.show(); await openJob(state, n) }
  const go = (stage) => guard(() => { const miles = stage === 'on ramp' && j.miles == null ? prompt('Mileage now?') : null; return post(`/jobs/${n}/stage`, { stage, ...(miles ? { miles: Number(miles) } : {}) }) })
  const d = dialog(`${j.reg} · ${j.vehicle}`, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(j.stage, tone[j.stage]), h('span', {}, `${j.date} ${j.hour}:00 · bay ${j.bay}`), j.miles != null && h('span', {}, `${j.miles} miles`)), h('p', {}, j.problem), h('small', {}, `${j.owner_name} · ${j.email}`), h('a', { href: '/?job=' + j.token, target: '_blank' }, 'Customer’s page'),
    table(['Work', 'Cost', 'Customer', ''], j.lines.map((l) => tr([l.what, cash(l.cost), l.ok === null ? badge('asked', 'warn') : l.ok ? badge('approved', 'good') : badge('declined', 'bad'), l.ok === 1 && j.stage !== 'ready' ? h('button', { onclick: guard(() => post(`/lines/${l.id}/done`)) }, l.done ? '✓ done' : 'Mark done') : l.done ? '✓' : ''])), 'No work added yet.'),
    h('b', {}, `Approved ${cash(j.total)} · owing ${cash(j.owing)}`),
    !['ready', 'cancelled'].includes(j.stage) && form([h('div', { class: 'row' }, field('Work', input('what', { required: true })), field('Parts', input('parts', { type: 'number', step: '0.01', value: 0 })), field('Labour, minutes', input('minutes', { type: 'number', value: 60 })), field('Already agreed', input('agreed', { type: 'checkbox' })))], 'Add line', (v) => post(`/jobs/${n}/lines`, { what: v.what, parts: toCents(v.parts || 0), minutes: Number(v.minutes), agreed: v.agreed === true || v.agreed === 'on' })),
    h('div', { class: 'row' }, j.stage === 'booked' && h('button', { class: 'primary', onclick: go('on ramp') }, 'Onto the ramp'), j.stage === 'booked' && h('button', { onclick: go('cancelled') }, 'Cancel'), j.stage === 'on ramp' && h('button', { onclick: go('parts') }, 'Waiting for parts'), j.stage === 'parts' && h('button', { class: 'primary', onclick: go('on ramp') }, 'Parts arrived'), j.stage === 'on ramp' && h('button', { class: 'primary', onclick: go('ready') }, 'Ready'), j.stage === 'ready' && !j.collected && h('button', { class: 'primary', onclick: guard(async () => { if (confirm(j.owing ? `Payment of ${cash(j.owing)} received?` : 'Hand back the keys?')) await post(`/jobs/${n}/collect`, { paid: j.owing }) }) }, 'Collected and paid')),
    past.length > 0 && h('details', {}, h('summary', {}, `History (${past.length})`), past.map((p) => h('p', {}, `${p.date}: ${p.problem}${p.lines.some((l) => l.done) ? ' — ' + p.lines.filter((l) => l.done).map((l) => l.what).join(', ') : ''}`)))))
}

const screens = {
  bays: { label: 'Bays', async render(state) {
    const d = await api('/day' + (shown ? '?date=' + shown : ''))
    const add = () => { const x = dialog('Book a job', form(bookingFields(d.date < d.today ? d.today : d.date, d.open, d.close, true), 'Book', async (v) => { const r = await api('/jobs', 'POST', { ...v, hour: Number(v.hour), hours: Number(v.hours) }); toast(`Bay ${r.bay}`); x.close(); await state.show() })) }
    const span = d.close - d.open
    return [head('Bays', input('date', { type: 'date', value: d.date, onchange: guard(async (e) => { shown = e.target.value; await state.show() }) }), h('a', { href: '/?book', target: '_blank' }, 'Booking page'), h('button', { class: 'primary', onclick: add }, 'Book job')), h('div', { class: 'ramps' }, h('div', { class: 'ruler' }, hours(d.open, d.close).map(([, l]) => h('span', {}, l))), Array.from({ length: d.bays }, (_, b) => h('div', { class: 'lane' }, h('small', {}, `Bay ${b + 1}`), h('div', { class: 'track' }, d.slots.filter((j) => j.bay === b + 1).map((j) => h('button', { class: 'car ' + j.stage.replace(' ', '-'), style: `left:${(j.hour - d.open) / span * 100}%;width:${j.hours / span * 100}%`, onclick: guard(() => openJob(state, j.n)) }, h('b', {}, j.reg), h('small', {}, j.stage))))))),
      h('h2', {}, 'In the shop'), table(['Registration', 'Vehicle', 'When', 'Stage', 'Estimate', 'Owing'], d.live.map((j) => tr([j.reg, j.vehicle, `${j.date} ${j.hour}:00`, badge(j.stage, tone[j.stage]), j.awaiting ? badge(`${j.awaiting} awaiting answer`, 'warn') : '—', cash(j.owing)], guard(() => openJob(state, j.n)))), 'Nothing in.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Garage'), form([field('Name', input('garage', { value: state.data.garage, required: true })), field('Bays', input('bays', { type: 'number', value: state.data.bays })), field('Labour rate an hour, in cents', input('rate', { type: 'number', value: state.data.rate })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function bookPage() {
  const g = await api('/public/garage')
  swap(root, h('div', { class: 'page card stack' }, h('h1', {}, g.garage), form(bookingFields(g.today, g.open, g.close, false), 'Book it in', async (v) => { const r = await api('/public/book', 'POST', { ...v, hour: Number(v.hour) }); location.search = '?job=' + r.token })))
}
async function jobPage(token, given) {
  const j = given ?? await api('/public/job/' + token)
  currency = j.currency
  const reply = (line, ok) => guard(async () => jobPage(token, await api('/public/job/' + token, 'POST', { line, ok })))
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, j.garage), h('h1', {}, `${j.reg} · ${j.vehicle}`), h('div', { class: 'row' }, badge(j.collected ? 'collected' : j.stage, tone[j.stage] ?? 'good'), h('span', {}, `${j.date} at ${j.hour}:00`)), j.lines.map((l) => h('div', { class: 'row' }, h('span', {}, l.what), h('b', {}, cash(l.cost)), l.ok === null ? [h('button', { class: 'primary', onclick: reply(l.id, true) }, 'Approve'), h('button', { onclick: reply(l.id, false) }, 'No thanks')] : badge(l.ok ? (l.done ? 'done' : 'approved') : 'declined', l.ok ? 'good' : 'bad'))), h('p', {}, `Approved so far: ${cash(j.total)} · to pay: ${cash(j.owing)}`)))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Sparkplug', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.garage, ...s } } })
guard(() => (q.has('job') ? jobPage(q.get('job')) : q.has('book') ? bookPage() : app.show()))()
