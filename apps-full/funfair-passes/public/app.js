import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { 'on sale': 'good', limited: 'warn', 'sold out': 'bad', ended: 'bad', reserved: 'warn', paid: 'good', refunded: 'bad', cancelled: 'bad' }
const wheel = () => h('div', { class: 'wheel' }, h('div', { class: 'spin' }, Array.from({ length: 8 }, (_, i) => h('i', { style: `--i:${i}` }, h('b')))), h('span'))

async function buyPage(date) {
  const d = await api('/public/passes' + (date ? '?date=' + date : ''))
  const when = input('date', { type: 'date', value: d.date, min: d.today })
  when.addEventListener('change', guard(() => buyPage(when.value)))
  const boxes = d.kinds.map((k) => [k, input(k.id, { type: 'number', min: 0, max: k.left, value: 0, disabled: !k.left })])
  swap(root, h('div', { class: 'page stack' }, wheel(), h('h1', {}, d.fair), h('p', {}, 'Skip the ticket window: book your day, show the code at the gate.'), h('div', { class: 'card' }, field('Which day?', when)), form([h('div', { class: 'stubs' }, boxes.map(([k, box]) => h('article', { class: 'card stack stub' }, h('h2', {}, k.name), h('b', {}, money(k.price, d.currency)), h('small', {}, k.credits ? `${k.credits} ride credits` : 'Entry, no rides'), badge(k.stage, tone[k.stage]), field('How many', box)))), h('div', { class: 'card row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Reserve, pay at the window', async (v) => { const r = await api('/public/buy', 'POST', { name: v.name, email: v.email, date: d.date, passes: Object.fromEntries(boxes.filter(([, b]) => Number(b.value) > 0).map(([k, b]) => [k.id, Number(b.value)])) }); location.search = '?order=' + r.token }), h('div', { class: 'card stack' }, h('h2', {}, 'Rides'), table(['Ride', 'Credits', 'Height'], d.rides.map((r) => tr([r.name + (r.closed ? ' (closed)' : ''), r.cost, r.min_cm ? `${r.min_cm} cm` : 'any'])), ''))))
}
async function orderPage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  swap(root, h('div', { class: 'page stack' }, wheel(), h('h1', {}, o.date), h('p', {}, `${o.name} · ${money(o.total, o.currency)}`), badge(o.state === 'reserved' ? 'reserved: pay at the window' : o.state, tone[o.state]), o.passes.map((p) => h('article', { class: 'card stack stub pass' }, h('small', {}, o.fair), h('b', {}, p.kind), h('code', {}, p.code), h('small', {}, p.void ? 'cancelled' : p.entered ? `used · ${p.credits} credits left` : `${p.credits} ride credits`))), o.canCancel && h('button', { onclick: guard(async () => { if (confirm('Cancel all these passes?')) await orderPage(token, await api(`/public/order/${token}/cancel`, 'POST', {})) }) }, 'Cancel passes')))
}

const screens = {
  gate: { label: 'Gate', async render(state) {
    const d = await api('/gate')
    const code = input('code', { required: true, placeholder: 'XXXXXXXX-XXXXXX' })
    const where = select('where', [['gate', 'Front gate'], ...d.rides.filter((r) => !r.closed).map((r) => [r.id, `${r.name} (${r.cost})`])], state.where ?? 'gate')
    const height = input('height', { type: 'number', placeholder: 'cm' })
    const out = h('div', { class: 'result' }, state.result ?? '')
    where.addEventListener('change', () => { state.where = where.value })
    return [head('Gate', h('a', { href: '/?passes', target: '_blank' }, 'Ticket page')), h('div', { class: 'row' }, stat('Inside', d.inside), stat('Expected', d.expected), stat('Paid today', money(d.takings, d.currency))), h('div', { class: 'card stack' }, form([h('div', { class: 'row' }, field('At', where), field('Pass code', code), field('Height, if measured', height))], 'Scan', async () => { try { if (where.value === 'gate') { const r = await api('/gate/enter', 'POST', { code: code.value }); state.result = `✓ In: ${r.kind}, ${r.credits} credits` } else { const r = await api('/gate/ride', 'POST', { code: code.value, ride: where.value, height: Number(height.value) }); state.result = `✓ Ride on: ${r.left} credits left` } } catch (e) { state.result = `✗ ${e.message}` } await state.show() }), out)]
  } },
  orders: { label: 'Window', async render(state) {
    const d = await api('/gate')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    return [head('Window'), table(['Day', 'Name', 'Passes', 'Total', ''], d.orders.map((o) => tr([o.date, `${o.name}, ${o.email}`, o.passes, money(o.total, d.currency), o.state === 'reserved' ? h('button', { class: 'primary', onclick: guard(() => post(`/orders/${o.id}/paid`)) }, 'Paid') : badge(o.state, tone[o.state])])), 'No orders yet.'), h('h2', {}, 'Rides'), table(['Ride', 'Credits', 'Rode today', ''], d.rides.map((r) => tr([r.name, r.cost, r.rode, h('button', { onclick: guard(() => post(`/rides/${r.id}/closed`, { closed: !r.closed })) }, r.closed ? 'Reopen' : 'Close')])), '')]
  } },
  passes: { label: 'Passes', owner: true, async render(state) {
    const d = await api('/gate')
    const save = async (path, body) => { await api(path, 'POST', body); toast('Saved'); await state.show() }
    return [head('Passes'), table(['Pass', 'Price', 'Credits', 'A day', 'Left today', 'Ends'], d.kinds.map((k) => tr([k.name, money(k.price, d.currency), k.credits, k.per_day, badge(`${k.left} · ${k.stage}`, tone[k.stage]), k.ends ?? ''])), ''), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Pass', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Ride credits', input('credits', { type: 'number', value: 10 })), field('Sold a day', input('per_day', { type: 'number', value: 200 })), field('Last day on sale', input('ends', { type: 'date' })))], 'Add or update pass', (v) => save('/kinds', { ...v, price: toCents(v.price), credits: Number(v.credits), per_day: Number(v.per_day) }))), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Ride', input('name', { required: true })), field('Credits', input('cost', { type: 'number', value: 2 })), field('Minimum height cm', input('min_cm', { type: 'number', value: 0 })))], 'Add or update ride', (v) => save('/rides', { name: v.name, cost: Number(v.cost), min_cm: Number(v.min_cm) })))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Fair'), form([field('Name', input('fair', { value: s.fair, required: true })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Funfair Passes', screens, load: async () => { const s = await api('/settings'); return { title: s.fair, ...s } } })
guard(() => (q.has('passes') ? buyPage() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
