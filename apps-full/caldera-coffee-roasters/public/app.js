import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const drum = () => h('div', { class: 'drum', 'aria-hidden': 'true' }, Array.from({ length: 14 }, (_, i) => h('i', { style: `--i:${i};--r:${18 + (i * 23) % 62}px` })))

async function site() {
  const s = await api('/public/roastery')
  const coffee = select('coffee', s.coffees.map((c) => [c.id, c.name]))
  const names = ['House blend', 'Single origin', 'Decaf', 'Office box', 'Cafe wholesale', 'Grinder hire', 'Barista course', 'Gift month']
  swap(root, h('div', { class: 'site' },
    h('main', {},
      h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'Roasted on Monday, with you by Friday'), h('p', {}, 'A small roastery that prints the farm, the date and how to brew it on every bag.'), h('a', { class: 'cta', href: '#start' }, 'Start a supply'), h('p', { class: 'muted' }, `Next roast ${day(s.next)}`)), drum()),
      h('section', {}, h('div', { class: 'marquee' }, h('div', {}, names.concat(names).map((n, i) => h('span', { 'aria-hidden': String(i >= names.length) }, n))))),
      h('section', { id: 'coffee' }, h('h2', {}, 'In the roaster'), h('div', { class: 'bags' }, s.coffees.map((c) => h('button', { class: 'bag', onclick: () => { coffee.value = c.id; document.getElementById('start').scrollIntoView({ behavior: 'smooth' }) } }, h('strong', {}, c.name), h('span', {}, c.farm), h('small', {}, c.brew), h('b', {}, `${money(c.price, s.currency)} / 250 g`))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Taste samples', 'Choose a schedule', 'Pause any time'].map((x) => h('li', {}, x)))),
      h('section', { id: 'start', class: 'card' }, h('h2', {}, 'Start a supply'), form([field('Coffee', coffee), h('div', { class: 'row' }, field('For', select('kind', s.kinds.map((k) => [k, k]))), field('Bags each time', input('bags', { type: 'number', min: 1, max: 100, value: 1 })), field('How often', select('every', s.every.map((k) => [k, k]), 'Fortnightly'))), field('Your name', input('name', { required: true })), field('Address', input('address', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Start a supply', async (v) => { const r = await api('/public/supplies', 'POST', v); location.href = `/?supply=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Roaster sign-in'))),
    h('aside', {}, h('strong', {}, s.roastery), h('a', { href: '#coffee' }, 'Coffee'), h('a', { href: '#how' }, 'How'), h('a', { href: '#start' }, 'Start'))))
}

async function supplyPage(token, given) {
  const s = given ?? await api('/public/supply/' + token)
  const post = async (body) => supplyPage(token, await api('/public/supply/' + token, 'POST', body))
  const act = (what, label, ask) => h('button', { onclick: guard(async () => { if (!ask || confirm(ask)) await post({ what }) }) }, label)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, s.roastery), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, `${s.bags} × ${s.coffeeName}`), badge(s.state, s.state === 'on' ? 'good' : 'warn')), h('p', {}, `${s.every.toLowerCase()} to ${s.address}`), s.state === 'on' && h('p', {}, `Next roast ${day(s.next)} · ${money(s.bags * s.price, s.currency)}`), h('p', { class: 'muted' }, `${s.farm}. Brew: ${s.brew}.`), s.state !== 'stopped' && h('div', { class: 'row' }, s.state === 'on' ? [act('skip', 'Skip the next one'), act('pause', 'Pause')] : act('resume', 'Resume'), act('stop', 'Stop', 'Stop this supply for good?'))),
    s.state !== 'stopped' && h('details', { class: 'card' }, h('summary', {}, 'Change coffee, bags or schedule'), form([field('Coffee', select('coffee', s.coffees.map((c) => [c.id, c.name]), s.coffee)), field('Bags', input('bags', { type: 'number', min: 1, max: 100, value: s.bags })), field('How often', select('every', ['Weekly', 'Fortnightly', 'Every four weeks'].map((k) => [k, k]), s.every))], 'Save', (v) => post({ what: 'change', ...v }))),
    s.parcels.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Parcels'), s.parcels.map((p) => h('div', { class: 'row between' }, `Roasted ${day(p.roasted)} · ${p.bags} × ${p.coffee}`, h('span', {}, `${money(p.total, s.currency)} ${p.paid ? '· paid' : ''}`))))))
}

const admin = () => shell({ root, appName: 'Caldera Coffee Roasters', screens: {
  roast: { label: 'Roast', async render(state) {
    const d = await api('/roast')
    return [head('Roast sheet'), h('p', {}, day(d.date)), d.sheet.map((l) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${l.name}: ${l.bags} bags`), l.short ? badge('not enough green', 'bad') : null), h('p', { class: 'muted' }, `Needs ${(l.grams / 1000).toFixed(1)} kg green · ${(l.stock / 1000).toFixed(1)} kg in store`), form([field(`Delivery of ${l.name}, kg`, input('kg', { type: 'number', min: 1, required: true }))], 'Add stock', async (v) => { await api(`/coffees/${l.coffee}/green`, 'POST', v); await state.show() }))), h('button', { class: 'primary', disabled: d.date !== d.today, onclick: guard(async () => { if (confirm('Roast done? This makes the parcels.')) { await api('/roast', 'POST', {}); await state.show() } }) }, d.date === d.today ? 'Roasted: make parcels' : `Roast day is ${day(d.date)}`)]
  } },
  post: { label: 'Post', async render(state) {
    const d = await api('/roast')
    const post = (p, what) => guard(async () => { await api(`/parcels/${p.id}`, 'POST', { what }); await state.show() })
    return [head('Parcels'), d.parcels.map((p) => h('div', { class: 'card row between' }, `${p.name} · ${p.bags} × ${p.coffee} · ${p.address} · ${money(p.total, d.currency)}`, h('span', { class: 'row' }, p.sent ? badge('sent', 'good') : h('button', { onclick: post(p, 'sent') }, 'Sent'), p.paid ? badge('paid', 'good') : h('button', { onclick: post(p, 'paid') }, 'Paid')))), !d.parcels.length && h('p', { class: 'muted' }, 'Nothing to send.')]
  } },
  customers: { label: 'Customers', async render() { const d = await api('/roast'); return [head('Customers'), d.supplies.map((s) => h('div', { class: 'card row between' }, `${s.name} · ${s.kind} · ${s.bags} × ${s.coffee} every ${s.every} days`, badge(s.state === 'on' ? `next ${s.next.slice(5)}` : s.state, s.state === 'on' ? 'good' : 'warn'))), !d.supplies.length && h('p', { class: 'muted' }, 'No supplies yet.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('supply')) guard(() => supplyPage(q.get('supply')))()
else guard(site)()
