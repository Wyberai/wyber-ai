import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { landed: 'good', limited: 'warn', gone: '' }
const kg = (g) => `${(g / 1000).toFixed(g % 1000 ? 2 : 0)} kg`

async function shopPage() {
  const s = await api('/public/catch')
  const reserve = (l) => () => { const d = dialog(`${l.species} from the ${l.boat_name}`, form([h('div', { class: 'row' }, field('Grams', input('grams', { type: 'number', value: Math.min(500, l.left), min: 200, max: l.left, step: 50 })), field('How', select('prep', ['whole', 'gutted', 'filleted', 'portioned'].map((p) => [p, p]), 'filleted'))), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Hold it for me today', async (v) => { const r = await api('/public/reserve', 'POST', { ...v, grams: Number(v.grams), landing: l.id }); d.close(); location.search = '?parcel=' + r.token })) }
  swap(root, h('div', {}, h('div', { class: 'sea' }, h('span', { class: 'boat' }, '⛵'), h('h1', {}, s.shop), h('i', { class: 'wave a' }), h('i', { class: 'wave b' })), h('div', { class: 'page slate' }, s.catch.map((l, i) => h('article', { class: 'card stack' + (l.stage === 'gone' ? ' gone' : ''), style: `--i:${i}` }, h('h2', {}, l.species), h('p', {}, `${l.boat_name} · ${l.method} · ${l.ground}`), h('div', { class: 'row' }, h('b', {}, `${money(l.price_kg, s.currency)} a kg`), badge(l.stage === 'gone' ? 'gone' : `${kg(l.left)} left`, tone[l.stage])), h('small', {}, `Lot ${l.lot}, landed ${l.date}`), l.stage !== 'gone' && h('button', { class: 'primary', onclick: reserve(l) }, 'Reserve'))), !s.catch.length && h('p', {}, 'No boats in yet. Come back after the tide.'))))
}
async function parcelPage(token) {
  const p = await api('/public/parcel/' + token)
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, p.shop), h('h1', {}, p.ref), h('b', {}, `${p.species}, ${kg(p.grams)}, ${p.prep}`), h('p', {}, `${money(p.total, p.currency)} · ${p.state}`), h('h2', {}, 'Where it came from'), h('p', {}, `${p.boat} (${p.reg}), skipper ${p.skipper}. ${p.method}, ${p.ground}. Landed ${p.landed}, lot ${p.lot}.`)))
}

const screens = {
  counter: { label: 'Counter', async render(state) {
    const d = await api('/counter')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const weigh = (o) => () => { const x = dialog(`${o.ref} ${o.species}`, form([field('Weighed, grams', input('grams', { type: 'number', value: o.grams }))], 'Collected and paid', async (v) => { await post(`/orders/${o.id}/collected`, { grams: Number(v.grams) }); x.close() })) }
    const landForm = () => { const x = dialog('New landing', form([field('Boat', select('boat', d.boats.map((b) => [b.id, b.name]), d.boats[0]?.id)), h('div', { class: 'row' }, field('Species', input('species', { required: true })), field('Method', input('method', { value: 'Handline' })), field('Where', input('ground', { required: true }))), h('div', { class: 'row' }, field('Kilos', input('kilos', { type: 'number', step: '0.1', required: true })), field('Price a kg', input('price', { type: 'number', step: '0.01', required: true })), field('Paid to boat', input('paid', { type: 'number', step: '0.01', required: true })))], 'Put on the slab', async (v) => { await api('/landings', 'POST', { ...v, grams: Math.round(Number(v.kilos) * 1000), price_kg: toCents(v.price), paid_boat: toCents(v.paid) }); x.close(); await state.show() })) }
    return [head('Counter', h('a', { href: '/?catch', target: '_blank' }, 'Shop page'), d.boats.length > 0 && h('button', { class: 'primary', onclick: landForm }, 'New landing')), h('h2', {}, 'Orders'), table(['Ref', 'Fish', 'Weight', 'Prep', 'Name', 'Total', ''], d.orders.map((o) => tr([o.ref, `${o.species} ${o.lot}`, kg(o.final_grams ?? o.grams), o.prep, o.name, money(o.total, d.currency), o.state === 'reserved' ? h('div', { class: 'row' }, h('button', { class: 'primary', onclick: weigh(o) }, 'Weigh'), h('button', { onclick: guard(() => post(`/orders/${o.id}/noshow`)) }, 'No show')) : badge(o.state, o.state === 'collected' ? 'good' : 'bad')])), 'No orders yet.'), h('h2', {}, 'On the slab'), table(['Lot', 'Fish', 'Boat', 'Landed', 'Left', ''], d.landings.map((l) => tr([l.lot, l.species, l.boat_name, kg(l.grams), badge(l.left ? kg(l.left) : 'none', tone[l.stage]), l.left > 0 && l.date < d.today ? h('button', { onclick: guard(async () => { if (confirm(`Bin ${kg(l.left)} of ${l.species}?`)) await post(`/landings/${l.id}/bin`) }) }, 'Bin') : ''])), 'Nothing landed.')]
  } },
  boats: { label: 'Boats', owner: true, async render(state) {
    const [r, d] = [await api('/boats/report'), await api('/counter')]
    return [head('Boats, last 30 days'), table(['Boat', 'Skipper', 'Landings', 'Landed', 'Binned', 'Paid', 'Taken'], r.map((b) => tr([b.name, b.skipper, b.landings, kg(b.landed), badge(kg(b.binned), b.binned ? 'warn' : 'good'), money(b.paid, d.currency), money(b.takings, d.currency)])), 'No boats yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Boat', input('name', { required: true })), field('Skipper', input('skipper', { required: true })), field('Registration', input('reg', { required: true })))], 'Add or update boat', async (v) => { await api('/boats', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Sell for, days', input('keepDays', { type: 'number', value: s.keepDays })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Harbour Catch', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('catch') ? shopPage() : q.has('parcel') ? parcelPage(q.get('parcel')) : app.show()))()
