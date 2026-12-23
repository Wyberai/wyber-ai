import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const tone = { empty: '', reserved: 'warn', moored: 'good', 'due out': 'bad' }
const plus = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
const stayFields = (today) => [field('Boat', input('boat', { required: true })), h('div', { class: 'row' }, field('Length in metres', input('metres', { type: 'number', step: '0.1', required: true })), field('Arrive', input('arrive', { type: 'date', value: today, min: today })), field('Depart', input('depart', { type: 'date', value: plus(today, 2), min: today }))), field('Skipper', input('skipper', { required: true })), field('Email', input('email', { type: 'email', required: true }))]
const asStay = (v) => ({ ...v, lengthCm: Math.round(Number(v.metres) * 100) })

function openStay(state, s, berths) {
  const act = guard(async (what, body = {}) => { await api(`/stays/${s.id}/${what}`, 'POST', body); d.close(); await state.show() })
  const d = dialog(`${s.boat} · ${s.berth}`, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(s.stage, s.stage === 'moored' ? 'good' : 'warn'), s.overdue && badge('overstayed', 'bad'), h('span', {}, `${s.length_cm / 100} m · ${s.arrive} to ${s.depart}`)), h('p', {}, `${s.skipper} · ${s.email}`), h('a', { href: '/?stay=' + s.token, target: '_blank' }, 'Skipper’s page'),
    table(['Item', 'Amount'], [tr([`Berthing, ${s.bill.nights} night(s)`, cash(s.bill.berthing)]), ...s.bill.extras.map((x) => tr([x.what, cash(x.amount)])), tr(['Paid', cash(-s.paid)]), tr([h('b', {}, 'Owing'), h('b', {}, cash(s.bill.owing))])], ''),
    h('div', { class: 'row' }, s.stage === 'reserved' && h('button', { class: 'primary', onclick: () => act('arrive') }, 'Arrived'), s.stage === 'reserved' && h('button', { onclick: () => act('cancel') }, 'Cancel'), s.stage === 'moored' && h('button', { class: 'primary', onclick: () => { let reason = ''; if (s.bill.owing > 0) { reason = prompt('Money is owing. Why are they leaving without paying?'); if (!reason) return } act('depart', { reason }) } }, 'Departed')),
    s.bill.owing > 0 && form([field('Payment received', input('amount', { type: 'number', step: '0.01', value: s.bill.owing / 100 }))], 'Record payment', (v) => act('pay', { amount: toCents(v.amount) })),
    form([h('div', { class: 'row' }, field('Extra', input('what', { required: true })), field('Amount', input('amount', { type: 'number', step: '0.01', required: true })))], 'Add to bill', (v) => act('extra', { what: v.what, amount: toCents(v.amount) })),
    form([field('Leaving on', input('depart', { type: 'date', value: s.depart }))], 'Change departure', (v) => act('extend', v)),
    form([field('Move to berth', select('berth', berths.filter((b) => b.max_cm >= s.length_cm).map((b) => [b.code, b.code]), s.berth))], 'Move', (v) => act('move', v))))
}

const screens = {
  harbour: { label: 'Harbour', async render(state) {
    const d = await api('/harbour')
    const add = () => { const x = dialog('New reservation', form([stayFields(d.today), field('Berth', select('berth', [['', 'Smallest that fits'], ...d.berths.map((b) => [b.code, `${b.code} (to ${b.max_cm / 100} m)`])], ''))], 'Reserve', async (v) => { const r = await api('/stays', 'POST', asStay(v)); toast('Berth ' + r.berth); x.close(); await state.show() })) }
    const pontoons = [...new Set(d.berths.map((b) => b.pontoon))]
    return [head('Harbour', h('a', { href: '/?reserve', target: '_blank' }, 'Visitor booking page'), h('button', { class: 'primary', onclick: add }, 'Reserve')), h('div', { class: 'water' }, pontoons.map((p) => h('div', { class: 'pontoon' }, h('div', { class: 'walk' }, 'Pontoon ' + p), h('div', { class: 'fingers' }, d.berths.filter((b) => b.pontoon === p).map((b) => h('button', { class: 'berth ' + b.status.replace(' ', '-'), style: `--len:${b.max_cm / 100}`, disabled: b.stay ? null : true, onclick: () => openStay(state, b.stay, d.berths) }, h('b', {}, b.code), h('span', { class: 'hull' }), h('small', {}, b.stay ? b.stay.boat : `to ${b.max_cm / 100} m`), badge(b.status, tone[b.status]))))))),
      h('h2', {}, 'Arrivals and stays'), table(['Arrive', 'Depart', 'Berth', 'Boat', 'Status', 'Owing'], d.stays.map((s) => tr([s.arrive, s.depart, s.berth, s.boat, badge(s.overdue ? 'overstayed' : s.stage, s.overdue ? 'bad' : ''), cash(s.bill.owing)], () => openStay(state, s, d.berths))), 'Nobody due.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Marina'), form([field('Name', input('marina', { value: state.data.marina, required: true })), field('Price per metre per night, in cents', input('rate', { type: 'number', value: state.data.rate })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }), h('h3', {}, 'Add a berth'), form([h('div', { class: 'row' }, field('Code', input('code', { required: true })), field('Pontoon', input('pontoon', { required: true })), field('Longest boat, m', input('max', { type: 'number', step: '0.1', value: 10 })))], 'Add', async (v) => { await api('/berths', 'POST', { code: v.code, pontoon: v.pontoon, maxCm: Math.round(Number(v.max) * 100), power: true }); toast('Added'); await state.show() })), await adminCards(state.show))]
  } },
}

async function reservePage() {
  const m = await api('/public/marina')
  currency = m.currency
  swap(root, h('div', { class: 'page card stack' }, h('h1', {}, m.marina), h('p', {}, `Visitor berths: ${cash(m.rate)} a metre a night.`), form(stayFields(m.today), 'Reserve a berth', async (v) => { await api('/public/reserve', 'POST', asStay(v)); swap(root, h('div', { class: 'page card' }, h('h1', {}, 'Reserved'), h('p', {}, 'Your berth number is in your email.'))) })))
}
async function stayPage(token) {
  const s = await api('/public/stay/' + token)
  currency = s.currency
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, s.marina), h('h1', {}, `${s.boat} · berth ${s.berth}`), h('p', {}, `${s.arrive} to ${s.depart}`), badge(s.stage, 'good'), table(['Item', 'Amount'], [tr([`Berthing, ${s.bill.nights} night(s)`, cash(s.bill.berthing)]), ...s.bill.extras.map((x) => tr([x.what, cash(x.amount)])), tr(['Owing', cash(s.bill.owing)])], '')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Dockside', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.marina, ...s } } })
guard(() => (q.has('stay') ? stayPage(q.get('stay')) : q.has('reserve') ? reservePage() : app.show()))()
