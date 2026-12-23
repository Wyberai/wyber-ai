import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { ready: 'good', 'on stand': 'warn', sold: '', 'held for police': 'bad' }
const ride = () => h('div', { class: 'ride' }, h('div', { class: 'bike' }, h('i', { class: 'wheel back' }), h('i', { class: 'wheel front' }), h('b'), h('s')))

async function bikesPage() {
  const d = await api('/public/bikes')
  const book = (b) => () => { const x = dialog(`Ride the ${b.make}`, form([h('div', { class: 'row' }, field('Day', input('date', { type: 'date', min: d.today, value: d.today })), field('Time', select('hour', d.hours.map((v) => [String(v), `${v}:00`]), String(d.hours.at(-1))))), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Book the ride', async (v) => { const r = await api('/public/ride', 'POST', { ...v, hour: Number(v.hour), bike: b.id }); x.close(); location.search = '?mine=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, ride(), h('h1', {}, d.shop), h('p', {}, `Second-hand bikes, checked on ${d.checks} points, with a free first service.`), h('div', { class: 'yard' }, d.bikes.map((b, i) => h('article', { class: 'card stack bikecard', style: `--i:${i}` }, h('small', {}, `${b.kind} · ${b.size} · ${b.fits}`), h('h2', {}, b.make), h('small', {}, b.colour), h('b', {}, money(b.price, d.currency)), badge(b.stage === 'on stand' ? `on the stand ${b.checks}/${d.checks}` : b.stage, tone[b.stage]), b.stage === 'ready' && h('button', { class: 'primary', onclick: book(b) }, 'Test ride'))), !d.bikes.length && h('p', {}, 'New bikes on the stand soon.'))))
}
async function minePage(token, given) {
  const d = given ?? await api('/public/mine/' + token)
  const body = d.kind === 'ride'
    ? [h('h1', {}, d.make), h('p', {}, `Test ride on ${d.date} at ${d.hour}:00. Bring photo ID.`), badge(d.state, d.state === 'booked' ? 'good' : 'warn'), d.state === 'booked' && h('button', { onclick: guard(async () => minePage(token, await api(`/public/mine/${token}/cancel`, 'POST', {}))) }, 'Cancel')]
    : [h('h1', {}, d.make), h('p', {}, `${d.colour} · frame ${d.frame} · ${money(d.price, d.currency)} on ${d.at}`), h('ul', {}, d.checks.map((c) => h('li', {}, c))), badge(d.serviced ? `free service done ${d.serviced}` : `free service until ${d.service_by}`, 'good')]
  swap(root, h('div', { class: 'page stack' }, ride(), h('div', { class: 'card stack' }, h('p', {}, d.shop), body)))
}

const screens = {
  stand: { label: 'Stand', async render(state) {
    const d = await api('/yard')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const sell = (b) => () => { const x = dialog(`Sell ${b.make}, ${money(b.price, d.currency)}`, form([field('Buyer', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Sold', async (v) => { await post(`/bikes/${b.id}/sell`, v); x.close() })) }
    const open = d.bikes.filter((b) => b.state !== 'sold')
    return [head('Stand', h('a', { href: '/?bikes', target: '_blank' }, 'Shop page')), h('div', { class: 'yard' }, open.map((b) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('b', {}, b.make), badge(b.state, tone[b.state])), h('small', {}, `${b.frame} · ${b.size} · from ${b.seller}`), b.state === 'on stand' && h('div', { class: 'stack' }, d.stand.map((s) => { const box = h('input', { type: 'checkbox', checked: b.done.includes(s) }); box.addEventListener('change', guard(() => post(`/bikes/${b.id}/stand`, { done: box.checked ? [...b.done, s] : b.done.filter((x) => x !== s) }))); return h('label', { class: 'row' }, box, s) })), b.state === 'ready' && h('button', { class: 'primary', onclick: sell(b) }, 'Sell')))), h('h2', {}, 'Test rides'), table(['Day', 'Time', 'Bike', 'Rider'], d.rides.map((r) => tr([r.date, `${r.hour}:00`, r.make, `${r.name}, ${r.email}`])), 'None booked.'), h('h2', {}, 'Buy a bike in'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Frame number', input('frame', { required: true })), field('Make and model', input('make', { required: true })), field('Type', input('kind', { value: 'Hybrid' }))), h('div', { class: 'row' }, field('Frame size', input('size', { value: 'M' })), field('Colour', input('colour', { required: true })), field('Fits riders', input('fits', { value: '165-180 cm' }))), h('div', { class: 'row' }, field('Seller', input('seller', { required: true })), field('ID you saw', input('seller_id', { required: true })), field('Paid', input('cost', { type: 'number', step: '0.01', required: true })), field('Sell at', input('price', { type: 'number', step: '0.01', required: true })))], 'Check frame and buy in', async (v) => { await post('/bikes', { ...v, cost: toCents(v.cost), price: toCents(v.price) }); toast('Bought in') }))]
  } },
  sales: { label: 'Sales', async render(state) {
    const d = await api('/yard')
    return [head('Sales'), table(['Day', 'Bike', 'Frame', 'Buyer', 'Price', 'Margin', 'Free service'], d.sales.map((s) => tr([s.at, s.make, s.frame, s.name, money(s.price, d.currency), money(s.price - s.cost, d.currency), s.serviced ?? h('button', { onclick: guard(async () => { await api(`/sales/${s.id}/serviced`, 'POST', {}); await state.show() }) }, `Done (by ${s.service_by})`)])), 'No sales yet.'), h('h2', {}, 'Stolen list'), table(['Frame', 'Note', 'Added'], d.stolen.map((s) => tr([s.frame, s.note, s.at])), 'Empty.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Frame number', input('frame', { required: true })), field('Source', input('note', { required: true })))], 'Add to stolen list', async (v) => { const r = await api('/stolen', 'POST', v); await state.show(); toast(r.inStock ? 'We have it: held for police' : r.sold ? 'We sold this frame. Ring the police.' : 'Added', r.inStock || r.sold ? 'bad' : '') }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Test ride hours', input('hours', { value: s.hours })), field('Free service within, days', input('serviceDays', { type: 'number', value: s.serviceDays })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Bikeyard', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('bikes') ? bikesPage() : q.has('mine') ? minePage(q.get('mine')) : app.show()))()
