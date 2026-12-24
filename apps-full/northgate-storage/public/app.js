import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const doors = () => h('div', { class: 'mosaic', 'aria-hidden': 'true' }, Array.from({ length: 12 }, (_, i) => h('i', { style: `--i:${i}` })))

async function site() {
  const s = await api('/public/store')
  const size = select('size', s.sizes.map((x) => [x.id, `${x.name} · ${money(x.rent, s.currency)} a month${x.free ? '' : ' (full)'}`]))
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'rail', 'aria-label': 'Sections' }, h('strong', {}, s.store), h('a', { href: '#sizes' }, 'Sizes'), h('a', { href: '#how' }, 'How'), h('a', { href: '#reserve' }, 'Reserve')),
    h('main', {},
      h('section', { class: 'hero' }, h('div', {}, h('h1', {}, 'Your things, dry and yours to visit'), h('p', {}, 'Indoor units with your own lock, gate access from six to midnight and no minimum term.'), h('a', { class: 'cta', href: '#reserve' }, 'Reserve a unit')), doors()),
      h('section', { id: 'sizes' }, h('h2', {}, 'Sizes'), h('ul', { class: 'rows' }, s.sizes.map((x) => h('li', {}, h('button', { onclick: () => { size.value = x.id; document.getElementById('reserve').scrollIntoView({ behavior: 'smooth' }) } }, h('strong', {}, x.name), h('span', {}, `${x.sqft} sq ft`), h('b', {}, money(x.rent, s.currency)), badge(x.free ? `${x.free} free` : 'full', x.free ? 'good' : 'warn')))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Pick a size', 'Sign once', 'Get your gate code'].map((x) => h('li', {}, x)))),
      h('section', { id: 'reserve', class: 'card' }, h('h2', {}, 'Reserve a unit'), h('p', { class: 'muted' }, 'You pay monthly. Leave when you like once the account is settled. No food, fuel, animals or anything illegal. Unpaid for two weeks and the gate code stops working.'), form([field('Size', size), field('Start', input('start', { type: 'date', min: s.today, value: s.today, required: true })), field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Sign by typing your name again', input('signature', { required: true })), h('label', { class: 'row' }, input('agree', { type: 'checkbox', required: true }), 'I agree to these terms')], 'Reserve', async (v) => { const r = await api('/public/reserve', 'POST', { ...v, agree: !!v.agree }); location.href = `/?unit=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Office sign-in')))))
}

async function unitPage(token) {
  const u = await api('/public/unit/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, u.store), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, `Unit ${u.unit}`), badge(u.locked ? 'gate locked' : { reserved: 'reserved', in: 'yours', gone: 'ended' }[u.state], u.locked ? 'bad' : u.state === 'in' ? 'good' : 'warn')), h('p', {}, `${u.name} · ${money(u.rent, u.currency)} a month from ${day(u.start)}`),
    u.state === 'reserved' && h('p', {}, `Pay the first month at the office or ring ${u.phone}. Your gate code appears here.`), u.pin && h('p', { class: 'pin' }, u.pin), u.locked && h('p', { class: 'error' }, `Rent is overdue. Ring ${u.phone}.`)),
    u.bills.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Bills'), u.bills.map((b) => h('div', { class: 'row between' }, day(b.period), h('span', { class: 'row' }, money(b.amount, u.currency), badge(b.paid ? 'paid' : 'due', b.paid ? 'good' : 'warn'))))), h('p', { class: 'muted' }, 'Keep this address private: it shows your code.')))
}

const admin = () => shell({ root, appName: 'Northgate Storage', screens: {
  lets: { label: 'Lets', async render(state) {
    const d = await api('/office')
    const act = (l, what, label, ask) => h('button', { onclick: guard(async () => { if (ask && !confirm(ask)) return; await api(`/lets/${l.id}`, 'POST', { what }); await state.show() }) }, label)
    return [head('Lets'), d.lets.map((l) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${l.unit} · ${l.name}`), badge(l.locked ? 'locked out' : l.state === 'in' ? 'moved in' : 'reserved', l.locked ? 'bad' : l.state === 'in' ? 'good' : 'warn')), h('p', { class: 'muted' }, `${l.email} · ${l.phone} · from ${day(l.start)}${l.owing ? ` · owes ${money(l.owing, d.currency)}` : ''}`), h('div', { class: 'row' }, l.state === 'reserved' && [act(l, 'movein', 'First month paid: move in'), act(l, 'cancel', 'Cancel', 'Cancel this reservation?')], l.owing > 0 && act(l, 'paid', 'Record payment'), l.state === 'in' && act(l, 'moveout', 'Move out', `End the let of ${l.unit}?`)))), !d.lets.length && h('p', { class: 'muted' }, 'No lets yet.')]
  } },
  units: { label: 'Units', async render() { const d = await api('/office'); return [head('Units'), h('div', { class: 'units' }, d.units.map((u) => h('div', { class: `unit ${u.state ?? 'free'}` }, h('strong', {}, u.code), h('small', {}, u.who ?? 'free'), h('small', {}, u.size))))] } },
  gate: { label: 'Gate', async render() { const d = await api('/office'); return [head('Gate log'), h('p', { class: 'muted' }, `Keypad key: ${d.gatekey}`), d.gate.map((g) => h('div', { class: 'card row between' }, `${new Date(g.at).toLocaleString()} · ${g.unit ?? 'unknown'}`, badge(g.why, g.ok ? 'good' : 'bad'))), !d.gate.length && h('p', { class: 'muted' }, 'No attempts yet.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('unit')) guard(() => unitPage(q.get('unit')))()
else guard(site)()
