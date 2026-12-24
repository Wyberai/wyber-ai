import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { available: 'good', restoring: 'warn', withdrawn: 'bad', ordered: 'warn', printed: 'warn', posted: 'good', asked: 'warn', granted: 'good', refused: 'bad' }
const film = () => h('div', { class: 'film' }, h('div', {}, Array.from({ length: 16 }, (_, i) => h('i', { class: 't' + (i % 4) }))))
const plate = (p) => h('div', { class: `plate t${p.tone}` }, h('span', {}, p.year))

async function cataloguePage() {
  const q = input('q', { placeholder: 'Search a place, a word or a year' })
  const list = h('div', { class: 'wall' })
  let d
  const who = () => h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))
  const buy = (p) => () => { const x = dialog(p.title, form([field('Size', select('size', p.sizes.map((s) => [s.name, `${s.name}, ${money(s.price, d.currency)}`]), p.sizes[0].name)), field('Copies', input('qty', { type: 'number', value: 1, min: 1 })), who(), field('Address', input('address', { required: true }))], `Order, plus ${money(d.postage, d.currency)} post`, async (v) => { const r = await api('/public/order', 'POST', { ...v, photo: p.id, qty: Number(v.qty) }); x.close(); location.search = '?order=' + r.token })) }
  const tell = (p) => () => { const x = dialog('What do you know about it?', form([field('Your memory or correction', input('story', { required: true })), who()], 'Send', async (v) => { await api('/public/memory', 'POST', { ...v, photo: p.id }); x.close(); toast('Thank you. We read each one before it appears.') })) }
  const reuse = (p) => () => { const x = dialog(`Use “${p.title}”`, form([field('Where and how', input('use', { required: true })), who()], 'Ask permission', async (v) => { await api('/public/licence', 'POST', { ...v, photo: p.id }); x.close(); toast('Request sent') })) }
  const draw = async () => { d = await api('/public/catalogue?q=' + encodeURIComponent(q.value)); swap(list, d.photos.map((p) => h('article', { class: 'card stack' }, plate(p), h('div', { class: 'row' }, h('h2', {}, p.title), badge(p.stage, tone[p.stage])), h('small', {}, `${p.no} · ${p.place}, ${p.year}`), h('small', {}, `${p.credit} · ${p.rights}`), p.memories.map((m) => h('small', {}, `“${m.story}” — ${m.name}`)), h('div', { class: 'row' }, p.sizes.length > 0 && h('button', { class: 'primary', onclick: buy(p) }, 'Order a print'), h('button', { onclick: tell(p) }, 'I remember this'), h('button', { onclick: reuse(p) }, 'Use it'))))) }
  q.addEventListener('input', guard(draw))
  await draw()
  swap(root, h('div', { class: 'page stack' }, film(), h('h1', {}, d.archive), h('p', {}, 'Old town photographs, printed to size. We only offer sizes each scan can carry sharply.'), q, list))
}
async function orderPage(token) {
  const o = await api('/public/order/' + token)
  swap(root, h('div', { class: 'page stack' }, film(), h('div', { class: 'card stack' }, h('p', {}, o.archive), h('h1', {}, o.ref), badge(o.state, tone[o.state]), plate(o), h('b', {}, o.title), h('p', {}, `${o.qty} × ${o.size}, ${money(o.total, o.currency)}${o.paid ? ' paid' : ''}`), h('small', {}, o.credit))))
}

const screens = {
  orders: { label: 'Orders', async render(state) {
    const d = await api('/desk')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const next = (o) => (!o.paid ? ['paid', `Paid ${money(o.total, d.currency)}`] : o.state === 'ordered' ? ['printed', 'Printed'] : o.state === 'printed' ? ['posted', 'Posted'] : null)
    return [head('Orders', h('a', { href: '/?catalogue', target: '_blank' }, 'Public page')), table(['Ref', 'Print', 'Size', 'Copies', 'To', 'State', ''], d.orders.map((o) => { const n = next(o); return tr([o.ref, `${o.no} ${o.title}`, o.size, o.qty, `${o.name}, ${o.address}`, badge(o.state, tone[o.state]), h('div', { class: 'row' }, n && h('button', { class: 'primary', onclick: guard(() => post(`/orders/${o.id}/${n[0]}`)) }, n[1]), o.state === 'ordered' && h('button', { onclick: guard(() => post(`/orders/${o.id}/cancel`)) }, 'Cancel'))]) }), 'No orders yet.'), h('h2', {}, 'Memories to check'), d.memories.map((m) => h('div', { class: 'card stack' }, h('b', {}, m.title), h('p', {}, `“${m.story}” — ${m.name} (${m.email})`), h('button', { class: m.shown ? '' : 'primary', onclick: guard(() => post(`/memories/${m.id}`, { show: !m.shown })) }, m.shown ? 'Hide' : 'Publish'))), h('h2', {}, 'Licence requests'), table(['Photo', 'Rights', 'From', 'Use', 'State', ''], d.licences.map((l) => tr([l.title, l.rights, `${l.name} (${l.email})`, l.use_, badge(l.state, tone[l.state]), l.state === 'asked' && state.me.role === 'owner' ? h('button', { onclick: () => { const x = dialog('Licence', form([field('Fee', input('fee', { type: 'number', step: '0.01', value: 0 })), h('label', { class: 'row' }, input('yes', { type: 'checkbox', checked: true }), 'Allow it')], 'Answer', async (v) => { await post(`/licences/${l.id}`, { fee: toCents(v.fee), yes: !!v.yes }); x.close() })) } }, 'Answer') : ''])), 'None.')]
  } },
  catalogue: { label: 'Catalogue', async render(state) {
    const d = await api('/desk')
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    return [head('Catalogue'), h('div', { class: 'wall' }, d.photos.map((p) => { const s = select('state', ['available', 'restoring', 'withdrawn'].map((x) => [x, x]), p.stage); s.addEventListener('change', guard(() => post(`/photos/${p.id}/state`, { state: s.value }))); return h('article', { class: 'card stack' }, plate(p), h('h2', {}, p.title), h('small', {}, `${p.no} · ${p.px_w}×${p.px_h} · prints to ${p.sizes.at(-1)?.name ?? 'nothing'}`), h('small', {}, `${p.sold} sold`), s) })), h('div', { class: 'card' }, h('h2', {}, 'Add a scan'), form([h('div', { class: 'row' }, field('Title', input('title', { required: true })), field('Place', input('place', { required: true })), field('Year', input('year', { type: 'number', value: 1920 }))), h('div', { class: 'row' }, field('Credit', input('credit', { required: true })), field('Rights', input('rights', { value: 'Public domain' })), field('Scan width px', input('px_w', { type: 'number', value: 4000 })), field('Scan height px', input('px_h', { type: 'number', value: 3000 })))], 'Add', (v) => post('/photos', { ...v, year: Number(v.year), px_w: Number(v.px_w), px_h: Number(v.px_h) })))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Archive'), form([field('Name', input('archive', { value: s.archive, required: true })), h('div', { class: 'row' }, field('Postage, cents', input('postage', { type: 'number', value: s.postage })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Print Archive', screens, load: async () => { const s = await api('/settings'); return { title: s.archive, ...s } } })
guard(() => (q.has('catalogue') ? cataloguePage() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
