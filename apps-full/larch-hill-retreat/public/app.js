import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long' })

async function site() {
  const s = await api('/public/house')
  const reserve = h('div', { 'aria-live': 'polite' })
  const take = (r) => { swap(reserve, h('div', { class: 'card stack' }, h('h3', {}, `${r.title}, ${day(r.arrive)}`), form([field('Room', select('room', [['single', `Single, ${money(r.single, s.currency)} (${r.singleLeft ? r.singleLeft + ' left' : 'waiting list'})`], ['shared', `Shared, ${money(r.shared, s.currency)} (${r.sharedLeft ? r.sharedLeft + ' beds left' : 'waiting list'})`]])), field('Food we should know about', input('diet')), field('Voucher code (optional)', input('voucher')), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Reserve a place', async (v) => { const x = await api('/public/guests', 'POST', { ...v, retreat: r.id }); location.href = `/?stay=${x.token}` }))); reserve.scrollIntoView({ behavior: 'smooth' }) }
  const also = ['Cookery and rest', 'Sketching', 'Midweek solo', 'New year reset']
  const strip = [...s.retreats.map((r) => r.title), ...also]
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, s.house), h('nav', {}, h('a', { href: '#dates' }, 'Weekends'), h('a', { href: '#how' }, 'How'), h('a', { href: '#gift' }, 'Gift'))),
    h('main', {},
      h('section', { class: 'centre' }, h('h1', {}, 'Three days of nothing urgent'), h('p', {}, 'A hillside house with twelve beds, shared meals and no timetable after lunch.'), h('a', { class: 'cta', href: '#dates' }, 'Reserve a place'), h('div', { class: 'marquee', 'aria-hidden': 'true' }, h('div', {}, [...strip, ...strip].map((t) => h('span', {}, t))))),
      h('section', { id: 'dates' }, h('h2', {}, 'Choose a weekend'), s.retreats.map((r) => h('article', { class: 'weekend' }, h('p', {}, day(r.arrive)), h('div', {}, h('h3', {}, r.title), h('p', {}, `${r.nights} nights · from ${money(r.shared, s.currency)} · ${r.singleLeft + r.sharedLeft} of 12 beds free`)), h('button', { onclick: () => take(r), 'aria-label': `Reserve ${r.title}` }, 'Reserve'))), !s.retreats.length && h('p', {}, 'New dates soon.'), reserve),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Choose a weekend', 'Arrive Friday', 'Leave rested'].map((x) => h('li', {}, x)))),
      h('section', { id: 'gift', class: 'card' }, h('h2', {}, 'Gift voucher'), form([field('Amount in pounds', input('amount', { type: 'number', min: 20, max: 1000, value: 100 })), field('Who is it for', input('forname', { required: true })), field('Your name', input('name', { required: true })), field('Your email', input('email', { type: 'email', required: true }))], 'Ask for a voucher', async (v, el) => { await api('/public/vouchers', 'POST', { ...v, amount: toCents(v.amount) }); el.reset(); alert('Thank you. We will send the code once payment arrives.') })),
      h('footer', {}, h('a', { href: '/?admin' }, 'House sign-in')))))
}

async function stayPage(token, given) {
  const g = given ?? await api('/public/stay/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, g.house), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, g.title), badge(g.state === 'booked' ? 'your bed is held' : g.state === 'waiting' ? 'waiting list' : 'cancelled', g.state === 'booked' ? 'good' : 'warn')), h('p', {}, `${day(g.arrive)} · ${g.nights} nights · ${g.room} room`), g.diet && h('p', {}, `Meals: ${g.diet}`), g.voucher > 0 && h('p', {}, `Voucher ${money(g.voucher, g.currency)}`), h('p', {}, `Paid ${money(g.paid, g.currency)} of ${money(g.price, g.currency)}`), g.state === 'booked' && g.deposit > 0 && h('p', { class: 'figure' }, `Deposit ${money(g.deposit, g.currency)}`), g.state === 'booked' && g.due > 0 && h('p', {}, `Balance by ${day(g.balanceBy)}`), g.state !== 'cancelled' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Give up your place?')) await stayPage(token, await api(`/public/stay/${token}/cancel`, 'POST', {})) }) }, 'Give up my place')), h('p', { class: 'muted' }, `Ring ${g.phone}`)))
}

const admin = () => shell({ root, appName: 'Larch Hill Retreat', screens: {
  weekends: { label: 'Weekends', async render(state) {
    const d = await api('/desk')
    const post = async (g, body) => { await api(`/guests/${g.id}`, 'POST', body); await state.show() }
    return [head('Weekends'), d.retreats.map((r) => h('details', { class: 'card', open: state.open === r.id, ontoggle: (e) => { if (e.target.open) state.open = r.id } }, h('summary', {}, `${day(r.arrive)} · ${r.title} `, badge(`${12 - r.singleLeft - r.sharedLeft} of 12`, 'good')), h('p', {}, `Meals: ${r.guests.filter((g) => g.state === 'booked' && g.diet).map((g) => `${g.name} (${g.diet})`).join(', ') || 'no special needs'}`), r.guests.map((g) => h('div', { class: 'guest' }, h('p', {}, `${g.name} · ${g.room} · ${g.state} · ${money(g.paid + g.voucher, d.currency)} of ${money(g.price, d.currency)} · ${g.phone}`), g.state === 'booked' && g.paid + g.voucher < g.price && form([field(`Payment from ${g.name}`, input('amount', { type: 'number', step: '0.01', required: true }))], 'Record', (v) => post(g, { what: 'payment', amount: toCents(v.amount) })), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Cancel ${g.name}?`)) await post(g, { what: 'cancel' }) }) }, `Cancel ${g.name}`))))),
      h('div', { class: 'card' }, h('h2', {}, 'Add a retreat'), form([field('Title', input('title', { required: true })), field('Theme', select('theme', d.themes.map((t) => [t, t]))), h('div', { class: 'row' }, field('Arrive', input('arrive', { type: 'date', required: true })), field('Nights', input('nights', { type: 'number', value: 2 }))), h('div', { class: 'row' }, field('Single price', input('single', { type: 'number', required: true })), field('Shared price', input('shared', { type: 'number', required: true })))], 'Add', async (v) => { await api('/retreats', 'POST', { ...v, single: toCents(v.single), shared: toCents(v.shared) }); await state.show() }))]
  } },
  vouchers: { label: 'Vouchers', async render(state) { const d = await api('/desk'); return [head('Vouchers'), d.vouchers.map((v) => h('div', { class: 'card row between' }, `${v.code} · ${v.buyer} for ${v.forname} · ${money(v.balance, d.currency)} left`, v.active ? badge('active', 'good') : h('button', { onclick: guard(async () => { await api(`/vouchers/${v.code}`, 'POST', {}); await state.show() }) }, `Paid: ${v.buyer}`))), !d.vouchers.length && h('p', { class: 'muted' }, 'No vouchers yet.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('stay')) guard(() => stayPage(q.get('stay')))()
else guard(site)()
