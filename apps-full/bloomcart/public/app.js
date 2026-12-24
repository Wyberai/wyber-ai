import { $, h, api, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { available: 'good', limited: 'warn', seasonal: '' }
const NEXT = { booked: 'Made up', made: 'Send out', out: 'Delivered', failed: 'Try again' }
const posy = (colour) => h('div', { class: 'posy', style: `--petal:${colour}` }, Array.from({ length: 7 }, (_, i) => h('i', { style: `--n:${i}` })))

async function shopPage() {
  const s = await api('/public/shop')
  const order = (b) => () => {
    const windows = select('window', s.days[0].windows.map((w) => [w, w]), s.days[0].windows[0])
    const dates = select('date', s.days.map((d) => [d.date, d.date]), s.days[0].date)
    dates.addEventListener('change', () => windows.replaceChildren(...s.days.find((d) => d.date === dates.value).windows.map((w) => h('option', { value: w }, w))))
    const d = dialog(`${b.name} · ${money(b.price + s.delivery, s.currency)} delivered`, form([h('div', { class: 'row' }, field('Day', dates), field('Time', windows)), field('Who is it for', input('recipient', { required: true })), field('Delivery address', input('address', { required: true })), field('Card message', h('textarea', { name: 'card', rows: 3, maxlength: 240 })), h('div', { class: 'row' }, field('Your name', input('buyer', { required: true })), field('Your email', input('email', { type: 'email', required: true })))], 'Order, pay by invoice', async (v) => { const r = await api('/public/order', 'POST', { ...v, bouquet: b.id }); d.close(); location.search = '?order=' + r.token }))
  }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, s.shop), h('p', {}, `Delivery ${money(s.delivery, s.currency)}. Flowers made up the day they travel.`), h('div', { class: 'stall' }, s.bouquets.map((b) => h('article', { class: 'card stack' }, posy(b.colour), h('h2', {}, b.name), h('p', {}, b.about), h('small', {}, `${b.stems.join(', ')} · ${b.season}`), h('div', { class: 'row' }, h('b', {}, money(b.price, s.currency)), badge(b.stage, tone[b.stage])), b.stage !== 'seasonal' && s.days.length > 0 && h('button', { class: 'primary', onclick: order(b) }, 'Send this'))))))
}
async function orderPage(token) {
  const o = await api('/public/order/' + token)
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, o.shop), h('h1', {}, `${o.bouquet} for ${o.recipient}`), badge(o.state === 'out' ? 'on its way' : o.state, ['cancelled', 'failed'].includes(o.state) ? 'bad' : 'good'), h('p', {}, `${o.date}, ${o.window} · ${o.ref} · ${money(o.total, o.currency)}`), o.card && h('blockquote', {}, o.card), o.note && h('p', {}, o.note)))
}

const screens = {
  run: { label: 'Deliveries', async render(state) {
    const d = await api('/desk')
    const act = (o, body) => guard(async () => { await api('/orders/' + o.id, 'POST', body); await state.show() })
    const dates = [...new Set(d.orders.map((o) => o.date))]
    return [head('Deliveries', h('a', { href: '/?shop', target: '_blank' }, 'Shop page'), h('button', { onclick: () => window.print() }, 'Print')), dates.map((date) => h('section', {}, h('h2', {}, date === d.today ? `Today, ${date}` : date), h('div', { class: 'stack' }, d.orders.filter((o) => o.date === date).map((o) => h('div', { class: 'card stack' }, h('div', { class: 'row' }, h('b', {}, o.ref), h('span', {}, o.window), badge(o.state, o.state === 'delivered' ? 'good' : o.state === 'failed' ? 'bad' : '')), h('div', {}, `${o.bouquet_name} → ${o.recipient}, ${o.address}`), o.card && h('em', {}, o.card), o.note && h('small', {}, o.note), h('div', { class: 'row' }, NEXT[o.state] && h('button', { class: 'primary', onclick: act(o, { action: 'next' }) }, NEXT[o.state]), o.state === 'out' && h('button', { onclick: guard(async () => { const note = prompt('What happened?'); if (note) { await api('/orders/' + o.id, 'POST', { action: 'failed', note }); await state.show() } }) }, 'Could not deliver'), o.state === 'booked' && h('button', { onclick: act(o, { action: 'cancel' }) }, 'Cancel'))))))), !d.orders.length && h('p', { class: 'muted' }, 'No deliveries booked.')]
  } },
  stems: { label: 'Stems', async render(state) {
    const d = await api('/desk')
    return [head('Stems'), h('div', { class: 'split' }, table(['Stem', 'In the cooler'], d.stems.map((s) => tr([s.name, badge(String(s.stock), s.stock === 0 ? 'bad' : s.stock < 20 ? 'warn' : 'good')])), 'No stems yet.'), table(['Bouquet', 'Can make'], d.bouquets.map((b) => tr([b.name, b.canMake])), 'No bouquets yet.')), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Stem', input('name', { required: true })), field('Received (or minus for spoiled)', input('add', { type: 'number', required: true })))], 'Record', async (v) => { await api('/stems', 'POST', { name: v.name, add: Number(v.add) }); await state.show() })), state.me.role === 'owner' && h('div', { class: 'card' }, h('h2', {}, 'Bouquet'), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Season', input('season', { value: 'all year' })), field('Colour', input('colour', { type: 'color', value: '#c2457a' }))), field('Description', input('about', { required: true })), field('Stems, such as: 8 Rose, 5 Tulip', input('stems', { required: true }))], 'Add or update', async (v) => { await api('/bouquets', 'POST', { ...v, price: toCents(v.price) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Same day until, hour', input('sameDayUntil', { type: 'number', min: 0, max: 23, value: s.sameDayUntil })), field('Deliveries per window', input('perWindow', { type: 'number', value: s.perWindow }))), h('div', { class: 'row' }, field('Delivery, in cents', input('delivery', { type: 'number', value: s.delivery })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Bloomcart', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('shop') ? shopPage() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
