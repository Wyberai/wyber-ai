import { $, h, api, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { bookable: 'good', 'few dates': 'warn', full: 'bad' }
const cakeArt = (i, tiers) => h('div', { class: 'cake', style: `--i:${i}` }, h('span', { class: 'flame' }), h('span', { class: 'candle' }), Array.from({ length: tiers }, (_, t) => h('i', { style: `--t:${t};width:${55 + t * (45 / tiers)}%` })), h('b', {}))

async function shopPage() {
  const s = await api('/public/cakes')
  const order = (c) => async () => {
    const servings = input('servings', { type: 'number', value: 12, min: 6, max: 200 })
    const price = h('b', {}), dates = h('select', { name: 'date' })
    const load = guard(async () => { const q = await api(`/public/cakes/${c.id}?servings=${servings.value}`); price.textContent = `${money(q.price, s.currency)} · deposit ${money(q.deposit, s.currency)}`; dates.replaceChildren(...q.dates.map((d) => h('option', { value: d }, d))) })
    servings.addEventListener('change', load)
    const d = dialog(c.name, form([h('div', { class: 'row' }, field('Servings', servings), field('Collect on', dates)), price, field('Words on the cake', input('message', { maxlength: 100 })), field('Allergies', input('allergies', { required: true, placeholder: 'none' })), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { required: true })))], 'Ask for this date', async (v) => { const r = await api('/public/order', 'POST', { ...v, cake: c.id, servings: Number(v.servings) }); d.close(); location.search = '?order=' + r.token }))
    await load()
  }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, s.bakery), h('p', {}, `Made to order. A ${s.depositPct}% deposit holds your date.`), h('div', { class: 'stand' }, s.cakes.map((c, i) => h('article', { class: 'card stack' }, cakeArt(i, c.notice > 14 ? 3 : 2), h('h2', {}, c.name), h('p', {}, c.about), h('div', { class: 'row' }, h('b', {}, `from ${money(c.price, s.currency)}`), badge(c.stage, tone[c.stage])), h('small', {}, c.next ? `${c.notice} days notice · next ${c.next}` : 'No dates in the next two months'), c.next && h('button', { class: 'primary', onclick: guard(order(c)) }, 'Order'))))))
}
async function orderPage(token) {
  const o = await api('/public/order/' + token)
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, o.bakery), h('h1', {}, `${o.cake}, ${o.date}`), badge(o.state === 'asked' ? 'waiting for deposit' : o.state, ['lapsed', 'declined'].includes(o.state) ? 'bad' : o.state === 'asked' ? 'warn' : 'good'), o.state === 'asked' && h('p', {}, `Pay ${money(o.deposit, o.currency)} by ${o.holdUntil} to hold the date. Reference ${o.ref}.`), h('p', {}, `${o.servings} servings · ${money(o.price, o.currency)}`), o.message && h('p', {}, `“${o.message}”`), h('p', {}, `Allergies noted: ${o.allergies}`)))
}

const screens = {
  orders: { label: 'Orders', async render(state) {
    const d = await api('/kitchen')
    const step = (o, s) => guard(async () => { await api('/orders/' + o.id, 'POST', { step: s }); await state.show() })
    const next = { asked: ['deposit', 'Deposit paid'], booked: ['baked', 'Baked'], baked: ['collected', 'Collected and paid'] }
    return [head('Orders', h('a', { href: '/?cakes', target: '_blank' }, 'Shop page')), h('div', { class: 'week' }, d.days.map((x) => h('button', { class: 'day' + (x.closed ? ' shut' : ''), title: x.closed ?? '', onclick: guard(async () => { const why = prompt(x.closed ? 'Clear the text to reopen' : 'Close this day, why?', x.closed ?? ''); if (why != null) { await api('/closed', 'POST', { date: x.date, why }); await state.show() } }) }, h('small', {}, x.date.slice(5)), h('i', { style: `height:${Math.min(100, (x.used / d.capacity) * 100)}%` }), h('b', {}, x.closed ? '×' : `${x.used}/${d.capacity}`)))), table(['Ref', 'Due', 'Cake', 'For', 'Allergies', 'Price', ''], d.orders.map((o) => tr([o.ref, o.date, `${o.cake_name}, ${o.servings}${o.message ? ` “${o.message}”` : ''}`, `${o.name}, ${o.phone}`, o.allergies === 'none' ? 'none' : badge(o.allergies, 'bad'), money(o.price, d.currency), next[o.state] ? h('div', { class: 'row' }, h('button', { class: 'primary', onclick: step(o, next[o.state][0]) }, next[o.state][1]), o.state !== 'baked' && h('button', { onclick: step(o, 'decline') }, 'Decline')) : badge(o.state, o.state === 'collected' ? 'good' : 'bad')])), 'No orders yet.')]
  } },
  margins: { label: 'Margins', owner: true, async render(state) {
    const [m, d] = [await api('/margins'), await api('/kitchen')]
    return [head('Margins'), table(['Cake', 'Price', 'Margin at 12 servings', 'Notice'], d.cakes.map((c) => tr([c.name, money(c.price, d.currency), badge(money(c.margin, d.currency), c.margin > c.price * 0.3 ? 'good' : 'bad'), `${c.notice} days`])), ''), h('h2', {}, 'Collected in 90 days'), table(['Cake', 'Sold', 'Takings', 'Margin'], m.map((r) => tr([r.name, r.sold, money(r.takings, d.currency), money(r.margin, d.currency)])), 'Nothing collected yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Cake', input('name', { required: true })), field('Price for 12', input('price', { type: 'number', step: '0.01', required: true })), field('Per extra serving', input('per_serving', { type: 'number', step: '0.01', value: 2.5 }))), h('div', { class: 'row' }, field('Ingredients cost', input('ingredients', { type: 'number', step: '0.01', required: true })), field('Hours', input('hours', { type: 'number', step: '0.25', value: 2 })), field('Capacity points', input('points', { type: 'number', value: 3 })), field('Notice days', input('notice', { type: 'number', value: 3 }))), field('Description', input('about', { required: true }))], 'Add or update cake', async (v) => { await api('/cakes', 'POST', { ...v, price: toCents(v.price), per_serving: toCents(v.per_serving), ingredients: toCents(v.ingredients), hours: Number(v.hours), points: Number(v.points), notice: Number(v.notice) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    const num = (k, label) => field(label, input(k, { type: 'number', value: s[k] }))
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Bakery'), form([field('Name', input('bakery', { value: s.bakery, required: true })), h('div', { class: 'row' }, num('capacity', 'Points a day'), num('depositPct', 'Deposit, percent'), num('holdDays', 'Days to pay it')), h('div', { class: 'row' }, num('hourly', 'Your hour is worth, cents'), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Sweetmargin', screens, load: async () => { const s = await api('/settings'); return { title: s.bakery, ...s } } })
guard(() => (q.has('cakes') ? shopPage() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
