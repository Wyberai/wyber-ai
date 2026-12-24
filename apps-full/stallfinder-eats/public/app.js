import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { parked: 'good', moving: 'warn', closed: 'bad' }
const truckArt = () => h('div', { class: 'road' }, h('span', { class: 'van' }, '🚚'), h('i'))

async function findPage() {
  const d = await api('/public/trucks')
  const follow = (t) => () => { const x = dialog(`Follow ${t.name}`, form([field('Email me when they park up', input('email', { type: 'email', required: true }))], 'Follow', async (v) => { await api('/public/follow', 'POST', { truck: t.id, email: v.email }); x.close(); toast('Done') })) }
  const open = d.trucks.filter((t) => t.where)
  swap(root, h('div', { class: 'page stack' }, truckArt(), h('h1', {}, d.market), h('p', {}, `Food trucks, where they are at ${d.at}.`), h('div', { class: 'map' }, open.map((t) => h('span', { class: `pin ${t.state}`, style: `left:${t.where.x}%;top:${t.where.y}%`, title: `${t.name}: ${t.where.pitch}` }, t.name))), h('div', { class: 'trucks' }, [...d.trucks].sort((a, b) => (a.state === 'closed') - (b.state === 'closed')).map((t) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, t.name), badge(t.state, tone[t.state])), h('small', {}, t.food), t.where && h('b', {}, `${t.where.pitch}, ${t.where.starts}–${t.where.ends}`), t.note && h('small', {}, t.note), table(['Dish', 'Price'], t.menu.map((i) => tr([`${i.name}${i.veg ? ' 🌱' : ''}${i.sold_out ? ' (sold out)' : ''}`, money(i.price, d.currency)])), 'Menu coming.'), h('button', { onclick: follow(t) }, 'Follow')))), d.week.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Coming up'), table(['Day', 'Time', 'Truck', 'Pitch'], d.week.map((s) => tr([s.date, `${s.starts}–${s.ends}`, s.truck, s.pitch])), ''))))
}
async function truckPage(token, given) {
  const t = given ?? await api('/public/truck/' + token)
  const send = async (body) => truckPage(token, await api('/public/truck/' + token, 'POST', body))
  const act = (body) => guard(() => send(body))
  swap(root, h('div', { class: 'page stack' }, h('p', {}, t.market), h('h1', {}, t.name), h('div', { class: 'row' }, badge(t.suspended ? 'suspended' : t.now.state, t.suspended ? 'bad' : tone[t.now.state]), h('small', {}, `${t.followers} follower(s) · hygiene to ${t.hygiene_until}`)), h('div', { class: 'card stack' }, t.now.spot && h('b', {}, `${t.now.spot.pitch_name}, ${t.now.spot.starts}–${t.now.spot.ends}`), h('div', { class: 'row' }, t.now.state === 'moving' && h('button', { class: 'primary big', onclick: act({ action: 'arrive' }) }, 'I am parked up'), t.now.state === 'parked' && h('button', { class: 'big', onclick: act({ action: 'leave' }) }, 'Packing up')), t.now.state === 'moving' && form([field('Running late? Tell people', input('note', { required: true }))], 'Post note', (v) => send({ action: 'late', note: v.note }))), h('div', { class: 'card stack' }, h('h2', {}, 'Menu'), table(['Dish', 'Price', ''], t.menu.map((i) => tr([i.name, money(i.price, t.currency), h('button', { onclick: act({ action: 'soldout', item: i.id }) }, i.sold_out ? 'Back on' : 'Sold out')])), 'No dishes yet.'), form([h('div', { class: 'row' }, field('Dish', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), h('label', { class: 'row' }, input('veg', { type: 'checkbox' }), 'Vegetarian'))], 'Save dish', (v) => send({ action: 'item', name: v.name, price: toCents(v.price), veg: !!v.veg }))), h('div', { class: 'card stack' }, h('h2', {}, 'Pitches'), table(['Day', 'Time', 'Pitch', 'Fee', ''], t.spots.map((s) => tr([s.date, `${s.starts}–${s.ends}`, s.pitch_name, money(s.fee, t.currency), s.arrived ? '' : h('button', { onclick: act({ action: 'cancel', spot: s.id }) }, 'Cancel')])), 'Nothing booked.'), form([h('div', { class: 'row' }, field('Pitch', select('pitch', t.pitches.map((p) => [p.id, `${p.name}, ${money(p.fee, t.currency)}`]), t.pitches[0]?.id)), field('Day', input('date', { type: 'date', value: t.today, min: t.today })), field('From', input('starts', { type: 'time', value: '11:00' })), field('To', input('ends', { type: 'time', value: '15:00' })))], 'Book pitch', (v) => send({ action: 'book', ...v })))))
}
async function unfollowPage(token) {
  await api('/public/unfollow/' + token, 'POST', {})
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, 'Stopped'), h('p', {}, 'You will not get those emails again.')))
}

const screens = {
  today: { label: 'Pitches', async render(state) {
    const d = await api('/market')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    return [head('Pitches', h('a', { href: '/?find', target: '_blank' }, 'Public page')), table(['Day', 'Time', 'Pitch', 'Truck', 'Arrived', 'Left', 'Fee'], d.spots.filter((s) => s.date >= d.today).map((s) => tr([s.date, `${s.starts}–${s.ends}`, s.pitch_name, s.truck_name, s.arrived ?? '', s.left_at ?? '', money(s.fee, d.currency)])), 'Nothing booked.'), h('h2', {}, 'Fees owing'), table(['Truck', 'Days', 'Total', ''], d.owing.map((o) => tr([o.name, o.days, money(o.total, d.currency), h('button', { onclick: guard(() => post(`/trucks/${o.id}/paid`)) }, 'Received')])), 'Nothing owing.'), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Pitch', input('name', { required: true })), field('Area', input('area', { required: true })), field('Day fee', input('fee', { type: 'number', step: '0.01', required: true })), field('Map across %', input('x', { type: 'number', value: 50 })), field('Map down %', input('y', { type: 'number', value: 50 })))], 'Add or update pitch', (v) => post('/pitches', { ...v, fee: toCents(v.fee), x: Number(v.x), y: Number(v.y) })))]
  } },
  trucks: { label: 'Trucks', async render(state) {
    const d = await api('/market')
    const post = async (path, body) => { const r = await api(path, 'POST', body); await state.show(); return r }
    return [head('Trucks'), table(['Truck', 'Food', 'Email', 'Hygiene until', 'Now', ''], d.trucks.map((t) => tr([t.name, t.food, t.email, badge(t.hygiene_until, t.expiring ? 'bad' : ''), badge(t.suspended ? 'suspended' : t.state, t.suspended ? 'bad' : tone[t.state]), h('button', { onclick: guard(() => post(`/trucks/${t.id}/suspend`, { on: !t.suspended })) }, t.suspended ? 'Restore' : 'Suspend')])), 'No trucks yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Truck', input('name', { required: true })), field('Food', input('food', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Hygiene certificate until', input('hygiene_until', { type: 'date', required: true })))], 'Add or update truck', async (v) => { const r = await post('/trucks', v); dialog('Their truck page', h('p', {}, `${location.origin}/?truck=${r.token}`)) }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Market'), form([field('Name', input('market', { value: s.market, required: true })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Stallfinder Eats', screens, load: async () => { const s = await api('/settings'); return { title: s.market, ...s } } })
guard(() => (q.has('find') ? findPage() : q.has('truck') ? truckPage(q.get('truck')) : q.has('unfollow') ? unfollowPage(q.get('unfollow')) : app.show()))()
