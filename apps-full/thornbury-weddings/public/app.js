import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
const barn = () => { const d = h('div', { class: 'barn', 'aria-hidden': 'true' }); d.innerHTML = '<svg viewBox="0 0 320 240"><path class="wall" d="M40 210V110l120-70 120 70v100z"/><path class="door" d="M130 210v-62a30 30 0 0 1 60 0v62"/><path class="string" d="M30 70q65 46 130 0t130 0"/><g class="lamps"><circle cx="62" cy="88" r="4"/><circle cx="95" cy="93" r="4"/><circle cx="128" cy="85" r="4"/><circle cx="192" cy="85" r="4"/><circle cx="225" cy="93" r="4"/><circle cx="258" cy="88" r="4"/></g><path class="ground" d="M0 212h320"/></svg>'; return d }

async function site() {
  const v = await api('/public/venue')
  const pack = select('package', v.packages.map((p) => [p.id, p.name]), v.packages[0].id)
  const date = h('select', { name: 'date', 'aria-label': 'Date', required: true })
  const load = guard(async () => { const r = await api('/public/dates?package=' + pack.value); date.replaceChildren(...r.dates.map((d) => h('option', { value: d }, day(d)))) })
  pack.addEventListener('change', load)
  load()
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, v.venue), h('a', { href: '#packages' }, 'Packages'), h('a', { href: '#how' }, 'How'), h('a', { href: '#date' }, 'Dates')),
    h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'A barn, a lawn and one couple a weekend'), h('p', {}, 'A stone barn on a working farm that takes one wedding per weekend so nobody shares your day.'), h('a', { class: 'cta', href: '#date' }, 'Check a date')), barn()),
    h('section', { id: 'packages' }, h('h2', {}, 'Packages'), v.packages.map((p) => h('button', { class: 'row-pack', onclick: () => { pack.value = p.id; load(); document.getElementById('date').scrollIntoView({ behavior: 'smooth' }) } }, h('span', { class: 'tick', 'aria-hidden': 'true' }, '✓'), h('span', {}, h('strong', {}, p.name), h('small', {}, `${p.note} Up to ${p.guests} guests.`)), h('b', {}, money(p.price, v.currency))))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Walk the grounds', 'Hold your date', 'Plan with one coordinator'].map((x) => h('li', {}, x)))),
    h('section', { id: 'date', class: 'card' }, h('h2', {}, 'Check a date'), form([field('Package', pack), field('Date', date), field('Your names', input('couple', { required: true, placeholder: 'Sam and Alex' })), field('Guests', input('guests', { type: 'number', min: 2, value: 80, required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { type: 'tel', required: true }))], 'Hold this date for two weeks', async (x) => { const r = await api('/public/weddings', 'POST', x); location.href = `/?ours=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'Coordinator sign-in'), h('span', {}, v.phone))))
}

const sheet = (plan, remove) => h('div', { class: 'timeline' }, plan.map((l) => h('div', {}, h('time', {}, l.at), h('span', {}, h('strong', {}, l.what), h('small', {}, l.who)), remove && l.by_ === 'Couple' ? h('button', { class: 'ghost', 'aria-label': `Remove ${l.what}`, onclick: guard(() => remove(l)) }, '×') : h('i'))))
const planForm = (submit) => form([h('div', { class: 'row' }, field('Time', input('at', { type: 'time', required: true })), field('What happens', input('what', { required: true })), field('Who', input('who')))], 'Add to run sheet', submit)

async function oursPage(token, given) {
  const w = given ?? await api('/public/wedding/' + token)
  const post = async (body) => oursPage(token, await api('/public/wedding/' + token, 'POST', body))
  const live = ['held', 'booked'].includes(w.state)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, w.couple), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, day(w.date)), badge(w.state, w.state === 'booked' ? 'good' : live ? 'warn' : 'bad')), h('p', {}, `${w.package} · ${w.guests} guests · ${money(w.price, w.currency)}`), w.state === 'held' && h('p', {}, `Held until ${day(w.held_until)}. We confirm it when you say yes.`), live && form([field('Come and walk the grounds', input('date', { type: 'date', min: w.today, value: w.visit ?? '', required: true }))], w.visit ? 'Change visit' : 'Arrange visit', (x) => post({ what: 'visit', date: x.date }))),
    w.payments.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Payments'), w.payments.map((p) => h('div', { class: 'row between' }, h('span', {}, `${p.label} · ${money(p.amount, w.currency)}`), badge(p.paid ? 'received' : `due ${p.due}`, p.paid ? 'good' : p.due < w.today ? 'bad' : '')))),
    w.state === 'booked' && h('div', { class: 'card stack' }, h('h2', {}, 'The day'), sheet(w.plan, (l) => post({ what: 'remove', entry: l.id })), planForm((x) => post({ what: 'plan', ...x }))), h('p', { class: 'muted' }, `Questions: ${w.phone}.`)))
}

const admin = () => shell({ root, appName: 'Thornbury Weddings', screens: {
  dates: { label: 'Dates', async render(state) {
    const d = await api('/book')
    const own = state.me.role === 'owner'
    const post = (path) => guard(async () => { await api(path, 'POST', {}); await state.show() })
    return [head('Dates'), d.weddings.map((w) => h('details', { class: 'card stack', open: state.open === w.id, ontoggle: (e) => { if (e.target.open) state.open = w.id } }, h('summary', {}, `${day(w.date)} · ${w.couple} · ${w.package} `, badge(w.state, w.state === 'booked' ? 'good' : 'warn')), h('p', { class: 'muted' }, `${w.guests} guests · ${w.phone} · ${w.email}${w.visit ? ` · visiting ${w.visit}` : ''}${w.held_until ? ` · held to ${w.held_until}` : ''}`), own && w.state === 'held' && h('button', { class: 'primary', onclick: post(`/weddings/${w.id}/confirm`) }, 'Confirm booking'), own && h('button', { class: 'ghost', onclick: () => { if (confirm(`Release ${w.date}?`)) post(`/weddings/${w.id}/release`)() } }, 'Release date'), w.payments.map((p) => h('div', { class: 'row between' }, `${p.label} · ${money(p.amount, d.currency)} · due ${p.due}`, own ? h('button', { onclick: post(`/payments/${p.id}`) }, p.paid ? 'Received ✓' : 'Mark received') : badge(p.paid ? 'received' : 'due'))), w.state === 'booked' && [sheet(w.plan), planForm(async (x) => { await api(`/weddings/${w.id}/plan`, 'POST', x); await state.show() })])), !d.weddings.length && h('p', { class: 'muted' }, 'No dates held.')]
  } },
  money: { label: 'Money', owner: true, async render() {
    const d = await api('/book')
    const due = d.weddings.flatMap((w) => w.payments.filter((p) => !p.paid).map((p) => ({ ...p, couple: w.couple }))).sort((a, b) => a.due.localeCompare(b.due))
    return [head('Money to come'), h('div', { class: 'card' }, due.map((p) => h('div', { class: 'row between' }, `${p.due} · ${p.couple} · ${p.label}`, h('span', {}, money(p.amount, d.currency), ' ', p.due < d.today ? badge('overdue', 'bad') : null))), !due.length && h('p', { class: 'muted' }, 'Nothing outstanding.'))]
  } },
  packs: { label: 'Packages', owner: true, async render(state) {
    const v = await api('/public/venue')
    return [head('Packages'), v.packages.map((p) => h('details', { class: 'card' }, h('summary', {}, `${p.name} · ${money(p.price, v.currency)}`), form([field('Price', input('price', { type: 'number', value: p.price / 100 })), field('Guests', input('guests', { type: 'number', value: p.guests })), field('Note', input('note', { value: p.note }))], 'Save', async (x) => { await api(`/packages/${p.id}`, 'POST', { ...x, price: toCents(x.price) }); await state.show() })))]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('ours')) guard(() => oursPage(q.get('ours')))()
else guard(site)()
