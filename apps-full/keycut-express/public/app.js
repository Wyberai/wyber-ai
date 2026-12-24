import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { cutting: 'good', backlog: 'warn', unavailable: 'bad', checking: 'bad', 'to cut': 'warn', 'to post': 'warn', posted: 'good', cancelled: 'bad' }
const keyArt = () => h('div', { class: 'keyart' }, h('i'), h('b'), h('span'))

async function orderForm() {
  const d = await api('/public/keys')
  const ok = d.keys.filter((k) => k.stage !== 'unavailable')
  const which = select('blank', ok.map((k) => [k.id, `${k.code}: ${k.name}, ${money(k.price, d.currency)}`]), ok[0]?.id)
  const proofBox = h('div')
  const fill = () => { const k = ok.find((x) => x.id === which.value); proofBox.replaceChildren(k?.restricted ? field('Security card number (we check it before cutting)', input('proof', { required: true })) : '') }
  which.addEventListener('change', fill)
  if (ok.length) fill()
  swap(root, h('div', { class: 'page stack' }, keyArt(), h('h1', {}, d.shop), h('p', {}, `Copies posted tomorrow. Order before ${d.cutoff}; next posting day ${d.next}.`), h('div', { class: 'keys' }, d.keys.map((k) => h('article', { class: 'card stack' }, h('h2', {}, k.code), h('small', {}, k.name), h('b', {}, money(k.price, d.currency)), badge(k.stage, tone[k.stage]), k.restricted && badge('card required', 'warn')))), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Key type', which), field('Code stamped on the key', input('key_code', { required: true })), field('Copies', input('qty', { type: 'number', value: 1, min: 1, max: 10 }))), proofBox, h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))), field('Post to', input('address', { required: true })), h('small', {}, `Postage ${money(d.postage, d.currency)}. We mask your key code once it is posted.`)], 'Order', async (v) => { const r = await api('/public/order', 'POST', { blank: which.value, key_code: v.key_code, qty: Number(v.qty), proof: v.proof, name: v.name, email: v.email, address: v.address }); location.search = '?order=' + r.token }))))
}
async function orderPage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  swap(root, h('div', { class: 'page stack' }, keyArt(), h('div', { class: 'card stack' }, h('p', {}, o.shop), h('h1', {}, o.ref), badge(o.state, tone[o.state]), h('b', {}, `${o.qty} × ${o.key}`), h('p', {}, `Code ${o.code}`), h('p', {}, o.tracking ? `Posted, tracking ${o.tracking}` : `Due to post ${o.dispatch_on}`), h('p', {}, money(o.total, o.currency)), o.canCancel && h('button', { onclick: guard(async () => { if (confirm('Cancel the order?')) await orderPage(token, await api(`/public/order/${token}/cancel`, 'POST', {})) }) }, 'Cancel'))))
}

const screens = {
  bench: { label: 'Bench', async render(state) {
    const d = await api('/bench')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const refuse = (o) => () => { const x = dialog(`Refuse ${o.ref}`, form([field('Why? The customer is told', input('why', { required: true }))], 'Refuse', async (v) => { await post(`/orders/${o.id}/check`, { ok: false, why: v.why }); x.close() })) }
    const send = (o) => () => { const x = dialog(`Post ${o.ref}`, form([h('p', {}, o.address), field('Tracking number', input('tracking', { required: true }))], 'Posted', async (v) => { await post(`/orders/${o.id}/post`, v); x.close() })) }
    const cut = (o) => () => { const x = dialog(`Cut ${o.ref}: ${o.blank_code} ${o.key_code}`, form([field('Blanks spoiled', input('spoiled', { type: 'number', value: 0, min: 0 }))], 'Cut and tested', async (v) => { await post(`/orders/${o.id}/cut`, { spoiled: Number(v.spoiled) }); x.close() })) }
    const open = d.orders.filter((o) => !['posted', 'cancelled'].includes(o.state))
    return [head('Bench', h('a', { href: '/?keys', target: '_blank' }, 'Order page')), h('div', { class: 'row' }, stat('Keys due today', `${d.due} / ${d.perDay}`), stat('Open orders', open.length)), h('div', { class: 'keys' }, open.map((o) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, o.ref), badge(o.state, tone[o.state])), h('b', { class: 'code' }, `${o.blank_code} · ${o.key_code} × ${o.qty}`), h('small', {}, `post ${o.dispatch_on}`), h('small', {}, `${o.name}, ${o.address}`), o.state === 'checking' && h('small', {}, `Card: ${o.proof}`), h('div', { class: 'row' }, o.state === 'checking' && [h('button', { class: 'primary', onclick: guard(() => post(`/orders/${o.id}/check`, { ok: true })) }, 'Verified'), h('button', { onclick: refuse(o) }, 'Refuse')], o.state === 'to cut' && h('button', { class: 'primary', onclick: cut(o) }, 'Cut'), o.state === 'to post' && h('button', { class: 'primary', onclick: send(o) }, 'Post'), ['checking', 'to cut'].includes(o.state) && h('button', { onclick: guard(async () => { if (confirm('Cancel?')) await post(`/orders/${o.id}/cancel`) }) }, 'Cancel'))))), !open.length && h('p', { class: 'muted' }, 'Nothing to cut.'), h('h2', {}, 'Recent'), table(['Ref', 'Blank', 'Code', 'State', 'Tracking'], d.orders.filter((o) => ['posted', 'cancelled'].includes(o.state)).map((o) => tr([o.ref, o.blank_code, o.key_code, o.state, o.tracking ?? ''])), 'Nothing yet.')]
  } },
  blanks: { label: 'Blanks', async render(state) {
    const d = await api('/bench')
    const restock = (k) => () => { const n = input('add', { type: 'number', value: 50 }); const x = dialog(k.code, form([field('Add (or take away)', n)], 'Save', async () => { await api(`/blanks/${k.id}/stock`, 'POST', { add: Number(n.value) }); x.close(); await state.show() })) }
    return [head('Blanks'), table(['Blank', 'Name', 'Price', 'In stock', 'Card', ''], d.blanks.map((k) => tr([k.code, k.name, money(k.price, d.currency), badge(String(k.stock), k.stock <= 10 ? 'warn' : ''), k.restricted ? 'required' : '', h('button', { onclick: restock(k) }, 'Count')])), 'No blanks.'), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Blank code', input('code', { required: true })), field('Name', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Stock if new', input('stock', { type: 'number', value: 0 }))), h('div', { class: 'row' }, field('Key code pattern (regular expression)', input('pattern', { value: '^[0-9]{5}$' })), h('label', { class: 'row' }, input('restricted', { type: 'checkbox' }), 'Card required'), h('label', { class: 'row' }, input('off', { type: 'checkbox' }), 'Not offered'))], 'Add or update blank', async (v) => { await api('/blanks', 'POST', { ...v, price: toCents(v.price), stock: Number(v.stock), restricted: !!v.restricted, off: !!v.off }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Keys a day', input('perDay', { type: 'number', value: s.perDay })), field('Cut-off', input('cutoff', { type: 'time', value: s.cutoff })), field('Postage, cents', input('postage', { type: 'number', value: s.postage })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Keycut Express', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('keys') ? orderForm() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
