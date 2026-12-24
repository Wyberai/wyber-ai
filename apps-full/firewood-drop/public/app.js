import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { 'in yard': 'good', drying: 'warn', 'sold out': 'bad', ordered: 'warn', delivered: 'good', cancelled: 'bad' }
const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const fire = () => h('div', { class: 'fire' }, h('i'), h('i'), h('i'), h('b'), h('b'))

async function woodPage() {
  const d = await api('/public/wood')
  const inYard = d.woods.filter((w) => w.stage === 'in yard')
  const wood = select('wood', inYard.map((w) => [w.id, `${w.name}, ${money(w.price, d.currency)} a load`]), inYard[0]?.id)
  const zone = select('zone', d.zones.map((z) => [z.id, `${z.name} (${money(z.fee, d.currency)} delivery)`]), d.zones[0]?.id)
  const dateBox = h('div')
  let date
  const fill = () => { const z = d.zones.find((x) => x.id === zone.value); date = select('date', z.dates.filter((x) => x.left > 0).map((x) => [x.date, `${x.date}: room for ${x.left}`]), ''); dateBox.replaceChildren(field('Day', date)) }
  zone.addEventListener('change', fill)
  if (d.zones.length) fill()
  swap(root, h('div', { class: 'page stack' }, fire(), h('h1', {}, d.yard), h('p', {}, `Seasoned logs, stacked for you. Nothing leaves the yard above ${d.maxMoisture}% moisture.`), h('div', { class: 'woods' }, d.woods.map((w) => h('article', { class: 'card stack' }, h('h2', {}, w.name), h('small', {}, w.about), h('b', {}, `${money(w.price, d.currency)} a load`), badge(w.stage, tone[w.stage]), w.moisture !== null && h('small', {}, `${w.moisture}% when tested ${w.tested}`)))), inYard.length && d.zones.length ? h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Wood', wood), field('Loads', input('loads', { type: 'number', value: 1, min: 1, max: 6 })), field('Area', zone), dateBox), h('label', { class: 'row' }, input('stack', { type: 'checkbox' }), `Stack it for me (${money(d.stackFee, d.currency)} a load)`), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { required: true }))), field('Address', input('address', { required: true })), field('Where should it go?', input('where_to'))], 'Order', async (v) => { const r = await api('/public/order', 'POST', { wood: wood.value, zone: zone.value, date: date.value, loads: Number(v.loads), stack: !!v.stack, name: v.name, email: v.email, phone: v.phone, address: v.address, where_to: v.where_to }); location.search = '?order=' + r.token })) : h('p', { class: 'card' }, 'Nothing dry enough to sell just now.')))
}
async function orderPage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  swap(root, h('div', { class: 'page stack' }, fire(), h('div', { class: 'card stack' }, h('p', {}, o.yard), h('h1', {}, o.ref), h('b', {}, `${o.loads} load(s) of ${o.wood}, ${o.date}`), badge(o.state, tone[o.state]), h('p', {}, `Batch ${o.batch}, ${o.moisture}% moisture${o.stack ? ', stacked' : ''}`), h('p', {}, o.address), h('p', {}, `${money(o.total, o.currency)}${o.paid ? ' paid' : ' on delivery'}`), o.canCancel && h('button', { onclick: guard(async () => { if (confirm('Cancel the order?')) await orderPage(token, await api(`/public/order/${token}/cancel`, 'POST', {})) }) }, 'Cancel'))))
}

const screens = {
  round: { label: 'Deliveries', async render(state) {
    const d = await api('/yard')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const done = (o) => () => { const signed = input('signed', { required: true, value: 'left as asked' }), paid = input('paid', { type: 'checkbox', checked: !o.paid }); const x = dialog(`${o.ref}: delivered`, form([field('Taken in by', signed), !o.paid ? h('label', { class: 'row' }, paid, `Took ${money(o.total, d.currency)}`) : null], 'Done', async () => { await post(`/orders/${o.id}/delivered`, { signed: signed.value, paid: !o.paid && paid.checked }); x.close() })) }
    const groups = [...new Set(d.orders.filter((o) => o.state === 'ordered').map((o) => `${o.date} ${o.zone_name}`))]
    return [head('Deliveries', h('a', { href: '/?wood', target: '_blank' }, 'Public page')), groups.map((g) => h('section', { class: 'stack' }, h('h2', {}, g), h('div', { class: 'woods' }, d.orders.filter((o) => o.state === 'ordered' && `${o.date} ${o.zone_name}` === g).map((o) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('b', {}, o.ref), o.stack ? badge('stack it', 'warn') : null, o.paid ? badge('paid', 'good') : null), h('b', {}, `${o.loads} × ${o.wood} (${o.batch})`), h('small', {}, `${o.name}, ${o.phone}`), h('small', {}, o.address), o.where_to && h('small', {}, o.where_to), h('b', {}, money(o.total, d.currency)), h('div', { class: 'row' }, o.date <= d.today && h('button', { class: 'primary', onclick: done(o) }, 'Delivered'), h('button', { onclick: guard(async () => { if (confirm('Cancel and return the wood?')) await post(`/orders/${o.id}/cancel`) }) }, 'Cancel'))))))), !groups.length && h('p', { class: 'muted' }, 'Nothing to deliver.'), h('h2', {}, 'Recently delivered'), table(['Date', 'Ref', 'Who', 'Taken in by', 'Total', ''], d.orders.filter((o) => o.state === 'delivered').map((o) => tr([o.date, o.ref, o.name, o.signed, money(o.total, d.currency), o.paid ? badge('paid', 'good') : h('button', { onclick: guard(() => post(`/orders/${o.id}/paid`)) }, 'Paid')])), 'None yet.')]
  } },
  yard: { label: 'Yard', async render(state) {
    const d = await api('/yard')
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    const test_ = (b) => () => { const m = input('moisture', { type: 'number', step: '0.1', required: true, value: b.moisture ?? '' }); const x = dialog(`Moisture: ${b.code}`, form([field('Reading %', m)], 'Record', async () => { await post(`/batches/${b.id}/test`, { moisture: Number(m.value) }); x.close() })) }
    return [head('Yard'), table(['Wood', 'Batch', 'Split', 'Loads', 'Moisture', 'State', ''], d.batches.map((b) => tr([b.wood, b.code, b.split, b.loads, b.moisture === null ? 'not tested' : `${b.moisture}% (${b.tested})`, badge(b.stage, tone[b.stage]), h('button', { onclick: test_(b) }, 'Test')])), 'No batches.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Wood', select('wood', d.woods.map((w) => [w.id, w.name]), d.woods[0]?.id)), field('Batch code', input('code', { required: true })), field('Split on', input('split', { type: 'date', value: d.today })), field('Loads', input('loads', { type: 'number', value: 10 })))], 'Add batch', (v) => post('/batches', { ...v, loads: Number(v.loads) }))), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Wood', input('name', { required: true })), field('Price a load', input('price', { type: 'number', step: '0.01', required: true }))), field('About', input('about', { required: true }))], 'Add or update wood', (v) => post('/woods', { ...v, price: toCents(v.price) }))), state.me.role === 'owner' && h('div', { class: 'stack' }, h('h2', {}, 'Delivery areas'), table(['Area', 'Day', 'Fee', 'Loads a day'], d.zones.map((z) => tr([z.name, days[z.weekday], money(z.fee, d.currency), z.capacity])), ''), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Area', input('name', { required: true })), field('Day', select('weekday', days.map((n, i) => [String(i), n]), '2')), field('Fee', input('fee', { type: 'number', step: '0.01', value: 10 })), field('Loads a day', input('capacity', { type: 'number', value: 6 })))], 'Add or update area', (v) => post('/zones', { name: v.name, weekday: Number(v.weekday), fee: toCents(v.fee), capacity: Number(v.capacity) }))))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Yard'), form([field('Name', input('yard', { value: s.yard, required: true })), h('div', { class: 'row' }, field('Sell at or under, % moisture', input('maxMoisture', { type: 'number', value: s.maxMoisture })), field('Stacking a load, cents', input('stackFee', { type: 'number', value: s.stackFee })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Firewood Drop', screens, load: async () => { const s = await api('/settings'); return { title: s.yard, ...s } } })
guard(() => (q.has('wood') ? woodPage() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
