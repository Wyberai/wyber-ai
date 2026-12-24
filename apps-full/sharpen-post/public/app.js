import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { 'taking orders': 'good', busy: 'warn', closed: 'bad', booked: 'warn', 'on the bench': 'warn', 'posted back': 'good' }
const stone = () => h('div', { class: 'stone' }, h('i', { class: 'knife' }), h('b'), Array.from({ length: 6 }, (_, i) => h('span', { style: `--i:${i}` })))

async function shopPage() {
  const d = await api('/public/shop')
  const rows = []
  const list = h('div', { class: 'stack' })
  const add = () => { const what = input('what' + rows.length, { placeholder: 'e.g. black-handled chef knife', required: true }), kind = select('kind' + rows.length, d.services.map((s) => [s.id, `${s.name}, ${money(s.price, d.currency)}`]), d.services[0]?.id); rows.push([what, kind]); list.append(h('div', { class: 'row' }, field(`Blade ${rows.length}`, what), field('Kind', kind))) }
  add()
  swap(root, h('div', { class: 'page stack' }, stone(), h('h1', {}, d.shop), h('p', {}, 'Post us your blades. They come back keen.'), badge(d.status, tone[d.status]), h('div', { class: 'prices' }, d.services.map((s) => h('div', { class: 'card' }, h('b', {}, s.name), h('small', {}, `${money(s.price, d.currency)} · about ${s.days} days`)))), h('small', {}, `Return postage ${money(d.postage, d.currency)}, free for ${d.freeFrom} or more.`), d.status !== 'closed' && h('div', { class: 'card' }, form([list, h('button', { type: 'button', onclick: add }, 'Another blade'), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))), field('Return address', input('address', { required: true }))], 'Book the parcel', async (v) => { const r = await api('/public/book', 'POST', { name: v.name, email: v.email, address: v.address, blades: rows.map(([w, k]) => ({ what: w.value, service: k.value })) }); location.search = '?order=' + r.token }))))
}
async function orderPage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  const send = (body) => guard(async () => orderPage(token, await api('/public/order/' + token, 'POST', body)))
  swap(root, h('div', { class: 'page stack' }, h('p', {}, o.shop), h('h1', {}, o.ref), badge(o.state, tone[o.state] ?? 'bad'), o.state === 'booked' && h('div', { class: 'card' }, h('b', {}, 'Post to'), h('p', {}, o.sendTo), h('small', {}, `Wrap each blade in card, write ${o.ref} inside.`)), o.due && h('p', {}, `Due back from ${o.due}`), o.tracking && h('p', {}, `Tracking ${o.tracking}`), o.blades.map((b) => h('div', { class: 'card stack' }, h('div', { class: 'row' }, h('b', {}, b.what), h('small', {}, `${b.service} · ${money(b.price, o.currency)}`), b.done ? badge('done', 'good') : null), b.extra && h('p', {}, `Also needs: ${b.extra} (${money(b.extra_price, o.currency)})`), b.extra && !b.answer && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: send({ blade: b.id, answer: 'yes' }) }, 'Yes, do it'), h('button', { onclick: send({ blade: b.id, answer: 'no' }) }, 'No, just sharpen')), b.answer && badge(`you said ${b.answer}`))), h('b', {}, `Total ${money(o.total, o.currency)} (postage ${money(o.post, o.currency)})${o.paid ? ', paid' : ''}`), o.state === 'booked' && h('button', { onclick: send({ action: 'cancel' }) }, 'Cancel')))
}

const screens = {
  bench: { label: 'Bench', async render(state) {
    const d = await api('/bench')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const arrive = (o) => () => { const boxes = o.blades.map((b) => [b, h('input', { type: 'checkbox', checked: true })]); const x = dialog(`Open ${o.ref}`, form([h('div', { class: 'stack' }, boxes.map(([b, c]) => h('label', { class: 'row' }, c, `${b.what} (${b.service})`)))], 'Checked in', async () => { await post(`/orders/${o.id}/arrive`, { blades: boxes.filter(([, c]) => c.checked).map(([b]) => b.id) }); x.close() })) }
    const extra = (b) => () => { const x = dialog(b.what, form([field('What it needs', input('extra', { required: true })), field('Extra cost', input('price', { type: 'number', step: '0.01', required: true }))], 'Ask the customer', async (v) => { await post(`/blades/${b.id}/extra`, { extra: v.extra, price: toCents(v.price) }); x.close() })) }
    const send = (o) => () => { const x = dialog(`Post ${o.ref}`, form([h('p', {}, `${o.name}, ${o.address}`), h('div', { class: 'row' }, field('Blades counted into the parcel', input('counted', { type: 'number', required: true })), field('Tracking number', input('tracking', { required: true })))], 'Posted', async (v) => { await post(`/orders/${o.id}/post`, { counted: Number(v.counted), tracking: v.tracking }); x.close() })) }
    return [head('Bench', h('a', { href: '/?shop', target: '_blank' }, 'Order page')), h('p', {}, `${d.inBench} of ${d.weekly} blades booked or on the bench · `, badge(d.status, tone[d.status])), d.orders.map((o) => h('section', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, o.ref), h('span', {}, o.name), badge(o.late ? 'late' : o.state, o.late ? 'bad' : tone[o.state]), o.due && h('small', {}, `due ${o.due}`), h('b', {}, money(o.total, d.currency))), o.blades.map((b) => h('div', { class: 'row' }, h('span', {}, `${b.what} · ${b.service}`), b.extra && badge(b.answer ? `${b.extra}: ${b.answer}` : `asked: ${b.extra}`, b.answer === 'yes' ? 'good' : 'warn'), o.state === 'on the bench' && !b.done && !b.answer && h('button', { onclick: extra(b) }, 'Needs more'), o.state === 'on the bench' && (b.done ? badge('done', 'good') : h('button', { class: 'primary', onclick: guard(() => post(`/blades/${b.id}/done`)) }, 'Done')))), h('div', { class: 'row' }, o.state === 'booked' && h('button', { class: 'primary', onclick: arrive(o) }, 'Parcel arrived'), o.state === 'on the bench' && !o.paid && h('button', { onclick: guard(() => post(`/orders/${o.id}/paid`)) }, 'Payment received'), o.state === 'on the bench' && o.paid && o.blades.every((b) => b.done) && h('button', { class: 'primary', onclick: send(o) }, 'Post back')))), !d.orders.length && h('p', { class: 'muted' }, 'No orders yet.')]
  } },
  prices: { label: 'Prices', owner: true, async render(state) {
    const d = await api('/bench')
    return [head('Prices'), table(['Kind', 'Price', 'Days'], d.services.map((s) => tr([s.name, money(s.price, d.currency), s.days])), ''), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Kind of blade', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Turnaround, days', input('days', { type: 'number', value: 3 })))], 'Add or update', async (v) => { await api('/services', 'POST', { name: v.name, price: toCents(v.price), days: Number(v.days) }); toast('Saved'); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), field('Where parcels are sent', input('address', { value: s.address, required: true })), h('div', { class: 'row' }, field('Blades a week', input('weekly', { type: 'number', value: s.weekly })), field('Return postage, cents', input('postage', { type: 'number', value: s.postage })), field('Free postage from, blades', input('freeFrom', { type: 'number', value: s.freeFrom })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Sharpen Post', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('shop') ? shopPage() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
