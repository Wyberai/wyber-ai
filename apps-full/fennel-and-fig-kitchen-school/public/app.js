import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long' })

async function site() {
  const s = await api('/public/school')
  const out = h('div', { 'aria-live': 'polite' })
  const open = (c) => { swap(out, h('div', { class: 'card stack' }, h('h3', {}, `${c.lesson}, ${day(c.date)} at ${c.time}`), h('p', {}, `${c.benches} bench${c.benches === 1 ? '' : 'es'} free`), form([field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('How many cooks', input('cooks', { type: 'number', min: 1, value: 1, required: true })), field('Allergies, and whose', input('allergies')), field('Gift voucher code, if you have one', input('voucher'))], 'Take the bench', async (v) => { const r = await api('/public/seats', 'POST', { ...v, session: c.id }); location.href = `/?bench=${r.token}` }))); out.scrollIntoView({ block: 'nearest' }) }
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'side', 'aria-label': 'Sections' }, h('strong', {}, s.school), h('a', { href: '#classes' }, 'Classes'), h('a', { href: '#dates' }, 'Dates'), h('a', { href: '#how' }, 'How')),
    h('main', {},
      h('section', { class: 'hero' }, h('div', {}, h('h1', {}, 'Cook it once, keep it for life'), h('p', {}, 'A ten bench kitchen where nobody demonstrates for longer than five minutes.'), h('a', { class: 'cta', href: '#dates' }, 'Book a class')), h('div', { class: 'pile', 'aria-hidden': 'true' }, ['Knife skills', 'Fresh pasta', 'Bread Saturday'].map((t, i) => h('div', { class: 'leaf', style: `--i:${i}` }, t)))),
      h('section', { id: 'classes' }, h('h2', {}, 'Classes'), h('ul', { class: 'rows' }, s.lessons.map((l) => h('li', {}, h('strong', {}, l.name), h('b', {}, l.name === 'Family cooking' ? `${money(l.price, s.currency)} a cook, two to a bench` : l.name === 'Private dinner lesson' ? `${money(l.price, s.currency)}, the whole kitchen` : money(l.price, s.currency)))))),
      h('section', { id: 'dates' }, h('h2', {}, 'Dates'), s.sessions.length ? h('ul', { class: 'rows' }, s.sessions.map((c) => h('li', {}, h('strong', {}, `${day(c.date)} ${c.time} · ${c.lesson}`), c.benches ? h('button', { onclick: () => open(c) }, `Book (${c.benches} free)`) : badge('full', 'warn')))) : h('p', {}, 'New dates soon.'), out),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Choose a class', 'Cook at your own bench', 'Sit down and eat'].map((x) => h('li', {}, x)))),
      h('footer', {}, `Ring ${s.phone} · `, h('a', { href: '/?admin' }, 'Kitchen sign-in')))))
}

async function benchPage(token, given) {
  const b = given ?? await api('/public/bench/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, b.school), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, b.lesson), badge(b.state === 'booked' ? `${b.benches} bench${b.benches > 1 ? 'es' : ''}` : 'cancelled', b.state === 'booked' ? 'good' : 'bad')), h('p', {}, `${day(b.date)} at ${b.time} · ${b.cooks} cook${b.cooks > 1 ? 's' : ''}`), b.allergies && h('p', {}, `Noted: ${b.allergies}`), h('p', { class: 'figure' }, money(b.total, b.currency)), b.voucher ? h('p', {}, `Voucher ${money(b.voucher, b.currency)}`) : null, h('p', { class: 'muted' }, b.state !== 'booked' ? '' : b.due ? `${money(b.due, b.currency)} to pay` : 'Paid'), b.canCancel && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel your booking?')) await benchPage(token, await api(`/public/bench/${token}/cancel`, 'POST', {})) }) }, 'Cancel booking')),
    b.recipe && h('div', { class: 'card' }, h('h2', {}, 'Keep it for life'), h('p', {}, b.recipe), h('button', { onclick: () => print() }, 'Print the recipe')), h('p', { class: 'muted' }, `Ring ${b.phone}`)))
}

const admin = () => shell({ root, appName: 'Fennel and Fig Kitchen School', screens: {
  classes: { label: 'Classes', async render(state) {
    const d = await api('/kitchen')
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    return [head('Classes'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Class', select('lesson', d.lessons.map((l) => [l, l]))), field('Date', input('date', { type: 'date', required: true })), field('Time', select('time', d.times.map((t) => [t, t]))))], 'Add class', (v) => post('/sessions', v))),
      d.sessions.map((s) => h('details', { class: 'card', open: state.open === s.id, ontoggle: (e) => { if (e.target.open) state.open = s.id } }, h('summary', {}, `${day(s.date)} ${s.time} · ${s.lesson} `, badge(`${s.benches} of 10 benches`, 'good'), s.seats.some((x) => x.allergies) ? badge('allergies', 'bad') : null),
        s.seats.map((x) => h('div', { class: 'row between' }, h('span', {}, `${x.name} · ${x.cooks} cooks${x.allergies ? ` · ${x.allergies}` : ''}`), x.paid ? badge('paid', 'good') : h('button', { onclick: guard(() => post(`/seats/${x.id}/paid`, {})) }, `Paid ${money(x.total - x.voucher, d.currency)}: ${x.name}`))),
        h('div', { class: 'row' }, s.date <= d.today && h('button', { class: 'primary', onclick: guard(() => post(`/sessions/${s.id}`, { what: 'cooked' })) }, 'Cooked: send recipes'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this class and tell everyone?')) await post(`/sessions/${s.id}`, { what: 'cancel' }) }) }, 'Cancel class')))), !d.sessions.length && h('p', { class: 'muted' }, 'No classes planned.')]
  } },
  shopping: { label: 'Shopping', async render() { const d = await api('/kitchen'); const list = d.sessions.filter((s) => s.benches); return [head('Shopping list'), list.map((s) => h('div', { class: 'card' }, h('h2', {}, `${day(s.date)} · ${s.lesson}`), s.shopping.map((i) => h('p', {}, `${i.quantity} ${i.unit} ${i.name}`)))), !list.length && h('p', { class: 'muted' }, 'Nothing to buy.')] } },
  vouchers: { label: 'Vouchers', async render(state) { const d = await api('/kitchen'); return [head('Gift vouchers'), h('div', { class: 'card' }, form([field('Value', input('amount', { type: 'number', step: '0.01', min: 5, required: true }))], 'Issue voucher', async (v) => { await api('/vouchers', 'POST', { amount: toCents(v.amount) }); await state.show() })), d.vouchers.map((v) => h('div', { class: 'card row between' }, `${v.code} · expires ${day(v.expires)}`, badge(money(v.left_, d.currency), 'good'))), !d.vouchers.length && h('p', { class: 'muted' }, 'No vouchers out.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('bench')) guard(() => benchPage(q.get('bench')))()
else guard(site)()
