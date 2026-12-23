import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { free: 'good', 'in use': 'warn', fault: 'bad', booked: 'warn', charging: 'good', done: 'good', cancelled: 'bad', 'no show': 'bad' }
const bolt = () => h('div', { class: 'cable' }, h('i'), h('span', {}, '⚡'))

async function mapPage() {
  const road = select('road', [['', 'All roads']])
  const when = input('date', { type: 'date' })
  const list = h('div', { class: 'spots' })
  let d
  const book = (c) => () => { const x = dialog(c.name, form([h('div', { class: 'row' }, field('Day', input('date', { type: 'date', value: when.value, min: d.today, required: true })), field('Arrive', input('start', { type: 'time', required: true })), field('Minutes', input('mins', { type: 'number', value: 45, min: 15, max: 240 }))), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Reserve', async (v) => { const r = await api('/public/book', 'POST', { ...v, charger: c.id, mins: Number(v.mins) }); x.close(); location.search = '?booking=' + r.token })) }
  const draw = async () => { d = await api(`/public/chargers?road=${encodeURIComponent(road.value)}&date=${when.value}`); if (!when.value) when.value = d.today; if (road.options.length === 1) for (const r of d.roads) road.append(h('option', { value: r }, r)); swap(list, d.chargers.map((c) => h('article', { class: `card stack ${c.stage === 'free' ? 'live' : ''}` }, h('div', { class: 'row' }, h('h2', {}, c.name), badge(c.stage, tone[c.stage])), h('small', {}, `${c.road}, km ${c.km}`), h('b', {}, `${c.kw} kW ${c.plug}`), h('small', {}, `${money(c.per_kwh, d.currency)} per kWh`), c.taken.length > 0 && h('small', {}, `Booked: ${c.taken.join(', ')}`), h('button', { class: 'primary', disabled: c.stage === 'fault', onclick: book(c) }, 'Reserve')))) }
  road.addEventListener('change', guard(draw)); when.addEventListener('change', guard(draw))
  await draw()
  swap(root, h('div', { class: 'page stack' }, bolt(), h('h1', {}, d.network), h('p', {}, `Reserve a charger on your route. Held ${d.grace} minutes; overstaying costs ${money(d.idleFee, d.currency)}.`), h('div', { class: 'row' }, road, when), list))
}
async function bookingPage(token, given) {
  const b = given ?? await api('/public/booking/' + token)
  const send = async (body) => bookingPage(token, await api('/public/booking/' + token, 'POST', body))
  swap(root, h('div', { class: 'page stack' }, bolt(), h('div', { class: 'card stack' }, h('p', {}, b.network), h('h1', {}, b.charger), badge(b.state, tone[b.state]), h('b', {}, `${b.date} at ${b.start} for ${b.mins} minutes`), h('small', {}, `${b.road}, km ${b.km} · ${b.kw} kW ${b.plug}`), b.fault && h('p', {}, `Out of order: ${b.fault}`), b.state === 'booked' && h('div', { class: 'stack' }, h('div', { class: 'code' }, b.code), form([field('Code on the charger', input('code', { value: b.code }))], 'I have plugged in', (v) => send({ action: 'start', code: v.code })), h('button', { onclick: guard(async () => { if (confirm('Cancel this booking?')) await send({ action: 'cancel' }) }) }, 'Cancel')), b.state === 'charging' && form([field('kWh shown on the charger', input('kwh', { type: 'number', step: '0.1', required: true }))], 'Unplugged', (v) => send({ action: 'stop', kwh: Number(v.kwh) })), b.state === 'done' && h('h2', {}, `${b.kwh} kWh · ${money(b.cost, b.currency)}${b.idle ? ` + ${money(b.idle, b.currency)} overstay` : ''}${b.paid ? ' · paid' : ''}`))))
}
async function hostPage(token, given) {
  const d = given ?? await api('/public/host/' + token)
  const send = async (fault) => hostPage(token, await api('/public/host/' + token, 'POST', { fault }))
  swap(root, h('div', { class: 'page stack' }, h('p', {}, d.network), h('h1', {}, d.name), badge(d.stage, tone[d.stage]), h('div', { class: 'row' }, stat('Sessions', d.earnings.sessions), stat('kWh given', d.earnings.kwh), stat('Your share', money(d.earnings.due, d.currency))), h('div', { class: 'card' }, h('h2', {}, 'Coming up'), table(['Day', 'Arrives', 'Minutes', 'Driver'], d.upcoming.map((u) => tr([u.date, u.start, u.mins, u.name])), 'Nothing booked.')), h('div', { class: 'card' }, d.fault ? h('button', { class: 'primary', onclick: guard(() => send('')) }, 'It works again') : form([field('Something wrong with it?', input('fault', { required: true }))], 'Report a fault', (v) => send(v.fault)))))
}

const screens = {
  chargers: { label: 'Chargers', async render(state) {
    const d = await api('/network')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const fault = (c) => () => { const x = dialog(`Fault at ${c.name}`, form([field('What is wrong? Bookings are cancelled and drivers told', input('fault', { required: true }))], 'Mark out of order', async (v) => { await post(`/chargers/${c.id}/fault`, v); x.close() })) }
    return [head('Chargers', h('a', { href: '/?find', target: '_blank' }, 'Public page')), h('div', { class: 'spots' }, d.chargers.map((c) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, c.name), badge(c.stage, tone[c.stage])), h('small', {}, `${c.host} · ${c.road} km ${c.km}`), c.fault && h('b', {}, c.fault), h('small', {}, `${c.sessions} sessions, ${c.kwh} kWh`), h('b', {}, `${money(c.due, d.currency)} due to host`), h('div', { class: 'row' }, h('a', { href: '/?host=' + c.token, target: '_blank' }, 'Host page'), c.fault ? h('button', { class: 'primary', onclick: guard(() => post(`/chargers/${c.id}/fault`, { fault: '' })) }, 'Fixed') : h('button', { onclick: fault(c) }, 'Fault')))))]
  } },
  sessions: { label: 'Sessions', async render(state) {
    const d = await api('/network')
    return [head('Sessions'), table(['Day', 'Time', 'Charger', 'Driver', 'State', 'kWh', 'Cost', ''], d.bookings.map((b) => tr([b.date, b.start, b.charger, b.name, badge(b.state, tone[b.state]), b.kwh10 == null ? '' : b.kwh10 / 10, b.state === 'done' ? money(b.cost + b.idle, d.currency) : '', b.state === 'done' && !b.paid ? h('button', { class: 'primary', onclick: guard(async () => { await api(`/bookings/${b.id}/paid`, 'POST', {}); await state.show() }) }, 'Paid') : b.paid ? 'paid' : ''])), 'No sessions yet.')]
  } },
  add: { label: 'Add charger', owner: true, async render(state) {
    return [head('Add or update a charger'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Road', input('road', { required: true })), field('km along it', input('km', { type: 'number', value: 0 }))), h('div', { class: 'row' }, field('Power, kW', input('kw', { type: 'number', value: 7 })), field('Plug', input('plug', { value: 'Type 2' })), field('Price per kWh', input('per_kwh', { type: 'number', step: '0.01', value: 0.4 }))), h('div', { class: 'row' }, field('Host name', input('host', { required: true })), field('Host email', input('host_email', { type: 'email', required: true })))], 'Save charger', async (v) => { await api('/chargers', 'POST', { ...v, km: Number(v.km), kw: Number(v.kw), per_kwh: toCents(v.per_kwh) }); state.view = 'chargers'; await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Network'), form([field('Name', input('network', { value: s.network, required: true })), h('div', { class: 'row' }, field('Network share %', input('share', { type: 'number', value: s.share })), field('Grace, minutes', input('grace', { type: 'number', value: s.grace })), field('Overstay fee, cents', input('idleFee', { type: 'number', value: s.idleFee })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Charge Spot', screens, load: async () => { const s = await api('/settings'); return { title: s.network, ...s } } })
guard(() => (q.has('find') ? mapPage() : q.has('booking') ? bookingPage(q.get('booking')) : q.has('host') ? hostPage(q.get('host')) : app.show()))()
