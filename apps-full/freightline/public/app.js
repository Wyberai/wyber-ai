import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, when, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const STAGES = ['tendered', 'booked', 'in transit', 'delivered']
const road = (stage) => h('div', { class: 'road' }, h('i', { class: 'truck', style: `left:${STAGES.indexOf(stage) / 3 * 100}%` }))

function open(state, d, l) {
  return guard(async () => {
    const full = await api('/loads/' + l.id)
    const post = async (what, body = {}) => { await api(`/loads/${l.id}/${what}`, 'POST', body); x.close(); await state.show() }
    const x = dialog(`${l.ref} · ${l.customer}`, h('div', { class: 'stack' }, h('p', {}, `${l.origin} → ${l.destination} · ${l.goods}, ${l.weight} kg · ${l.pickup} to ${l.delivery}`), road(l.stage), h('p', {}, `Sell ${cash(l.sell)}${l.buy != null ? ` · buy ${cash(l.buy)} · margin ${cash(l.margin)}` : ''}`),
      l.stage === 'tendered' && (d.carriers.length ? form([h('div', { class: 'row' }, field('Carrier', select('carrier', d.carriers.map((c) => [c.id, `${c.name} (insured to ${c.insured})`]), d.carriers[0].id)), field('Their rate', input('buy', { type: 'number', step: '0.01', required: true })))], 'Book', (v) => post('book', { carrier: v.carrier, buy: toCents(v.buy) })) : h('p', {}, 'Add a carrier first.')),
      l.stage === 'booked' && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(() => post('progress', { action: 'collected' })) }, 'Collected'), h('a', { href: '/?drive=' + l.drive, target: '_blank' }, 'Driver page'), h('button', { onclick: guard(async () => { const reason = prompt('Why remove the carrier?'); if (reason) await post('unbook', { reason }) }) }, 'Remove carrier')),
      l.stage === 'in transit' && h('div', { class: 'stack' }, form([field('Update', input('what', { required: true }))], 'Add update', (v) => post('progress', { action: 'update', ...v })), form([h('div', { class: 'row' }, field('Signed for by', input('name', { required: true })), field('Condition note', input('note')))], 'Delivered', (v) => post('progress', { action: 'delivered', ...v }))),
      l.pod_name && h('p', {}, `Signed by ${l.pod_name}, ${when(l.pod_at)} ${l.pod_note}`), l.stage === 'delivered' && !l.invoiced && state.me.role === 'owner' && h('button', { class: 'primary', onclick: guard(() => post('invoiced')) }, 'Mark invoiced'),
      h('a', { href: '/?track=' + l.track, target: '_blank' }, 'Customer tracking page'), h('ul', {}, full.events.map((e) => h('li', {}, `${when(e.at)} ${e.what} (${e.who})`)))))
  })
}

const screens = {
  board: { label: 'Loads', async render(state) {
    const d = await api('/board')
    currency = d.currency
    const add = () => { const x = dialog('New load', form([field('Customer', input('customer', { required: true })), h('div', { class: 'row' }, field('From', input('origin', { required: true })), field('To', input('destination', { required: true }))), h('div', { class: 'row' }, field('Pickup', input('pickup', { type: 'date', value: d.today })), field('Deliver by', input('delivery', { type: 'date', value: d.today }))), h('div', { class: 'row' }, field('Goods', input('goods', { required: true })), field('Weight, kg', input('weight', { type: 'number', required: true })), field('Price to customer', input('sell', { type: 'number', step: '0.01', required: true })))], 'Create', async (v) => { await api('/loads', 'POST', { ...v, weight: Number(v.weight), sell: toCents(v.sell) }); x.close(); await state.show() })) }
    return [head('Loads', h('button', { class: 'primary', onclick: add }, 'New load')), h('div', { class: 'stack' }, d.loads.map((l) => h('button', { class: 'load ' + l.stage.replace(' ', '-'), onclick: open(state, d, l) }, h('div', { class: 'row' }, h('b', {}, l.ref), h('span', {}, `${l.origin} → ${l.destination}`), badge(l.stage, l.stage === 'delivered' ? 'good' : l.stage === 'tendered' ? 'warn' : ''), l.late && badge('late', 'bad'), l.stage === 'delivered' && !l.invoiced && badge('to invoice', 'warn')), h('small', {}, `${l.customer} · ${l.carrierName ?? 'no carrier'} · deliver ${l.delivery}`), road(l.stage))), !d.loads.length && h('p', { class: 'muted' }, 'No loads yet.'))]
  } },
  carriers: { label: 'Carriers', async render(state) {
    const d = await api('/board')
    currency = d.currency
    const lanes = state.me.role === 'owner' ? await api('/lanes') : []
    return [head('Carriers'), table(['Carrier', 'Email', 'Insured to'], d.carriers.map((c) => tr([c.name, c.email, c.insured < d.today ? badge(c.insured, 'bad') : c.insured])), 'No carriers yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Insurance ends', input('insured', { type: 'date', required: true })))], 'Add or update', async (v) => { await api('/carriers', 'POST', v); await state.show() })), state.me.role === 'owner' && [h('h2', {}, 'Margin by lane, 90 days'), table(['Lane', 'Loads', 'Sell', 'Buy', 'Margin'], lanes.map((l) => tr([l.lane, l.loads, cash(l.sell), cash(l.buy), cash(l.margin)])), 'Nothing booked yet.')]]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: state.data.company, required: true })), field('Currency code', input('currency', { value: state.data.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function drivePage(token, given) {
  const l = given ?? await api('/public/drive/' + token)
  const send = async (body) => drivePage(token, await api('/public/drive/' + token, 'POST', body))
  swap(root, h('div', { class: 'page card stack' }, h('h1', {}, l.ref), h('b', {}, `${l.origin} → ${l.destination}`), h('p', {}, `${l.goods}, ${l.weight} kg · collect ${l.pickup}, deliver ${l.delivery}`), road(l.stage), l.stage === 'booked' && h('button', { class: 'primary', onclick: guard(() => send({ action: 'collected' })) }, 'I have collected'), l.stage === 'in transit' && [form([field('Update (delay, queue, fault)', input('what', { required: true }))], 'Send update', async (v) => { await send({ action: 'update', ...v }); toast('Sent') }), form([field('Signed for by', input('name', { required: true })), field('Condition note', input('note'))], 'Delivered', (v) => send({ action: 'delivered', ...v }))], l.stage === 'delivered' && badge('delivered', 'good')))
}
async function trackPage(token) {
  const l = await api('/public/track/' + token)
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, l.company), h('h1', {}, l.ref), h('b', {}, `${l.origin} → ${l.destination}`), road(l.stage), h('p', {}, l.signed ? `Delivered, signed by ${l.signed}` : `${l.stage} · due ${l.delivery}`), h('ul', {}, l.events.map((e) => h('li', {}, `${when(e.at)} ${e.what}`)))))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Freightline', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.company, ...s } } })
guard(() => (q.has('drive') ? drivePage(q.get('drive')) : q.has('track') ? trackPage(q.get('track')) : app.show()))()
