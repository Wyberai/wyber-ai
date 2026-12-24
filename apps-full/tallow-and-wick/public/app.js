import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const candle = () => h('div', { class: 'candle', 'aria-hidden': 'true' }, h('i'), h('u'), h('b'))

async function site() {
  const s = await api('/public/shop')
  let basket = []
  try { basket = JSON.parse(localStorage.getItem('basket') || '[]').filter((x) => s.scents.some((v) => v.id === x.scent) && s.sizes[x.size]) } catch { basket = [] }
  const box = h('div', { 'aria-live': 'polite' })
  const draw = () => {
    localStorage.setItem('basket', JSON.stringify(basket))
    const goods = basket.reduce((n, x) => n + s.sizes[x.size].price * x.qty, 0), post = goods >= s.free || !goods ? 0 : s.postage
    swap(box, basket.length ? [basket.map((x, i) => h('div', { class: 'row between' }, `${x.qty} × ${s.scents.find((v) => v.id === x.scent).name} · ${x.size}`, h('button', { class: 'ghost', type: 'button', 'aria-label': `Remove line ${i + 1}`, onclick: () => { basket.splice(i, 1); draw() } }, '×'))), h('p', { class: 'total' }, `${money(goods + post, s.currency)} ${post ? `with ${money(post, s.currency)} postage` : 'posted free'}`),
      form([field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Address', input('address', { required: true }))], 'Order candles', async (v) => { const r = await api('/public/orders', 'POST', { ...v, basket }); localStorage.removeItem('basket'); location.href = `/?order=${r.token}` })] : h('p', { class: 'muted' }, 'Your basket is empty.'))
  }
  swap(root, h('div', { class: 'site' },
    h('section', { class: 'centre' }, candle(), h('p', { class: 'eyebrow' }, s.shop), h('h1', {}, 'Candles poured in small batches'), h('p', {}, 'Soy and rapeseed candles poured by two people, in jars you can send back to be filled.'), h('a', { class: 'cta', href: '#scents' }, 'Order candles')),
    h('section', { id: 'scents' }, h('h2', {}, 'Choose a scent'), h('div', { class: 'tilts' }, s.scents.map((v) => { const size = select('size', Object.entries(s.sizes).map(([k, x]) => [k, `${k} ${money(x.price, s.currency)}`])); size.setAttribute('aria-label', `Size of ${v.name}`); return h('div', { class: 'tilt' }, h('strong', {}, v.name), h('span', {}, `${v.family} · ${v.notes}`), size, h('button', { onclick: () => { const have = basket.find((x) => x.scent === v.id && x.size === size.value); if (have) have.qty = Math.min(24, have.qty + 1); else basket.push({ scent: v.id, size: size.value, qty: 1 }); draw() } }, 'Add')) }))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Choose a scent', 'We pour to order', 'Posted in a week'].map((x) => h('li', {}, x)))),
    h('section', { id: 'basket', class: 'card' }, h('h2', {}, 'Basket'), box),
    h('footer', {}, h('a', { href: '/?admin' }, 'Workshop sign-in'))))
  draw()
}

async function orderPage(token) {
  const o = await api('/public/order/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, o.shop), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, o.ref), badge({ new: o.paid ? 'in the next pour' : 'awaiting payment', poured: 'curing', posted: 'posted', cancelled: 'cancelled' }[o.state], o.state === 'posted' ? 'good' : 'warn')), o.lines.map((l) => h('p', {}, `${l.qty} × ${l.scent} · ${l.size}`)), h('p', { class: 'total' }, money(o.total, o.currency)), o.state !== 'posted' && o.state !== 'cancelled' && h('p', {}, `Posted by ${day(o.due)}.`), o.lines.some((l) => l.size === 'Refill') && h('p', { class: 'muted' }, 'Send your empty jar to us for the refill.'))))
}

const admin = () => shell({ root, appName: 'Tallow and Wick', screens: {
  pour: { label: 'Pour', async render(state) {
    const d = await api('/workshop')
    return [head('Next pour'), d.pour.list.map((x) => h('div', { class: 'card row between' }, `${x.scent} · ${x.size}`, h('strong', {}, `× ${x.qty}`))), h('p', {}, `${d.pour.wax} g wax needed · ${d.wax} g in stock`), d.pour.short.length > 0 && badge(`short of ${d.pour.short.join(', ')}`, 'bad'), h('button', { class: 'primary', disabled: !d.pour.list.length, onclick: guard(async () => { if (confirm('Poured all of these?')) { await api('/pour', 'POST', {}); await state.show() } }) }, 'Poured'),
      h('div', { class: 'card' }, h('h2', {}, 'Delivery in'), form([field('What', select('scent', [['wax', 'Wax'], ...d.scents.map((s) => [s.id, `${s.name} oil (${s.oil} g)`])])), field('Grams', input('grams', { type: 'number', min: 1, required: true }))], 'Add stock', async (v) => { await api('/stock', 'POST', v); await state.show() }))]
  } },
  orders: { label: 'Orders', async render(state) {
    const d = await api('/workshop')
    const act = (o, what, label) => h('button', { onclick: guard(async () => { await api(`/orders/${o.id}`, 'POST', { what }); await state.show() }) }, label)
    return [head('Orders'), d.orders.map((o) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${o.ref} · ${o.name}`), badge(`due ${day(o.due)}`, o.late ? 'bad' : '')), h('p', {}, o.lines.map((l) => `${l.qty} × ${l.scent} ${l.size}`).join(', ')), h('p', { class: 'muted' }, `${o.address} · ${money(o.total, d.currency)}`), h('div', { class: 'row' }, o.paid ? badge('paid', 'good') : act(o, 'paid', 'Paid'), o.state === 'poured' && act(o, 'posted', 'Posted'), o.state === 'new' && !o.paid && act(o, 'cancel', 'Cancel')))), !d.orders.length && h('p', { class: 'muted' }, 'No open orders.')]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('order')) guard(() => orderPage(q.get('order')))()
else guard(site)()
