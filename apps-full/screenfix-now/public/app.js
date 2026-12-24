import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { 'same day': 'good', 'parts needed': 'warn', 'not offered': 'bad', booked: 'warn', 'waiting for part': 'bad', 'on the bench': 'warn', ready: 'good', 'not fixable': 'bad', collected: 'good', cancelled: 'bad' }
const phone = () => h('div', { class: 'phone' }, h('i'), h('b'))

async function pricePage() {
  const d = await api('/public/prices')
  const models = [...new Set(d.repairs.map((r) => r.model))]
  const out = h('div', { class: 'stack' })
  const book = (r) => () => { const x = dialog(`${r.model}: ${r.fault}`, form([h('b', {}, money(r.price, d.currency)), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Phone number we can reach you on', input('phone', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Book it in', async (v) => { const b = await api('/public/book', 'POST', { ...v, price: r.id }); x.close(); location.search = '?repair=' + b.token })) }
  const show = (model) => { out.replaceChildren(h('div', { class: 'faults' }, d.repairs.filter((r) => r.model === model).map((r) => h('article', { class: 'card stack' }, h('h2', {}, r.fault), h('p', { class: 'price' }, money(r.price, d.currency)), badge(r.today ? 'ready today' : r.stage === 'same day' ? 'tomorrow' : r.stage, r.today ? 'good' : tone[r.stage]), h('small', {}, `about ${r.minutes} minutes on the bench`), r.stage !== 'not offered' && h('button', { class: 'primary', onclick: book(r) }, 'Book'))))) }
  const pick = select('model', models.map((m) => [m, m]), models[0])
  pick.addEventListener('change', () => show(pick.value))
  show(models[0])
  swap(root, h('div', { class: 'page stack' }, phone(), h('h1', {}, d.shop), h('p', {}, `Phone repairs with a clear price. No fix, no fee. ${d.warrantyDays}-day warranty. Drop off before ${d.lastDrop} for same day.`), h('div', { class: 'card' }, field('Your phone', pick)), out))
}
async function repairPage(token, given) {
  const r = given ?? await api('/public/repair/' + token)
  const send = async (action) => { const x = await api('/public/repair/' + token, 'POST', { action }); if (x.newToken) location.search = '?repair=' + x.newToken; else await repairPage(token, x) }
  swap(root, h('div', { class: 'page stack' }, phone(), h('div', { class: 'card stack' }, h('p', {}, r.shop), h('h1', {}, r.ref), badge(r.state, tone[r.state]), h('b', {}, `${r.model}: ${r.fault}`), h('p', {}, r.price ? money(r.price, r.currency) : 'No charge'), !r.part && ['booked', 'waiting for part'].includes(r.state) && h('p', {}, 'We are waiting for the part.'), r.condition && h('small', {}, `On arrival: ${r.condition}`), r.outcome && h('p', {}, r.outcome), r.warranty_until && h('small', {}, `Warranty to ${r.warranty_until}`), r.underWarranty && h('button', { class: 'primary', onclick: guard(() => send('warranty')) }, 'It has gone wrong again'), r.canCancel && h('button', { onclick: guard(async () => { if (confirm('Cancel the repair?')) await send('cancel') }) }, 'Cancel'))))
}

const screens = {
  bench: { label: 'Bench', async render(state) {
    const d = await api('/bench')
    const post = async (path, body = {}) => { const r = await api(path, 'POST', body); await state.show(); return r }
    const checkin = (r) => () => { const x = dialog(`Check in ${r.ref}`, form([field('Condition now (scratches, dents, what works)', input('condition', { required: true })), field('IMEI, if you can read it', input('imei'))], 'Take the phone', async (v) => { await post(`/repairs/${r.id}/checkin`, v); x.close() })) }
    const finish = (r) => () => { const x = dialog(`Finish ${r.ref}`, form([field('Result', select('fixed', [['yes', 'Fixed'], ['no', 'Could not fix']], 'yes')), field('Note (needed if not fixed)', input('note')), h('label', { class: 'row' }, input('partSpoiled', { type: 'checkbox' }), 'The part was used up')], 'Finish', async (v) => { await post(`/repairs/${r.id}/finish`, { fixed: v.fixed === 'yes', note: v.note, partSpoiled: !!v.partSpoiled }); x.close() })) }
    const open = d.repairs.filter((r) => !['collected', 'cancelled'].includes(r.state))
    return [head('Bench', h('a', { href: '/?prices', target: '_blank' }, 'Price page')), h('div', { class: 'row' }, stat('Open', open.length), stat('Taken today', money(d.takings, d.currency))), h('div', { class: 'faults' }, open.map((r) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, r.ref), badge(r.state, tone[r.state])), h('b', {}, `${r.model}: ${r.fault}`), h('small', {}, `${r.name}, ${r.phone}`), r.again_of && badge('warranty return', 'bad'), r.condition && h('small', {}, r.condition), h('small', {}, r.part_held ? 'part set aside' : 'no part yet'), h('b', {}, money(r.quoted, d.currency)), h('div', { class: 'row' }, r.state === 'booked' && h('button', { class: 'primary', onclick: checkin(r) }, 'Check in'), r.state === 'on the bench' && h('button', { class: 'primary', onclick: finish(r) }, 'Finish'), ['ready', 'not fixable'].includes(r.state) && h('button', { class: 'primary', onclick: guard(() => post(`/repairs/${r.id}/collect`)) }, 'Collected'), ['booked', 'waiting for part'].includes(r.state) && h('button', { onclick: guard(async () => { if (confirm('Cancel?')) await post(`/repairs/${r.id}/cancel`) }) }, 'Cancel')))), !open.length && h('p', { class: 'muted' }, 'Nothing on the bench.'))]
  } },
  parts: { label: 'Parts and prices', async render(state) {
    const d = await api('/bench')
    const post = async (path, body) => { const r = await api(path, 'POST', body); await state.show(); return r }
    const delivery = (p) => () => { const n = input('qty', { type: 'number', value: 5, min: 1 }); const x = dialog(`${p.model}: ${p.fault}`, form([field('Parts arrived', n)], 'Book in', async () => { const r = await post(`/prices/${p.id}/parts`, { qty: Number(n.value) }); x.close(); if (r.jobs) toast(`${r.jobs} waiting job(s) now have a part`) })) }
    return [head('Parts and prices'), table(['Model', 'Fault', 'Price', 'Minutes', 'Spare parts', 'Waiting', 'Promise', ''], d.prices.map((p) => tr([p.model, p.fault, money(p.price, d.currency), p.minutes, p.stock, p.waiting || '', badge(p.stage, tone[p.stage]), h('button', { onclick: delivery(p) }, 'Delivery')])), 'No repairs priced.'), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Model', input('model', { required: true })), field('Fault', input('fault', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Minutes', input('minutes', { type: 'number', value: 60 })), h('label', { class: 'row' }, input('offered', { type: 'checkbox', checked: true }), 'Offered'))], 'Add or update price', (v) => post('/prices', { model: v.model, fault: v.fault, price: toCents(v.price), minutes: Number(v.minutes), offered: !!v.offered })))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Last same-day drop off', input('lastDrop', { type: 'time', value: s.lastDrop })), field('Warranty, days', input('warrantyDays', { type: 'number', value: s.warrantyDays })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Screenfix Now', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('prices') ? pricePage() : q.has('repair') ? repairPage(q.get('repair')) : app.show()))()
