import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
const HIDE = { Tan: '#b9773a', Chestnut: '#7c3b20', Black: '#221d1b' }

async function site() {
  const s = await api('/public/shop')
  const buy = h('div', { 'aria-live': 'polite' })
  const take = (g) => { swap(buy, h('div', { class: 'card stack' }, h('h3', {}, `${g.name}, ${money(g.price, s.currency)}`), form([field('Choose leather', select('colour', g.colours.map((c) => [c, c]))), field('Initials, up to four (adds a little)', input('initials', { maxlength: 4 })), field('Your name', input('name', { required: true })), field('Address', input('address', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Order it', async (v) => { const r = await api('/public/orders', 'POST', { ...v, item: g.name }); location.href = `/?order=${r.token}` }))); buy.scrollIntoView({ behavior: 'smooth' }) }
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'side', 'aria-label': 'Sections' }, h('strong', {}, s.shop), h('a', { href: '#goods' }, 'Pieces'), h('a', { href: '#how' }, 'How'), h('a', { href: '#repair' }, 'Restitching')),
    h('main', {},
      h('section', { class: 'stacked' }, h('div', { class: 'swatches', 'aria-hidden': 'true' }, s.colours.map((c, i) => h('i', { style: `--c:${HIDE[c]};--i:${i}` }))), h('h1', {}, 'Bags that improve with scuffs'), h('p', {}, 'One maker, vegetable tanned hides and a promise to restitch anything that ever comes undone.'), h('a', { class: 'cta', href: '#goods' }, 'Order yours')),
      h('section', { id: 'goods' }, h('h2', {}, 'Pieces'), h('ul', { class: 'rows' }, s.goods.map((g) => h('li', {}, h('button', { disabled: !g.colours.length, 'aria-label': g.name, onclick: () => take(g) }, h('strong', {}, g.name), h('span', { class: 'dots' }, g.colours.map((c) => h('i', { style: `--c:${HIDE[c]}`, title: c }))), h('b', {}, g.colours.length ? money(g.price, s.currency) : 'awaiting hide'))))), buy),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Choose leather', 'Stitched by hand', 'Lifetime restitching'].map((x) => h('li', {}, x)))),
      h('section', { id: 'repair', class: 'card' }, h('h2', {}, 'Something come undone?'), form([field('Number stamped inside', input('serial', { required: true, placeholder: 'SL-101' })), field('What has happened', input('problem', { required: true }))], 'Ask for restitching', async (v, el) => { await api('/public/repair', 'POST', v); el.reset(); alert('Thank you. Post it to us and we will stitch it.') })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Workshop sign-in')))))
}

async function orderPage(token) {
  const o = await api('/public/order/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, o.shop), h('div', { class: 'card stack', style: `border-top: 10px solid ${HIDE[o.colour]}` }, h('div', { class: 'row between' }, h('h2', {}, o.item), badge({ queued: o.paid ? 'in the queue' : 'awaiting payment', cutting: 'being stitched', sent: 'sent', cancelled: 'cancelled' }[o.state], o.state === 'cancelled' ? 'bad' : 'good')), h('p', {}, `${o.colour}${o.initials ? ` · stamped ${o.initials}` : ''}`), h('p', { class: 'figure' }, money(o.price, o.currency)), o.eta && h('p', {}, `Should be finished about ${day(o.eta)}`), o.serial && h('p', {}, `Your number: ${o.serial}`), o.sent && h('p', {}, `Sent ${day(o.sent)}`)),
    o.repairs.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Restitching'), o.repairs.map((r) => h('p', {}, `${day(r.asked)} · ${r.problem} · ${r.state}`)))))
}

const admin = () => shell({ root, appName: 'Saddlestone Leather', screens: {
  queue: { label: 'Queue', async render(state) {
    const d = await api('/bench')
    const post = async (o, what) => { await api(`/orders/${o.id}`, 'POST', { what }); await state.show() }
    return [head('Queue'), d.orders.map((o) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${o.item} · ${o.colour}${o.initials ? ` · ${o.initials}` : ''}`), badge(o.serial ?? o.state, o.state === 'sent' ? 'good' : 'warn')), h('p', { class: 'muted' }, `${o.name} · ${o.email} · ${o.address} · ${money(o.price, d.currency)}${o.eta ? ` · due ${day(o.eta)}` : ''}`), h('div', { class: 'row' }, !o.paid && h('button', { onclick: guard(() => post(o, 'paid')) }, `Paid: ${o.name}`), o.state === 'queued' && o.paid && h('button', { onclick: guard(() => post(o, 'cut')) }, `Cut for ${o.name}`), o.state === 'cutting' && h('button', { onclick: guard(() => post(o, 'sent')) }, `Send to ${o.name}`), o.state === 'queued' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this order?')) await post(o, 'cancel') }) }, 'Cancel')))), !d.orders.length && h('p', { class: 'muted' }, 'No orders yet.')]
  } },
  repairs: { label: 'Repairs', async render(state) { const d = await api('/bench'); return [head('Restitching'), d.repairs.map((r) => h('div', { class: 'card row between' }, `${r.serial} · ${r.item} · ${r.name} · ${r.problem}`, h('button', { onclick: guard(async () => { await api(`/repairs/${r.id}`, 'POST', {}); await state.show() }) }, r.state === 'asked' ? 'Arrived' : 'Posted back'))), !d.repairs.length && h('p', { class: 'muted' }, 'No repairs open.')] } },
  hides: { label: 'Hides', async render(state) { const d = await api('/bench'); return [head('Hides'), d.hides.map((x) => h('div', { class: 'card row between' }, `${x.colour} · ${x.area} sq ft`, badge(`${x.spare} not promised`, x.spare < 34 ? 'bad' : 'good'))), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Colour', select('colour', d.hides.map((x) => [x.colour, x.colour]))), field('Square feet arrived', input('area', { type: 'number', min: 1, required: true })))], 'Add hide', async (v) => { await api('/hides', 'POST', v); await state.show() }))] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('order')) guard(() => orderPage(q.get('order')))()
else guard(site)()
