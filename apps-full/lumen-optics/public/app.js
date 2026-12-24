import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const specs = () => h('div', { class: 'specs', 'aria-hidden': 'true' }, h('i'), h('u'), h('i'))
const sign = (n) => (n > 0 ? '+' : '') + Number(n).toFixed(2)

async function site() {
  const s = await api('/public/practice')
  const date = input('date', { type: 'date', min: s.from, max: s.to, value: s.from }), time = h('select', { name: 'time', 'aria-label': 'Time', required: true })
  const load = guard(async () => { const r = await api('/public/times?date=' + date.value); time.replaceChildren(...r.times.map((t) => h('option', { value: t }, t))); if (!r.times.length) time.replaceChildren(h('option', { value: '' }, 'Nothing free that day')) })
  date.addEventListener('change', load); load()
  const said = h('p', { role: 'status' })
  const names = ['Full eye test', "Children's test", 'Contact lens fit', 'Varifocal fitting', 'Sunglasses', 'Repairs', 'Screen lenses', 'Home visit']
  swap(root, h('div', { class: 'site' },
    h('aside', {}, h('strong', {}, s.practice), h('a', { href: '#care' }, 'What we do'), h('a', { href: '#how' }, 'Your test'), h('a', { href: '#book' }, 'Book'), h('span', {}, s.phone)),
    h('main', {},
      h('section', { class: 'centre' }, specs(), h('h1', {}, 'Frames you forget you are wearing'), h('p', {}, 'An independent optician who gives the test forty minutes and never pushes the dearer lens.'), h('a', { class: 'cta', href: '#book' }, 'Book an eye test')),
      h('section', { id: 'care' }, h('h2', {}, 'What we do'), h('div', { class: 'marquee' }, h('div', {}, names.concat(names).map((n, i) => h('span', { 'aria-hidden': String(i >= names.length) }, n))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Eye test', 'Try frames at leisure', 'Adjusted until right'].map((x) => h('li', {}, x)))),
      h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Book a visit'), form([field('Visit', select('kind', s.kinds.map((k) => [k, k]))), field('Date', date), field('Time', time), field('Name', input('name', { required: true })), field('Date of birth', input('born', { type: 'date', required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Book', async (v) => { if (!v.time) throw new Error('Pick a day with a free time'); const r = await api('/public/visits', 'POST', v); if (r.token) location.href = `/?me=${r.token}`; else { said.textContent = 'Booked. You already have a page with us, and we have emailed the link.'; load() } }), said),
      h('footer', {}, h('a', { href: '/?admin' }, 'Practice sign-in')))))
}

async function mePage(token, given) {
  const p = given ?? await api('/public/patient/' + token)
  const x = p.prescription
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, p.practice), h('h2', {}, p.name), p.recall && h('p', {}, badge(`next test due ${day(p.recall)}`, p.recall <= p.today ? 'warn' : 'good')),
    p.visits.map((v) => h('div', { class: 'card row between' }, h('span', {}, `${v.kind} · ${day(v.date)} ${v.time}`), v.state === 'booked' && v.date > p.today ? h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this visit?')) await mePage(token, await api('/public/patient/' + token, 'POST', { visit: v.id })) }) }, 'Cancel') : badge(v.state, 'good'))),
    x && h('div', { class: 'card stack' }, h('h2', {}, `Prescription, ${day(x.date)}`), h('table', {}, h('tr', {}, ['Eye', 'Sphere', 'Cylinder', 'Axis'].map((t) => h('th', {}, t))), [['Right', x.rsph, x.rcyl, x.raxis], ['Left', x.lsph, x.lcyl, x.laxis]].map(([e, s, c, a]) => h('tr', {}, h('th', {}, e), h('td', {}, sign(s)), h('td', {}, sign(c)), h('td', {}, String(a))))), h('p', {}, `Pupil distance ${x.pd} mm`), x.advice && h('p', {}, x.advice)),
    p.orders.map((o) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${o.frame} · ${o.lens}`), badge(o.state, o.state === 'ready to fit' || o.state === 'collected' ? 'good' : 'warn')), h('p', {}, money(o.price, p.currency)))), h('p', { class: 'muted' }, `Questions: ${p.phone}. Keep this address to yourself.`)))
}

const admin = () => shell({ root, appName: 'Lumen Optics', screens: {
  diary: { label: 'Diary', async render() { const d = await api('/practice'); return [head('Diary'), d.visits.map((v) => h('div', { class: 'card row between' }, `${day(v.date)} ${v.time} · ${v.name} · ${v.kind}`, h('span', { class: 'muted' }, v.phone))), !d.visits.length && h('p', { class: 'muted' }, 'No visits booked.')] } },
  patients: { label: 'Patients', async render(state) {
    const d = await api('/practice')
    const eye = (k, label) => field(label, input(k, { type: 'number', step: k.endsWith('axis') ? '1' : '0.25', value: 0 }))
    return [head('Patients'), d.patients.map((p) => h('details', { class: 'card', open: state.open === p.id, ontoggle: (e) => { if (e.target.open) state.open = p.id } }, h('summary', {}, `${p.name} · born ${p.born}${p.recall ? ` · due ${p.recall}` : ''}`), h('p', { class: 'muted' }, `${p.email} · ${p.phone}`), h('h3', {}, 'New prescription'), form([h('div', { class: 'row' }, eye('rsph', 'Right sphere'), eye('rcyl', 'Right cylinder'), eye('raxis', 'Right axis')), h('div', { class: 'row' }, eye('lsph', 'Left sphere'), eye('lcyl', 'Left cylinder'), eye('laxis', 'Left axis')), field('Pupil distance', input('pd', { type: 'number', value: 62 })), field('Advice', input('advice'))], 'Save prescription', async (v) => { await api(`/patients/${p.id}/prescription`, 'POST', v); await state.show() }), h('h3', {}, 'Order glasses'), form([h('div', { class: 'row' }, field('Frame', input('frame', { required: true })), field('Lens', input('lens', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })))], 'Order', async (v) => { await api(`/patients/${p.id}/order`, 'POST', { ...v, price: toCents(v.price) }); await state.show() }))), !d.patients.length && h('p', { class: 'muted' }, 'No patients yet.')]
  } },
  lab: { label: 'Lab', async render(state) {
    const d = await api('/practice')
    return [head('Glasses in progress'), d.orders.map((o) => h('div', { class: 'card row between' }, `${o.name} · ${o.frame} · ${o.lens} · ${money(o.price, d.currency)}`, h('span', { class: 'row' }, badge(o.state), h('button', { onclick: guard(async () => { await api(`/orders/${o.id}`, 'POST', {}); await state.show() }) }, 'Next step')))), !d.orders.length && h('p', { class: 'muted' }, 'Nothing on order.'), h('div', { class: 'card stack' }, h('h2', {}, `Recalls due: ${d.due.length}`), d.due.map((p) => h('p', {}, `${p.name} · ${p.recall}`)), d.due.length > 0 && h('button', { class: 'primary', onclick: guard(async () => { if (confirm(`Email ${d.due.length} recall(s)?`)) { await api('/recalls', 'POST', {}); await state.show() } }) }, 'Send recalls'))]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('me')) guard(() => mePage(q.get('me')))()
else guard(site)()
