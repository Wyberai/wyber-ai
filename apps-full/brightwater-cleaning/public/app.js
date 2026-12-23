import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const WD = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const shine = () => h('div', { class: 'window', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'), h('b'), h('em', { style: '--x:20%;--y:25%' }), h('em', { style: '--x:72%;--y:60%' }), h('em', { style: '--x:55%;--y:15%' }))

async function site() {
  const f = await api('/public/firm')
  const service = select('service', f.services.map((s) => [s.id, s.name]), f.services[0].id)
  const rooms = input('rooms', { type: 'number', min: 0, max: 20, value: 2 }), baths = input('baths', { type: 'number', min: 0, max: 10, value: 1 })
  const figure = h('p', { class: 'figure', 'aria-live': 'polite' })
  const quote = guard(async () => { const q = await api(`/public/price?service=${service.value}&rooms=${rooms.value}&baths=${baths.value}`); figure.textContent = `${money(q.price, f.currency)} a visit · about ${q.hours} hours` })
  for (const x of [service, rooms, baths]) x.addEventListener('change', quote)
  quote()
  swap(root, h('div', { class: 'site' },
    h('aside', {}, h('strong', {}, f.firm), h('a', { href: '#services' }, 'Services'), h('a', { href: '#how' }, 'How it works'), h('a', { href: '#price' }, 'Get a price'), h('span', {}, f.phone)),
    h('main', {},
      h('section', { class: 'hero' }, h('div', {}, h('h1', {}, 'The flat you forgot you had'), h('p', {}, 'A local team paid properly, insured, and matched to you so the same person comes back each time.'), h('a', { class: 'cta', href: '#price' }, 'Get a price')), shine()),
      h('section', { id: 'services' }, h('h2', {}, 'Services'), h('div', { class: 'rows' }, f.services.map((s) => h('details', {}, h('summary', {}, h('strong', {}, s.name), h('span', {}, `${s.kind}${s.every ? ` · every ${s.every} days` : ' · one off'} · from ${money(s.base, f.currency)}`)), h('ul', {}, s.list.split('\n').map((t) => h('li', {}, t))), h('button', { onclick: () => { service.value = s.id; quote(); document.getElementById('price').scrollIntoView({ behavior: 'smooth' }) } }, 'Price this'))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Send room count', 'We confirm a fixed price', 'Same cleaner each visit'].map((x) => h('li', {}, x)))),
      h('section', { id: 'price', class: 'card' }, h('h2', {}, 'Get a price'), form([field('Service', service), h('div', { class: 'row two' }, field('Rooms', rooms), field('Bathrooms', baths)), figure, field('Best day', select('weekday', WD.slice(1).map((d, i) => [i + 1, d]))), field('Address', input('address', { required: true })), field('Getting in', input('access', { placeholder: 'Key safe, buzzer, you will be in' })), field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Ask for this clean', async (v) => { const r = await api('/public/homes', 'POST', v); location.href = `/?home=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Team sign-in')))))
}

async function homePage(token, given) {
  const x = given ?? await api('/public/home/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, x.firm), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, x.service), badge(x.state === 'on' ? 'booked' : x.state, x.state === 'on' ? 'good' : 'warn')), h('p', {}, `${x.address} · ${x.rooms} rooms, ${x.baths} bathrooms`), h('p', { class: 'figure' }, `${money(x.price, x.currency)} a visit`), h('p', {}, x.cleaner ? `Your cleaner is ${x.cleaner}.` : 'We are matching you with a cleaner.')),
    x.visits.map((v) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, day(v.date)), badge(v.state, v.state === 'done' ? 'good' : v.state === 'skipped' ? 'bad' : '')), v.done.length > 0 && h('small', {}, v.done.join(' · ')), v.can_skip && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Skip this visit?')) await homePage(token, await api('/public/home/' + token, 'POST', { visit: v.id })) }) }, 'Skip this one'))), h('p', { class: 'muted' }, `Skips need two clear days. Questions: ${x.phone}.`)))
}

const admin = () => shell({ root, appName: 'Brightwater Cleaning', screens: {
  rounds: { label: 'This week', async render(state) {
    const d = await api('/rota')
    const post = (vid, body) => guard(async () => { await api(`/visits/${vid}`, 'POST', body); await state.show() })
    return [head('This week'), d.visits.map((v) => { const ticks = v.list.map((t) => h('label', { class: 'row' }, h('input', { type: 'checkbox', value: t, checked: v.done.includes(t), disabled: v.state === 'done' }), t)); return h('details', { class: 'card', open: state.open === v.id, ontoggle: (e) => { if (e.target.open) state.open = v.id } }, h('summary', {}, `${day(v.date)} · ${v.cleaner} · ${v.address} `, badge(v.state, v.state === 'done' ? 'good' : '')), h('p', { class: 'muted' }, `${v.service} · ${v.hours} h · ${v.access || 'no access note'}`), ticks, v.state === 'due' && v.date <= d.today && h('button', { class: 'primary', onclick: () => post(v.id, { done: ticks.map((l) => l.querySelector('input')).filter((i) => i.checked).map((i) => i.value) })() }, 'Finish visit')) }), !d.visits.length && h('p', { class: 'muted' }, 'No visits this week.'), d.unpaid.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Waiting for payment'), d.unpaid.map((u) => h('div', { class: 'row between' }, `${day(u.date)} · ${u.address} · ${money(u.price, d.currency)}`, h('button', { onclick: post(u.id, { paid: true }) }, 'Paid'))))]
  } },
  homes: { label: 'Homes', async render(state) {
    const d = await api('/rota')
    return [head('Homes'), d.homes.map((x) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${x.address} · ${x.name}`), badge(x.state === 'on' ? 'booked' : 'waiting', x.state === 'on' ? 'good' : 'warn')), h('p', {}, `${x.service} · ${money(x.price, d.currency)} · ${x.hours} h · prefers ${WD[x.weekday]}`), state.me.role === 'owner' && d.cleaners.length > 0 && form([h('div', { class: 'row' }, field('Cleaner', select('cleaner', d.cleaners.map((c) => [c.id, c.name]), x.cleaner ?? d.cleaners[0].id)), field('First date', input('start', { type: 'date', required: true })))], x.state === 'on' ? 'Change' : 'Assign', async (v) => { await api(`/homes/${x.id}/assign`, 'POST', v); await state.show() }), state.me.role === 'owner' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('End this arrangement?')) { await api(`/homes/${x.id}/end`, 'POST', {}); await state.show() } }) }, 'End'))), !d.homes.length && h('p', { class: 'muted' }, 'No homes yet.')]
  } },
  team: { label: 'Team', owner: true, async render(state) {
    const d = await api('/rota')
    return [head('Team'), d.cleaners.map((c) => h('div', { class: 'card stack' }, h('strong', {}, c.name), h('div', { class: 'load' }, c.load.map((n, i) => h('span', { class: c.days.split(',').includes(String(i + 1)) ? '' : 'off' }, WD[i + 1].slice(0, 3), h('b', {}, `${n}/${c.hours}h`)))))), h('div', { class: 'card' }, form([field('Name', input('name', { required: true })), field('Working days, 1 is Monday', input('days', { value: '1,2,3,4,5' })), field('Hours a day', input('hours', { type: 'number', step: '0.5', value: 6 }))], 'Add cleaner', async (v) => { await api('/cleaners', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('home')) guard(() => homePage(q.get('home')))()
else guard(site)()
