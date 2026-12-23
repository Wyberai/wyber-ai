import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, downloadCsv, adminCards, shell } from '/ui.js'

const root = $('#root')
const boxArt = () => h('div', { class: 'lunchbox' }, ['🥗', '🥪', '🍜'].map((e, i) => h('span', { style: `--i:${i}` }, e)))
const dishCard = (d, currency, i, ...more) => h('article', { class: 'card stack dish', style: `--i:${i}` }, h('h2', {}, d.name), h('p', {}, d.about), d.tags && badge(d.tags, 'good'), h('b', {}, money(d.price, currency)), ...more)

async function menuPage() {
  const d = await api('/public/menu')
  swap(root, h('div', { class: 'page stack' }, boxArt(), h('h1', {}, d.kitchen), h('p', {}, `One basket for the office. Orders close at ${d.cutoff}:00.`), h('div', { class: 'menu' }, d.menu.map((x, i) => dishCard(x, d.currency, i, x.state === 'pre-order' && badge('order a day ahead', 'warn'))))))
}
async function officePage(token, date = '', given) {
  const d = given ?? await api(`/public/office/${token}${date ? '?date=' + date : ''}`)
  const send = async (body) => officePage(token, d.date, await api('/public/office/' + token, 'POST', { ...body, date: d.date }))
  const when = input('date', { type: 'date', value: d.date, min: d.today })
  when.addEventListener('change', () => guard(() => officePage(token, when.value))())
  const mine = input('person', { value: localStorage.getItem('lunch-name') ?? '', placeholder: 'Your name' })
  const add = (dish) => guard(async () => { if (!mine.value.trim()) return toast('Type your name first', 'bad'); localStorage.setItem('lunch-name', mine.value); await send({ action: 'add', dish: dish.id, person: mine.value }); toast('In the basket') })
  swap(root, h('div', { class: 'page stack' }, h('p', {}, d.kitchen), h('h1', {}, d.office), h('div', { class: 'card row' }, field('Lunch for', when), field('I am', mine), badge(d.state === 'open' ? `open until ${d.cutoff}:00` : d.state, d.state === 'open' ? 'good' : 'warn'), d.allowance > 0 && h('small', {}, `Company covers ${money(d.allowance, d.currency)}`)), h('h2', {}, 'The basket'), table(['Who', 'Lunch', 'Price', ''], d.picks.map((p) => tr([p.person, p.dish_name, money(p.price, d.currency), d.state === 'open' ? h('button', { onclick: guard(() => send({ action: 'remove', pick: p.id })) }, 'Remove') : ''])), 'Empty so far.'), h('p', {}, `${d.bill.meals} meals · company ${money(d.bill.company, d.currency)} with delivery${d.bill.own ? ` · ${money(d.bill.own, d.currency)} paid by individuals` : ''}`), d.state === 'open' && h('div', { class: 'menu' }, d.menu.map((x, i) => dishCard(x, d.currency, i, h('button', { class: 'primary', onclick: add(x) }, 'Add'))))))
}

const screens = {
  kitchen: { label: 'Kitchen', async render(state) {
    const d = await api('/kitchen' + (state.date ? '?date=' + state.date : ''))
    const when = input('date', { type: 'date', value: d.date })
    when.addEventListener('change', async () => { state.date = when.value; await state.show() })
    return [head('Kitchen', when, h('button', { onclick: () => window.print() }, 'Print labels'), h('a', { href: '/?menu', target: '_blank' }, 'Menu page')), h('div', { class: 'row' }, d.totals.map((t) => h('span', { class: 'count' }, h('b', {}, t.n), t.name))), d.tickets.map((t) => h('section', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, t.name), h('small', {}, t.address), badge(t.state, t.state === 'sent' ? 'good' : 'warn'), t.state === 'closed' && h('button', { class: 'primary', onclick: guard(async () => { await api(`/baskets/${t.id}/send`, 'POST', { date: d.date }); await state.show() }) }, 'Sent')), h('div', { class: 'labels' }, t.picks.map((p) => h('div', { class: 'label' }, h('b', {}, p.person), h('span', {}, p.dish_name), p.note && h('small', {}, p.note), h('small', {}, t.name)))))), !d.tickets.length && h('p', { class: 'muted' }, 'No baskets for this day.')]
  } },
  offices: { label: 'Offices', async render(state) {
    const d = await api('/kitchen')
    const boss = state.me.role === 'owner'
    const st = boss ? await api('/statement') : []
    return [head('Offices', boss && h('button', { onclick: () => downloadCsv('statement.csv', [['Office', 'Days', 'Meals', 'Total'], ...st.map((s) => [s.office, s.days, s.meals, (s.total / 100).toFixed(2)])]) }, 'Download statement')), table(['Company', 'Address', 'Allowance', 'Order link'], d.offices.map((o) => tr([o.name, o.address, o.allowance ? money(o.allowance, d.currency) : 'all of it', h('a', { href: '/?office=' + o.link, target: '_blank' }, 'open')])), 'No offices yet.'), boss && h('h2', {}, 'This month'), boss && table(['Office', 'Days', 'Meals', 'To bill'], st.map((s) => tr([s.office, s.days, s.meals, money(s.total, d.currency)])), ''), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Company', input('name', { required: true })), field('Address', input('address', { required: true }))), h('div', { class: 'row' }, field('Billing email', input('email', { type: 'email', required: true })), field('Allowance a person (0 = all)', input('allowance', { type: 'number', step: '0.01', value: 8 })))], 'Add or update office', async (v) => { await api('/offices', 'POST', { ...v, allowance: toCents(v.allowance) }); await state.show() })), h('h2', {}, 'Menu'), table(['Dish', 'Price', 'State'], d.dishes.map((x) => tr([x.name, money(x.price, d.currency), x.state])), ''), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Dish', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('State', select('state', [['today', 'Today'], ['pre-order', 'Pre-order'], ['off', 'Off']], 'today'))), h('div', { class: 'row' }, field('What is in it', input('about', { required: true })), field('Tags', input('tags')))], 'Add or update dish', async (v) => { await api('/dishes', 'POST', { ...v, price: toCents(v.price) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Kitchen'), form([field('Name', input('kitchen', { value: s.kitchen, required: true })), h('div', { class: 'row' }, field('Cut-off hour', input('cutoff', { type: 'number', value: s.cutoff })), field('Delivery fee, cents', input('delivery', { type: 'number', value: s.delivery })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Desk Lunch', screens, load: async () => { const s = await api('/settings'); return { title: s.kitchen, ...s } } })
guard(() => (q.has('menu') ? menuPage() : q.has('office') ? officePage(q.get('office')) : app.show()))()
