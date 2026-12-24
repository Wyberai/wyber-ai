import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { 'in stock': 'good', 'back order': 'warn', retired: 'bad', waiting: 'warn', 'to send': 'warn', sent: 'good', cancelled: 'bad' }
const rain = () => h('div', { class: 'rain' }, Array.from({ length: 24 }, (_, i) => h('i', { style: `left:${(i * 4.2).toFixed(1)}%;animation-delay:${(i * 0.37) % 1.4}s` })), h('span', {}, '🧩'))
const stars = (n) => '★'.repeat(n) + '☆'.repeat(3 - n)

async function shelfPage(filter = {}) {
  const q = new URLSearchParams(Object.entries(filter).filter(([, v]) => v))
  const d = await api('/public/kits?' + q)
  const age = input('age', { type: 'number', value: filter.age ?? '', min: 3 }), hours = input('hours', { type: 'number', value: filter.hours ?? '', min: 1 })
  const boxes = d.kits.map((k) => [k, input(k.id, { type: 'number', min: 0, max: 10, value: 0 })])
  swap(root, h('div', { class: 'page stack' }, rain(), h('h1', {}, d.shop), h('p', {}, 'Kits for a rainy weekend.'), h('div', { class: 'card row' }, field('Maker’s age', age), field('Hours free', hours), h('button', { class: 'primary', onclick: guard(() => shelfPage({ age: age.value, hours: hours.value })) }, 'Find kits')), !d.kits.length && h('p', {}, 'Nothing fits that. Try more hours.'), form([h('div', { class: 'kits' }, boxes.map(([k, box]) => h('article', { class: 'card stack' }, h('h2', {}, k.name), h('small', {}, `${k.craft} · ${k.age}+ · ${k.hours} h · ${stars(k.skill)}`), h('b', {}, money(k.price, d.currency)), h('small', {}, `In the box: ${k.parts.join(', ')}`), badge(k.stage === 'back order' && k.due ? `due ${k.due}` : k.stage, tone[k.stage]), field('How many', box)))), d.kits.length ? h('div', { class: 'card stack' }, h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))), field('Address', input('address', { required: true }))) : null], 'Order', async (v) => { const r = await api('/public/order', 'POST', { name: v.name, email: v.email, address: v.address, items: Object.fromEntries(boxes.filter(([, b]) => Number(b.value) > 0).map(([k, b]) => [k.id, Number(b.value)])) }); location.search = '?order=' + r.token })))
}
async function orderPage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  const send = async (body) => orderPage(token, await api('/public/order/' + token, 'POST', body))
  const report = (l) => () => { const part = select('part', l.parts.map((p) => [p, p]), l.parts[0]); const x = dialog(`Missing from ${l.name}`, form([field('Which part?', part)], 'Send me one', async () => { await send({ action: 'missing', line: l.id, part: part.value }); x.close(); toast('We will post it free') })) }
  swap(root, h('div', { class: 'page stack' }, rain(), h('p', {}, o.shop), h('h1', {}, o.ref), h('b', {}, money(o.total, o.currency)), o.lines.map((l) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, `${l.qty} × ${l.name}`), badge(l.state, tone[l.state])), l.due && h('small', {}, `Expected ${l.due}`), l.missing.map((m) => h('small', {}, `${m.part}: ${m.sent ? 'sent ' + m.sent : 'being sent'}`)), h('div', { class: 'row' }, ['waiting', 'to send'].includes(l.state) && h('button', { onclick: guard(async () => { if (confirm('Cancel this kit?')) await send({ action: 'cancel', line: l.id }) }) }, 'Cancel'), l.state === 'sent' && h('button', { onclick: report(l) }, 'A part is missing'))))))
}

const screens = {
  pick: { label: 'To send', async render(state) {
    const d = await api('/depot')
    const post = async (path) => { await api(path, 'POST', {}); await state.show() }
    return [head('To send', h('a', { href: '/?kits', target: '_blank' }, 'Shop page')), table(['Order', 'Kit', 'Customer', 'Address', ''], d.pick.map((l) => tr([l.ref, `${l.qty} × ${l.name}`, l.customer, l.address, h('button', { class: 'primary', onclick: guard(() => post(`/lines/${l.id}/send`)) }, 'Sent')])), 'Nothing to pack.'), h('h2', {}, 'Missing parts'), table(['Order', 'Kit', 'Part', 'Customer', 'Address', ''], d.missing.map((m) => tr([m.ref, m.name, m.part, m.customer, m.address, h('button', { onclick: guard(() => post(`/missing/${m.id}/sent`)) }, 'Posted')])), 'None reported.')]
  } },
  kits: { label: 'Kits', async render(state) {
    const d = await api('/depot')
    const boxes = (k) => () => { const n = input('qty', { type: 'number', value: 10, min: 1 }); const x = dialog(`${k.name} arrived`, form([field('Boxes', n)], 'Book in', async () => { const r = await api(`/kits/${k.id}/arrive`, 'POST', { qty: Number(n.value) }); x.close(); await state.show(); toast(r.filled ? `${r.filled} back order(s) ready to pack` : 'On the shelf') })) }
    return [head('Kits'), table(['Kit', 'Craft', 'Price', 'Stock', 'Waiting', 'State', ''], d.kits.map((k) => tr([k.name, k.craft, money(k.price, d.currency), k.stock, k.waiting || '', badge(k.stage, tone[k.stage]), h('button', { onclick: boxes(k) }, 'Delivery')])), 'No kits.'), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Kit', input('name', { required: true })), field('Craft', input('craft', { required: true })), field('From age', input('age', { type: 'number', value: 8 })), field('Skill 1 to 3', input('skill', { type: 'number', value: 1 })), field('Hours', input('hours', { type: 'number', value: 3 })), field('Price', input('price', { type: 'number', step: '0.01', required: true }))), h('div', { class: 'row' }, field('Parts, comma separated', input('parts', { required: true })), field('Next delivery', input('due', { type: 'date' })), h('label', { class: 'row' }, input('retired', { type: 'checkbox' }), 'Retired'))], 'Add or update kit', async (v) => { await api('/kits', 'POST', { ...v, age: Number(v.age), skill: Number(v.skill), hours: Number(v.hours), price: toCents(v.price), retired: !!v.retired }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Longest back order list', input('maxBack', { type: 'number', value: s.maxBack })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Hobby Depot', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('kits') ? shelfPage() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
