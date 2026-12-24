import { $, h, api, toast, dialog, field, input, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const hue = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 3)
const spine = (b, onclick, i) => h('button', { class: 'spine', style: `--h:${hue(b.title)};--i:${i};height:${190 + (hue(b.author) % 60)}px`, onclick, 'aria-label': `${b.title} by ${b.author}` }, h('b', {}, b.title), h('small', {}, b.author), b.signed ? h('i', {}, '✒') : null)

async function shelfPage(q = '') {
  const s = await api('/public/books?q=' + encodeURIComponent(q))
  const open = (b) => () => { const d = dialog(b.title, h('div', { class: 'stack' }, h('p', {}, `${b.author} · ${b.tag} · ${money(b.price, s.currency)}`), badge(b.stage, b.copies ? 'good' : 'warn'), form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], b.copies ? 'Set it aside for me' : 'Order it in', async (v) => { const r = await api('/public/request', 'POST', { ...v, book: b.id }); d.close(); toast(r.inStore ? 'Set aside. Check your email.' : 'We will write when it arrives'); await shelfPage(q) }))) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, s.shop), form([field('Title, author, section or ISBN', input('q', { value: q }))], 'Look', (v) => shelfPage(v.q)), h('div', { class: 'bookcase' }, s.books.map((b, i) => spine(b, open(b), i))), !s.books.length && h('p', {}, 'Nothing on the shelves by that name. Ask us: we can order it.')))
}
async function mePage(token) {
  const m = await api('/public/me/' + token)
  swap(root, h('div', { class: 'page stack' }, h('p', {}, m.shop), h('h1', {}, `${m.name}'s shelf`), m.orders.map((o) => h('div', { class: 'card row' }, h('b', {}, o.title), badge(o.state === 'ready' ? `ready until ${o.keep_until}` : o.state === 'ordered' ? 'on its way' : 'being ordered', o.state === 'ready' ? 'good' : 'warn'), h('span', {}, money(o.price, m.currency)))), m.next.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'You might like'), m.next.map((b) => h('p', {}, h('b', {}, b.title), ` by ${b.author}, because ${b.why}`))), h('h2', {}, 'Bought from us'), table(['Title', 'Author', 'When'], m.read.map((r) => tr([r.title, r.author, r.date])), 'Nothing yet.')))
}

const screens = {
  orders: { label: 'Orders', async render(state) {
    const d = await api('/shop')
    const act = (o, action) => guard(async () => { await api('/orders/' + o.id, 'POST', { action }); await state.show() })
    return [head('Special orders', h('a', { href: '/?shelves', target: '_blank' }, 'Shop page')), h('div', { class: 'stats' }, stat('Sold today', d.takings.n), stat('Takings', money(d.takings.total, d.currency))), table(['Book', 'Reader', 'Asked', 'State', ''], d.orders.map((o) => tr([o.title, o.reader.name, o.asked, badge(o.state === 'ready' && o.keep_until < d.today ? 'not collected' : o.state, o.state === 'ready' ? (o.keep_until < d.today ? 'bad' : 'good') : 'warn'), h('div', { class: 'row' }, o.state === 'asked' && h('button', { onclick: act(o, 'ordered') }, 'Ordered'), o.state !== 'ready' && h('button', { class: 'primary', onclick: act(o, 'arrived') }, 'Arrived'), o.state === 'ready' && h('button', { class: 'primary', onclick: act(o, 'collected') }, 'Collected'), o.state !== 'ordered' && h('button', { onclick: act(o, 'release') }, 'Release'))])), 'Nothing on order.')]
  } },
  shelves: { label: 'Shelves', async render(state) {
    const d = await api('/shop')
    const sell = (b) => () => { const x = dialog(`Sell ${b.title}`, form([field('Reader email (optional, remembers it)', input('email', { type: 'email' }))], `Sold for ${money(b.price, d.currency)}`, async (v) => { await api(`/books/${b.id}/sell`, 'POST', v); x.close(); await state.show() })) }
    return [head('Shelves'), table(['Title', 'Author', 'ISBN', 'Price', 'Shelf', ''], d.books.map((b) => tr([b.title + (b.signed ? ' ✒' : ''), b.author, b.isbn, money(b.price, d.currency), badge(String(b.shelf), b.shelf ? 'good' : 'bad'), b.shelf > 0 && h('button', { onclick: sell(b) }, 'Sell')])), 'No books yet.'), h('div', { class: 'card' }, h('h2', {}, 'Receive books'), form([h('div', { class: 'row' }, field('ISBN-13', input('isbn', { required: true })), field('Title', input('title', { required: true })), field('Author', input('author', { required: true }))), h('div', { class: 'row' }, field('Section', input('tag', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Copies received', input('stock', { type: 'number', value: 1 }))), h('label', { class: 'row' }, h('input', { type: 'checkbox', name: 'signed' }), 'Signed copies')], 'Add', async (v) => { await api('/books', 'POST', { ...v, price: toCents(v.price), stock: Number(v.stock), signed: !!v.signed }); await state.show() }))]
  } },
  readers: { label: 'Readers', async render() {
    const d = await api('/shop')
    const open = (r) => guard(async () => { const s = await api(`/readers/${r.id}/suggestions`); dialog(`What to hand ${r.name}`, h('div', {}, s.map((b) => h('p', {}, h('b', {}, b.title), ` · ${b.why} · ${b.stage}`)), !s.length && h('p', {}, 'Not enough history yet.'))) })
    return [head('Readers'), table(['Name', 'Email', 'Books'], d.readers.map((r) => tr([r.name, r.email, r.books], open(r))), 'No readers yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Keep set-aside books, days', input('keepDays', { type: 'number', value: s.keepDays })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Inkwell', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('shelves') ? shelfPage() : q.has('me') ? mePage(q.get('me')) : app.show()))()
