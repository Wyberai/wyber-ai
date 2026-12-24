import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { baking: '', favourite: 'good', limited: 'warn', off: 'bad', ordered: 'warn', 'in the oven': 'warn', boxed: 'good', collected: 'good', cancelled: 'bad' }
const square = () => h('div', { class: 'pie' }, Array.from({ length: 9 }, (_, i) => h('i', { style: `--i:${i}` })))

async function menuPage(date) {
  const d = await api('/public/menu' + (date ? '?date=' + date : ''))
  const night = select('date', d.nights.map((n) => [n.date, `${n.date}: ${n.left} left`]), d.date)
  night.addEventListener('change', guard(() => menuPage(night.value)))
  const boxes = d.pies.map((p) => [p, input(p.id, { type: 'number', min: 0, value: 0, disabled: p.left === 0 })])
  swap(root, h('div', { class: 'page stack' }, square(), h('h1', {}, d.shop), h('p', {}, `Square pies on ${d.ferment}-day dough. When it is gone, it is gone.`), h('div', { class: 'card row' }, field('Night', night)), form([h('div', { class: 'menu' }, boxes.map(([p, box]) => h('article', { class: 'card stack' }, h('h2', {}, p.name), h('small', {}, p.about), h('div', { class: 'row' }, h('b', {}, money(p.price, d.currency)), p.state !== 'baking' && badge(p.left === null ? p.state : p.left ? `${p.left} left` : 'sold out', p.left === 0 ? 'bad' : tone[p.state])), field('How many', box)))), d.slots.some((s) => s.room > 0) ? h('div', { class: 'card row' }, field('Collect at', select('slot', d.slots.filter((s) => s.room > 0).map((s) => [s.slot, `${s.slot} (room for ${s.room})`]), '')), field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))) : h('p', {}, 'No collection times left that night.')], 'Order', async (v) => { const r = await api('/public/order', 'POST', { name: v.name, email: v.email, slot: v.slot, date: d.date, pies: Object.fromEntries(boxes.filter(([, b]) => Number(b.value) > 0).map(([p, b]) => [p.id, Number(b.value)])) }); location.search = '?order=' + r.token })))
}
async function orderPage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  swap(root, h('div', { class: 'page stack' }, square(), h('div', { class: 'card stack' }, h('p', {}, o.shop), h('h1', {}, o.ref), h('b', {}, `${o.date} at ${o.slot}`), badge(o.state, tone[o.state]), o.lines.map((l) => h('p', {}, `${l.qty} × ${l.name}`)), h('p', {}, `${money(o.total, o.currency)}${o.paid ? ' paid' : ' at collection'}`), o.canCancel && h('button', { onclick: guard(async () => { if (confirm('Cancel the order?')) await orderPage(token, await api(`/public/order/${token}/cancel`, 'POST', {})) }) }, 'Cancel'))))
}

const screens = {
  oven: { label: 'Oven', async render(state) {
    const d = await api('/oven' + (state.date ? '?date=' + state.date : ''))
    const when = input('date', { type: 'date', value: d.date })
    when.addEventListener('change', async () => { state.date = when.value; await state.show() })
    const post = (path) => guard(async () => { await api(path, 'POST', {}); await state.show() })
    const slots = [...new Set(d.orders.map((o) => o.slot))]
    return [head('Oven', when, h('a', { href: '/?menu', target: '_blank' }, 'Order page')), h('div', { class: 'row' }, stat('Dough balls', d.dough), stat('Ordered', d.sold), stat('Walk-ins', d.dough - d.sold)), slots.map((s) => h('section', { class: 'stack' }, h('h2', {}, s), table(['Ref', 'Name', 'Pies', 'State', ''], d.orders.filter((o) => o.slot === s).map((o) => tr([o.ref, o.name, o.lines.map((l) => `${l.qty} ${l.name}`).join(', '), badge(o.state, tone[o.state]), h('div', { class: 'row' }, o.date === d.today && o.state !== 'collected' && h('button', { class: 'primary', onclick: post(`/orders/${o.id}/next`) }, { ordered: 'Fire', 'in the oven': 'Box', boxed: 'Collected' }[o.state]), !o.paid && h('button', { onclick: post(`/orders/${o.id}/paid`) }, `Paid ${money(o.total, d.currency)}`))])), ''))), !d.orders.length && h('p', { class: 'muted' }, 'No orders for this night.')]
  } },
  dough: { label: 'Dough', async render(state) {
    const d = await api('/oven')
    return [head('Dough'), table(['Mix on', 'Bake on', 'Balls', 'Ordered', ''], d.plan.map((p) => tr([p.mix_on, p.bake_on, p.balls, p.ordered, p.locked ? badge('already proving', 'warn') : p.mix_on === d.today ? badge('mix today', 'good') : ''])), ''), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Bake night', input('date', { type: 'date', value: d.plan.at(-1).bake_on })), field('Dough balls', input('dough', { type: 'number', value: 40 })))], 'Set', async (v) => { await api('/nights', 'POST', { date: v.date, dough: Number(v.dough) }); await state.show() })), state.me.role === 'owner' && h('h2', {}, 'Pies'), state.me.role === 'owner' && table(['Pie', 'Price', 'State', 'A night'], d.pies.map((p) => tr([p.name, money(p.price, d.currency), badge(p.state, tone[p.state]), p.per_night ?? 'no limit'])), ''), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Pie', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('State', select('state', ['baking', 'favourite', 'limited', 'off'].map((v) => [v, v]), 'baking')), field('A night (limited)', input('per_night', { type: 'number' }))), field('What is on it', input('about', { required: true }))], 'Add or update pie', async (v) => { await api('/pies', 'POST', { ...v, price: toCents(v.price), per_night: v.per_night }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), field('Collection times', input('slots', { value: s.slots })), h('div', { class: 'row' }, field('Pies per time', input('perSlot', { type: 'number', value: s.perSlot })), field('Usual dough a night', input('dough', { type: 'number', value: s.dough })), field('Ferment, days', input('ferment', { type: 'number', value: s.ferment })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Slicehaus', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('menu') ? menuPage() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
