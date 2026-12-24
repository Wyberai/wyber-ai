import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const ticks = (days, on = []) => { const boxes = days.map((d) => [d, h('input', { type: 'checkbox', checked: on.includes(d) })]); return { node: h('fieldset', {}, h('legend', {}, 'Days'), h('div', { class: 'row' }, boxes.map(([d, b]) => h('label', { class: 'row' }, b, d)))), value: () => boxes.filter(([, b]) => b.checked).map(([d]) => d) } }

async function site() {
  const s = await api('/public/club')
  const out = h('div', { 'aria-live': 'polite' })
  const days = ticks(s.days)
  const offers = [['After school place', `${money(s.session, s.currency)} a session, collected from the school gate`], ['Holiday week', 'Ask us about half terms'], ['Forest day', 'Mud, fires and wellies'], ['Art afternoon', 'Paint that washes out, mostly'], ['Sports hour', 'On the field when it is dry'], ['Late pick up', `We close at six; after that it is ${money(s.late, s.currency)}`], ['Sibling place', 'Ten percent off for a brother or sister'], ['Snack', 'Something that is not crisps']]
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'rail', 'aria-label': 'Sections' }, h('strong', {}, s.club), h('a', { href: '#offer' }, 'The club'), h('a', { href: '#how' }, 'How'), h('a', { href: '#join' }, 'Join')),
    h('main', {},
      h('section', { class: 'centre' }, h('div', { class: 'rings', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('b', {}, '🍐')), h('h1', {}, 'Snack, homework, then mud'), h('p', {}, 'A registered club that walks children from the gate and feeds them something that is not crisps.'), h('a', { class: 'cta', href: '#join' }, 'Register interest'), h('p', { class: 'spaces' }, s.days.map((d) => h('span', {}, `${d} ${s.spaces[d] > 0 ? `${s.spaces[d]} free` : 'full'}`)))),
      h('section', { id: 'offer' }, h('h2', {}, 'What goes on'), h('ul', { class: 'rows' }, offers.map(([n, t]) => h('li', {}, h('strong', {}, n), h('span', {}, t))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Visit at four', 'Register', 'We collect from school'].map((x) => h('li', {}, x)))),
      h('section', { id: 'join', class: 'card' }, h('h2', {}, 'Register interest'), form([field('Child’s name', input('child', { required: true })), field('Date of birth', input('born', { type: 'date', required: true })), field('School', input('school', { required: true })), days.node, field('Your name', input('parent', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Send', async (v) => { const r = await api('/public/interest', 'POST', { ...v, days: days.value() }); swap(out, h('p', {}, 'Thank you. ', h('a', { href: `/?family=${r.token}` }, 'Your family page'))) }), out),
      h('footer', {}, `${s.registration} · ${s.phone} · `, h('a', { href: '/?admin' }, 'Staff sign-in')))))
}

async function familyPage(token, given) {
  const f = given ?? await api('/public/family/' + token)
  const post = async (body) => familyPage(token, await api('/public/family/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, f.club), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, f.child), badge({ interest: 'interest registered', place: 'has a place', left: 'left' }[f.state], f.state === 'left' ? 'bad' : 'good')), h('p', {}, `${f.school} · ${f.days.join(', ')}`), f.visit && h('p', {}, `Visit ${day(f.visit)} at four`)),
    f.state !== 'left' && h('div', { class: 'card' }, h('h2', {}, 'Family form'), h('p', { class: 'muted' }, 'Only club staff see this.'), form([field('Medical and dietary needs, or write none', h('textarea', { name: 'medical', rows: 3, required: true }, f.medical)), field('Who may collect, one name a line', h('textarea', { name: 'collectors', rows: 3, required: true }, f.collectors.join('\n'))), field('Collection password for anyone else', input('password', { required: true, value: f.password }))], 'Save form', (v) => post({ what: 'form', ...v }))),
    f.state === 'place' && h('div', { class: 'card' }, h('h2', {}, 'Not coming?'), form([field('Date', input('date', { type: 'date', min: f.today, required: true }))], 'Tell the club', (v) => post({ what: 'away', ...v }))),
    f.bill && h('div', { class: 'card' }, h('h2', {}, 'This month'), h('p', {}, `${f.bill.sessions} sessions${f.bill.discount ? `, sibling discount ${money(f.bill.discount, f.currency)}` : ''}${f.bill.late ? `, late ${money(f.bill.late, f.currency)}` : ''}`), h('p', { class: 'figure' }, money(f.bill.total, f.currency)), f.bill.paid ? badge('paid', 'good') : null),
    f.record.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Register'), f.record.map((r) => h('p', {}, `${day(r.date)} · ${r.away ? 'away' : `in ${r.arrived}${r.left_ ? `, out ${r.left_} with ${r.collector}` : ''}`}`))), h('p', { class: 'muted' }, `Ring ${f.phone}`)))
}

const admin = () => shell({ root, appName: 'Peartree After School', screens: {
  today: { label: 'Register', async render(state) {
    const d = await api('/club')
    const post = async (id, body) => { await api(`/children/${id}`, 'POST', body); await state.show() }
    return [head(`Register ${day(d.today)}`), d.register.map((c) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${c.child} · ${c.school}`), badge(c.away ? 'away' : c.left_ ? `went ${c.left_}` : c.arrived ? `in ${c.arrived}` : 'not in yet', c.away || c.left_ ? '' : c.arrived ? 'good' : 'warn')), c.medical.toLowerCase() !== 'none' && h('p', { class: 'medical' }, c.medical),
      !c.arrived && !c.away && h('button', { class: 'primary', onclick: guard(() => post(c.id, { what: 'in' })) }, `Sign in ${c.child}`),
      c.arrived && !c.left_ && form([h('p', { class: 'muted' }, `May collect: ${c.collectors.join(', ')}`), h('div', { class: 'row' }, field(`Who is collecting ${c.child}?`, input('collector', { required: true })), field('Password, if not on the list', input('password')))], 'Sign out', (v) => post(c.id, { what: 'out', ...v })))), !d.register.length && h('p', { class: 'muted' }, 'No children due today.')]
  } },
  families: { label: 'Children', async render(state) {
    const d = await api('/club')
    const post = async (id, body) => { await api(`/children/${id}`, 'POST', body); await state.show() }
    return [head('Children'), h('p', {}, d.days.map((x) => `${x} ${d.spaces[x]} free`).join(' · ')), d.children.map((c) => h('details', { class: 'card', open: state.open === c.id, ontoggle: (e) => { if (e.target.open) state.open = c.id } }, h('summary', {}, `${c.child} · ${c.days.join(' ')} `, badge(c.state === 'place' ? 'place' : 'waiting', c.state === 'place' ? 'good' : 'warn'), c.password_ ? null : badge('form missing', 'bad')), h('p', { class: 'muted' }, `Born ${c.born} · ${c.parent} · ${c.phone} · ${c.email}`), c.medical && h('p', {}, `Medical: ${c.medical}`),
      c.state === 'interest' && [form([field('Visit date', input('date', { type: 'date', min: d.today, value: c.visit ?? d.today }))], 'Book visit', (v) => post(c.id, { what: 'visit', ...v })), h('button', { class: 'primary', onclick: guard(() => post(c.id, { what: 'place' })) }, `Give ${c.child} a place`)],
      c.bill && h('p', {}, `${d.month}: ${c.bill.sessions} sessions, ${money(c.bill.total, d.currency)} ${c.bill.paid ? 'paid' : ''}`), c.bill && c.bill.total && !c.bill.paid ? h('button', { onclick: guard(() => post(c.id, { what: 'paid' })) }, `Paid: ${c.child}`) : null,
      h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`${c.child} is leaving? Their medical and collection details are cleared.`)) await post(c.id, { what: 'leave' }) }) }, 'Left the club'))), !d.children.length && h('p', { class: 'muted' }, 'No families yet.')]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('family')) guard(() => familyPage(q.get('family')))()
else guard(site)()
