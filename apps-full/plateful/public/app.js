import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { cooking: 'warn', ready: 'good', gone: '' }
const stars = (r) => (r.n ? `★ ${r.avg} (${r.n})` : 'new cook')

async function feedPage() {
  const f = await api('/public/feed')
  const reserve = (m) => () => { const d = dialog(`${m.name} from ${m.cook}`, form([h('p', {}, `Contains: ${m.allergens}`), field('Portions', select('qty', Array.from({ length: Math.min(4, m.left) }, (_, i) => [i + 1, String(i + 1)]), 1)), field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Reserve, pay your cook', async (v) => { const r = await api('/public/reserve', 'POST', { ...v, qty: Number(v.qty), meal: m.id }); d.close(); location.search = '?plate=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, f.circle), h('p', {}, 'Cooked at home nearby. ', h('a', { href: '/?join' }, 'Cook for your neighbours')), h('div', { class: 'table' }, f.meals.map((m, i) => h('article', { class: 'plate ' + m.stage, style: `--i:${i}` }, m.stage !== 'gone' && h('div', { class: 'steam' }, h('i'), h('i'), h('i')), h('h2', {}, m.name), h('p', {}, m.about), h('small', {}, `${m.cook}, ${m.area} · ${stars(m.rating)}`), h('small', {}, `${m.date === f.today ? 'Today' : m.date}, ${m.opens} to ${m.closes} · contains ${m.allergens}`), h('div', { class: 'row' }, h('b', {}, money(m.price, f.currency)), badge(m.left ? `${m.left} left` : 'gone', tone[m.stage]), m.left > 0 && h('button', { class: 'primary', onclick: reserve(m) }, 'Reserve')))), !f.meals.length && h('p', {}, 'No pots on yet today.'))))
}
function joinPage() {
  swap(root, h('div', { class: 'page card stack' }, h('h1', {}, 'Cook for your neighbours'), form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Neighbourhood (shown to everyone)', input('area', { required: true })), field('Collection address (shown only to people who reserve)', input('address', { required: true })), field('Food registration number', input('registration', { required: true }))], 'Apply', async (v) => { await api('/public/apply', 'POST', v); swap(root, h('div', { class: 'page card' }, h('h1', {}, 'Thank you'), h('p', {}, 'Your kitchen link is in your email.'))) })))
}
async function cookPage(token, given) {
  const k = given ?? await api('/public/cook/' + token)
  const send = async (body) => cookPage(token, await api('/public/cook/' + token, 'POST', body))
  swap(root, h('div', { class: 'page stack' }, h('p', {}, k.circle), h('h1', {}, `${k.name}'s kitchen`), h('p', {}, badge(k.state, k.state === 'approved' ? 'good' : 'warn'), ' ', stars(k.rating)), k.state === 'approved' && h('div', { class: 'card' }, h('h2', {}, 'Put a pot on'), form([h('div', { class: 'row' }, field('Meal', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Portions', input('portions', { type: 'number', value: 6 }))), h('div', { class: 'row' }, field('Day', input('date', { type: 'date', value: k.today, min: k.today })), field('From', input('opens', { type: 'time', value: '18:00' })), field('To', input('closes', { type: 'time', value: '20:00' }))), field('Description', input('about', { required: true })), field('Allergens', input('allergens', { required: true }))], 'Offer it', (v) => send({ ...v, action: 'post', price: toCents(v.price), portions: Number(v.portions) }))), k.meals.map((m) => h('div', { class: 'card stack' }, h('h2', {}, m.name), h('small', {}, `${m.date} ${m.opens} to ${m.closes} · ${money(m.price, k.currency)}`), m.off && badge('withdrawn', 'bad'), table(['Who', 'Portions', ''], m.plates.map((p) => tr([p.name, p.qty, p.state === 'reserved' ? h('button', { class: 'primary', onclick: guard(() => send({ action: 'collected', plate: p.id })) }, 'Collected') : h('span', {}, p.stars ? `${'★'.repeat(p.stars)} ${p.words}` : 'collected')])), 'No reservations yet.'), !m.off && !m.over && h('button', { onclick: guard(async () => { if (confirm('Withdraw this meal and tell everyone?')) await send({ action: 'withdraw', meal: m.id }) }) }, 'Withdraw')))))
}
async function platePage(token, given) {
  const p = given ?? await api('/public/plate/' + token)
  const send = async (body) => platePage(token, await api('/public/plate/' + token, 'POST', body))
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, p.circle), h('h1', {}, `${p.qty} × ${p.meal}`), badge(p.state, p.state === 'cancelled' ? 'bad' : 'good'), h('p', {}, `${p.cook} · ${p.date}, ${p.opens} to ${p.closes}`), p.address && h('p', {}, h('b', {}, p.address)), h('p', {}, `Pay ${money(p.total, p.currency)} when you collect.`), p.state === 'reserved' && h('button', { onclick: guard(async () => { if (confirm('Give up your plate?')) await send({ action: 'cancel' }) }) }, 'Cancel'), p.state === 'collected' && !p.stars && form([field('Stars', select('stars', [5, 4, 3, 2, 1].map((n) => [n, '★'.repeat(n)]), 5)), field('A word for the cook', input('words'))], 'Send', (v) => send({ action: 'review', stars: Number(v.stars), words: v.words })), p.stars && h('p', {}, '★'.repeat(p.stars))))
}

const screens = {
  kitchens: { label: 'Kitchens', async render(state) {
    const d = await api('/circle')
    const set = (c, s) => guard(async () => { await api('/cooks/' + c.id, 'POST', { state: s }); await state.show() })
    return [head('Kitchens', h('a', { href: '/?eat', target: '_blank' }, 'Neighbour page'), h('a', { href: '/?join', target: '_blank' }, 'Cook sign-up')), table(['Cook', 'Area', 'Registration', 'Rating', 'State', ''], d.cooks.map((c) => tr([c.name, c.area, c.registration, stars(c.rating), badge(c.state, c.state === 'approved' ? 'good' : 'warn'), state.me.role === 'owner' ? (c.state === 'approved' ? h('button', { onclick: set(c, 'paused') }, 'Pause') : h('button', { class: 'primary', onclick: set(c, 'approved') }, 'Approve')) : ''])), 'No cooks have applied.'), d.poor.length > 0 && [h('h2', {}, 'Reviews to look into'), table(['Meal', 'Cook', 'Stars', 'Said'], d.poor.map((r) => tr([r.name, r.cook, r.stars, r.words])), '')]]
  } },
  today: { label: 'On offer', async render() {
    const d = await api('/circle')
    return [head('On offer'), h('div', { class: 'stats' }, stat('Plates, 30 days', d.month.plates), stat('Value', money(d.month.value, d.currency)), stat(`Circle share at ${d.fee}%`, money(Math.round(d.month.value * d.fee / 100), d.currency))), table(['Meal', 'Cook', 'Day', 'Left', ''], d.meals.map((m) => tr([m.name, m.cook, m.date, m.left, badge(m.stage, tone[m.stage])])), 'Nothing on offer.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Circle'), form([field('Name', input('circle', { value: s.circle, required: true })), h('div', { class: 'row' }, field('Circle share, percent', input('fee', { type: 'number', value: s.fee })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Plateful', screens, load: async () => { const s = await api('/settings'); return { title: s.circle, ...s } } })
guard(() => (q.has('eat') ? feedPage() : q.has('join') ? joinPage() : q.has('cook') ? cookPage(q.get('cook')) : q.has('plate') ? platePage(q.get('plate')) : app.show()))()
