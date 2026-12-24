import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { hot: 'good', popular: 'warn', off: 'bad', queued: 'warn', steaming: 'warn', ready: 'good', collected: 'good', cancelled: 'bad', expired: 'bad' }
const steamer = () => h('div', { class: 'steamer' }, [0, 1, 2, 3].map((i) => h('i', { style: `--i:${i}` })), h('span', {}, '🥟🥟🥟'), h('b'), h('b'))

function basket(plates, sauces, currency) {
  return plates.map((p) => [p, input('q' + p.id, { type: 'number', min: 0, value: 0, disabled: p.stage === 'off' }), select('s' + p.id, sauces.map((s) => [s, s]), sauces[0])])
}
const lines = (rows) => rows.filter(([, q]) => Number(q.value) > 0).map(([p, q, s]) => ({ plate: p.id, qty: Number(q.value), sauce: s.value }))

async function menuPage() {
  const d = await api('/public/menu')
  const rows = basket(d.plates, d.sauces, d.currency)
  swap(root, h('div', { class: 'page stack' }, steamer(), h('h1', {}, d.shop), h('p', {}, d.open ? `About ${d.wait} minutes right now.` : 'Closed just now.'), d.ready.length > 0 && h('p', { class: 'card' }, `Ready to collect: ${d.ready.map((n) => '#' + n).join(', ')}`), form([h('div', { class: 'menu' }, rows.map(([p, q, s], i) => h('article', { class: 'card stack', style: `--i:${i}` }, h('h2', {}, p.name), h('small', {}, p.about), p.vegetarian ? badge('veg', 'good') : null, h('div', { class: 'row' }, h('b', {}, money(p.price, d.currency)), badge(p.stage, tone[p.stage])), p.stage !== 'off' && h('div', { class: 'row' }, field('Plates', q), field('Sauce', s))))), d.open && h('div', { class: 'card row' }, field('Name', input('name', { required: true })), field('Note', input('note')))], d.open ? 'Order' : 'Closed', async (v) => { const r = await api('/public/order', 'POST', { name: v.name, note: v.note, lines: lines(rows) }); location.search = '?order=' + r.token })))
}
async function orderPage(token) {
  const o = await api('/public/order/' + token)
  swap(root, h('div', { class: 'page stack' }, steamer(), h('div', { class: `number ${o.state}` }, h('small', {}, o.shop), h('b', {}, '#' + o.number), badge(o.state, tone[o.state])), h('div', { class: 'card stack' }, o.state === 'queued' && h('p', {}, `${o.ahead} order(s) ahead · about ${o.quoted} minutes`), o.lines.map((l) => h('p', {}, `${l.qty} × ${l.name}, ${l.sauce}`)), h('b', {}, `${money(o.total, o.currency)}${o.paid ? ' paid' : ' at the counter'}`), o.state === 'queued' && !o.paid && h('button', { onclick: guard(async () => { await api(`/public/order/${token}/cancel`, 'POST', {}); await orderPage(token) }) }, 'Cancel'))))
  if (['queued', 'steaming'].includes(o.state)) setTimeout(guard(() => orderPage(token)), 15000)
}

const screens = {
  kitchen: { label: 'Kitchen', async render(state) {
    const d = await api('/kitchen')
    const post = (path, body = {}) => guard(async () => { await api(path, 'POST', body); await state.show() })
    const sell = () => { const rows = basket(d.plates, d.sauces, d.currency); const x = dialog('Counter order', form([rows.filter(([p]) => p.stage !== 'off').map(([p, q, s]) => h('div', { class: 'row' }, h('span', {}, p.name), q, s)), field('Name', input('name', { value: 'Counter', required: true }))], 'Send to kitchen', async (v) => { const r = await api('/counter', 'POST', { name: v.name, lines: lines(rows) }); x.close(); toast(`#${r.number}`); await state.show() })) }
    return [head('Kitchen', h('button', { class: 'primary', onclick: sell }, 'Counter order'), h('a', { href: '/?menu', target: '_blank' }, 'Menu page')), h('div', { class: 'tickets' }, d.tickets.map((t) => h('article', { class: `card stack ${t.state}` }, h('div', { class: 'row' }, h('span', { class: 'big' }, '#' + t.number), h('b', {}, t.name), badge(t.state, tone[t.state]), h('small', {}, `${t.age} min`)), t.lines.map((l) => h('b', {}, `${l.qty} × ${l.name} · ${l.sauce}`)), t.note && h('small', {}, t.note), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: post(`/tickets/${t.id}/next`) }, { queued: 'Into steamer', steaming: 'Ready', ready: 'Collected' }[t.state]), !t.paid && h('button', { onclick: post(`/tickets/${t.id}/paid`) }, `Paid ${money(t.total, d.currency)}`)))), !d.tickets.length && h('p', { class: 'muted' }, 'Steamers are empty.'))]
  } },
  day: { label: 'Menu and day', async render(state) {
    const d = await api('/kitchen')
    const set = (p, v, stock) => guard(async () => { await api(`/plates/${p.id}/state`, 'POST', { state: v, stock }); await state.show() })
    return [head('Menu and day'), h('div', { class: 'row' }, stat('Taken today', money(d.takings.total, d.currency)), stat('Orders paid', d.takings.orders), stat('Top plate', d.takings.sold[0]?.name ?? '-')), table(['Plate', 'Price', 'State', 'Plates left', ''], d.plates.map((p) => { const st = select('state', ['hot', 'popular', 'off'].map((v) => [v, v]), p.state), left = input('stock', { type: 'number', value: p.stock ?? '', placeholder: 'no limit' }); return tr([p.name, money(p.price, d.currency), st, left, h('button', { onclick: () => set(p, st.value, left.value === '' ? '' : Number(left.value))() }, 'Set')]) }), 'No plates.'), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Plate', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Minutes to steam', input('minutes', { type: 'number', value: 10 })), h('label', { class: 'row' }, input('vegetarian', { type: 'checkbox' }), 'Veg')), field('About', input('about', { required: true }))], 'Add or update plate', async (v) => { await api('/plates', 'POST', { ...v, price: toCents(v.price), minutes: Number(v.minutes), vegetarian: !!v.vegetarian }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Counter'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Online ordering', select('open', [['1', 'Open'], ['0', 'Closed']], s.open)), field('Plates steaming at once', input('steamers', { type: 'number', value: s.steamers })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Momo Counter', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('menu') ? menuPage() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
