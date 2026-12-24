import { $, h, api, field, input, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const next = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toLocaleDateString('en-CA') }
const firstSunday = () => { const x = new Date(); x.setDate(x.getDate() + 14 + (7 - x.getDay()) % 7); return x }
const owl = () => h('div', { class: 'owl', 'aria-hidden': 'true' }, h('i'), h('i'), h('b'))

async function site() {
  const s = await api('/public/wood')
  const found = h('div', { class: 'found', 'aria-live': 'polite' })
  const take = (t, q) => swap(found, h('div', { class: 'card stack' }, h('h3', {}, `${t.name} · ${money(t.total, s.currency)}`), h('p', {}, `${t.stairs} steps up, sleeps ${t.sleeps}.`), form([field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true })), field('Anything we should know', input('note'))], 'Hold it', async (v) => { const r = await api('/public/stays', 'POST', { ...v, ...q, tree: t.id }); location.href = `/?tree=${r.token}` })))
  const from = firstSunday(), to = new Date(from); to.setDate(to.getDate() + 2)
  const names = s.trees.map((t) => t.name).concat(['Stargazer', 'Snug'])
  swap(root, h('div', { class: 'site' },
    h('main', {},
      h('section', { class: 'stacked' }, owl(), h('h1', {}, 'Sleep where the owls are'), h('p', {}, 'Six timber treehouses in managed woodland, heated, plumbed and reached by a proper stair.'), h('a', { class: 'cta', href: '#check' }, 'Check availability')),
      h('div', { class: 'marquee', 'aria-hidden': 'true' }, h('div', {}, names.concat(names).map((n) => h('span', {}, n)))),
      h('section', { id: 'trees' }, h('h2', {}, 'Pick your tree'), h('div', { class: 'trees' }, s.trees.map((t) => h('article', { class: 'card' }, h('h3', {}, t.name), h('p', {}, t.about), h('p', { class: 'muted' }, `Sleeps ${t.sleeps} · ${t.stairs} steps · from ${money(t.night, s.currency)}`), t.closed && badge('closed for now', 'warn'))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Pick your tree', 'Arrive before dusk', 'Breakfast in a basket'].map((x) => h('li', {}, x)))),
      h('section', { id: 'check', class: 'card' }, h('h2', {}, 'Check availability'), form([h('div', { class: 'row' }, field('Arrive', input('arrive', { type: 'date', min: next(1), value: from.toLocaleDateString('en-CA'), required: true })), field('Leave', input('leave', { type: 'date', min: next(2), value: to.toLocaleDateString('en-CA'), required: true })), field('Guests', input('guests', { type: 'number', min: 1, max: 6, value: 2 })))], 'See free trees', async (q) => { const list = await api('/public/free?' + new URLSearchParams(q)); swap(found, list.length ? list.map((t) => h('button', { class: 'pick', onclick: () => take(t, q) }, h('strong', {}, t.name), h('span', {}, money(t.total, s.currency)))) : h('p', {}, 'No trees free for those nights.')) }), found, h('p', { class: 'muted' }, 'Full refund four weeks ahead, half two weeks ahead.')),
      h('footer', {}, h('a', { href: '/?admin' }, 'Lodge sign-in'))),
    h('nav', { class: 'dock', 'aria-label': 'Sections' }, h('a', { href: '#trees' }, 'Trees'), h('a', { href: '#how' }, 'How'), h('a', { href: '#check' }, 'Check'), h('a', { href: `tel:${s.phone}` }, 'Ring'))))
}

async function stayPage(token, given) {
  const s = given ?? await api('/public/stay/' + token)
  const post = async (body) => stayPage(token, await api('/public/stay/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, s.wood), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, s.tree), badge({ held: 'held, pay to confirm', booked: 'confirmed', gone: 'thank you', cancelled: 'cancelled' }[s.state], s.state === 'cancelled' ? 'bad' : s.state === 'held' ? 'warn' : 'good')), h('p', {}, `${day(s.arrive)} to ${day(s.leave)} · ${s.guests} guests · ${s.stairs} steps up`), h('p', { class: 'figure' }, money(s.total, s.currency)), h('p', {}, `Paid ${money(s.paid, s.currency)}`), s.code ? h('p', { class: 'code' }, `Door code ${s.code}`) : s.state === 'booked' && h('p', {}, 'Your door code appears here on the day you arrive.')),
    s.canBasket && h('div', { class: 'card' }, form([field(`Breakfast baskets at ${money(s.basket, s.currency)} each`, input('baskets', { type: 'number', min: 0, value: s.baskets }))], 'Update baskets', (v) => post({ what: 'baskets', ...v }))),
    ['held', 'booked'].includes(s.state) && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Cancel? You would get back ${money(s.refund, s.currency)}.`)) await post({ what: 'cancel' }) }) }, 'Cancel the stay'), h('p', { class: 'muted' }, `Arrive before dusk. The lodge: ${s.phone}.`)))
}

const admin = () => shell({ root, appName: 'Canopy Treehouses', screens: {
  stays: { label: 'Stays', async render(state) {
    const d = await api('/lodge')
    const post = async (s, body) => { await api(`/stays/${s.id}`, 'POST', body); await state.show() }
    return [head('Stays'), d.stays.map((s) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${day(s.arrive)} · ${s.tree_name} · ${s.name}`), badge(s.state, s.state === 'booked' ? 'good' : 'warn')), h('p', { class: 'muted' }, `to ${day(s.leave)} · ${s.guests} guests · ${s.phone} · ${money(s.paid, d.currency)} paid, ${money(s.owing, d.currency)} owing${s.baskets ? ` · ${s.baskets} baskets` : ''}${s.note ? ` · ${s.note}` : ''}`), s.state !== 'gone' && s.owing > 0 && form([field(`Payment from ${s.name}`, input('amount', { type: 'number', step: '0.01', value: s.owing / 100 }))], 'Record', (v) => post(s, { what: 'payment', amount: toCents(v.amount) })), h('div', { class: 'row' }, s.state === 'booked' && s.arrive <= d.today && h('button', { onclick: guard(() => post(s, { what: 'out' })) }, 'Checked out'), s.state === 'held' && !s.paid && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Release this hold?')) await post(s, { what: 'release' }) }) }, 'Release')))), !d.stays.length && h('p', { class: 'muted' }, 'No stays.')]
  } },
  round: { label: 'Round', async render(state) { const d = await api('/lodge'); return [head('Morning round'), h('h2', {}, 'Baskets'), d.baskets.map((b) => h('p', {}, `${b.tree}${b.note ? ` · ${b.note}` : ''}`)), !d.baskets.length && h('p', { class: 'muted' }, 'No baskets today.'), h('h2', {}, 'To clean'), d.clean.map((s) => h('div', { class: 'card row between' }, `${s.tree_name} · left ${day(s.leave)}`, h('button', { onclick: guard(async () => { await api(`/stays/${s.id}`, 'POST', { what: 'cleaned' }); await state.show() }) }, `${s.tree_name} cleaned`))), !d.clean.length && h('p', { class: 'muted' }, 'All clean.'), h('h2', {}, 'Trees'), d.trees.map((t) => h('div', { class: 'card' }, form([field(`${t.name}: closed because (blank to open)`, input('closed', { value: t.closed }))], 'Save', async (v) => { const r = await api(`/trees/${t.id}`, 'POST', v); await state.show(); if (r.affected) alert(`${r.affected} booking(s) need moving`) })))] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('tree')) guard(() => stayPage(q.get('tree')))()
else guard(site)()
