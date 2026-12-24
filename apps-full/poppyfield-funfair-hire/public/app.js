import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })

async function site() {
  const s = await api('/public/company')
  const found = h('div', { 'aria-live': 'polite' })
  const show = async ({ date }) => {
    const c = await api('/public/check?' + new URLSearchParams({ date }))
    const counts = c.items.map((a) => [a, h('input', { type: 'number', min: 0, max: a.left, value: 0, disabled: !a.left, 'aria-label': a.name })])
    const sum = h('p', { class: 'figure' }, money(0, s.currency))
    for (const [, box] of counts) box.addEventListener('input', () => { sum.textContent = money(counts.reduce((n, [a, b]) => n + a.price * Number(b.value || 0), 0), s.currency) })
    swap(found, h('div', { class: 'card stack' }, h('h3', {}, `Free on ${day(c.date)}`), counts.map(([a, box]) => h('div', { class: 'row between pick' }, `${a.name} · ${money(a.price, s.currency)} · ${a.left} left`, box)), sum, form([h('div', { class: 'row' }, field('Hours on site', input('hours', { type: 'number', min: 2, max: 10, value: 4 })), field('Ground', select('ground', s.grounds.map((g) => [g, g])))), field('School or group', input('group', { required: true })), field('Postcode', input('postcode', { required: true })), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Hold the date', async (v) => { const r = await api('/public/bookings', 'POST', { ...v, date: c.date, items: Object.fromEntries(counts.map(([a, b]) => [a.name, b.value || 0])) }); location.href = `/?fete=${r.token}` })))
  }
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, s.company), h('nav', {}, h('a', { href: '#rides' }, 'Rides and stalls'), h('a', { href: '#how' }, 'How'), h('a', { href: '#check' }, 'Check a date'))),
    h('main', {},
      h('section', { class: 'centre' }, h('button', { class: 'wheelcard', 'aria-label': 'Turn over', onclick: (e) => e.currentTarget.classList.toggle('turned') }, h('span', { class: 'face', 'aria-hidden': 'true' }, h('i', { class: 'wheel' })), h('span', { class: 'face back' }, 'Roll up!')), h('h1', {}, 'The fete sorted in one call'), h('p', {}, 'Insured stalls and vintage rides for schools and villages, with staff who stay until the field is clear.'), h('a', { class: 'cta', href: '#check' }, 'Check your date')),
      h('section', { id: 'rides' }, h('h2', {}, 'Rides and stalls'), h('ul', { class: 'rows' }, s.items.map((a) => h('li', {}, h('strong', {}, a.name), h('span', {}, `${a.kind} · ${a.width} × ${a.depth} m${a.power ? ' · needs power' : ''}`), h('b', {}, money(a.price, s.currency)))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Tell us the date', 'We plan the pitch', 'Set up and staffed'].map((x) => h('li', {}, x)))),
      h('section', { id: 'check', class: 'card' }, h('h2', {}, 'Check your date'), form([field('Date of the fete', input('date', { type: 'date', min: s.today, required: true }))], 'See what is free', show), found),
      h('footer', {}, h('a', { href: '/?admin' }, 'Yard sign-in')))))
}

async function fetePage(token) {
  const b = await api('/public/fete/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, b.company), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, `${b.ref} · ${b.group}`), badge({ held: 'date held', confirmed: 'confirmed', run: 'done', cancelled: 'released' }[b.state], b.state === 'cancelled' ? 'bad' : 'good')), h('p', {}, `${day(b.date)} · ${b.hours} hours · ${b.ground}`), b.items.map((i) => h('p', {}, `${i.qty} × ${i.name} (${i.size})`)), h('p', { class: 'figure' }, money(b.total, b.currency)), h('p', {}, b.state === 'held' ? `Deposit ${money(b.deposit, b.currency)} confirms it` : `Paid ${money(b.paid, b.currency)}`), b.note && h('p', { class: 'warn' }, b.note)),
    h('div', { class: 'card' }, h('h2', {}, 'What we need from you'), h('p', {}, `At least ${b.pitch.square} m² of clear, level ground`), h('p', {}, b.pitch.sockets ? `${b.pitch.sockets} power socket${b.pitch.sockets > 1 ? 's' : ''} within 25 m` : 'No power needed'), h('p', {}, `${b.pitch.staff} of our crew on site`), b.pitch.inflatable && h('p', {}, 'Inflatables come down in strong wind.')),
    h('div', { class: 'card' }, h('h2', {}, 'Insurance'), h('p', {}, b.cover), h('p', {}, b.insurer), h('button', { onclick: () => print() }, 'Print for your committee')), h('p', { class: 'muted' }, `Ring ${b.phone}`)))
}

function card(b, state, d) {
  const post = async (body) => { await api(`/bookings/${b.id}`, 'POST', body); await state.show() }
  return h('details', { class: 'card', open: state.open === b.id, ontoggle: (e) => { if (e.target.open) state.open = b.id } }, h('summary', {}, `${day(b.date)} · ${b.group_} `, badge(b.state, b.state === 'held' ? 'warn' : 'good'), b.stale ? badge('deposit overdue', 'bad') : null), h('p', { class: 'muted' }, `${b.ref} · ${b.name} · ${b.phone} · ${b.postcode} · ${b.ground} · ${b.hours} h`), h('p', {}, b.items.join(', ')), h('p', {}, `${b.pitch.staff} crew · ${b.pitch.square} m² · ${b.pitch.sockets} sockets · ${money(b.total, d.currency)}, paid ${money(b.paid, d.currency)}`),
    !['run', 'cancelled'].includes(b.state) && [b.paid < b.total && form([field('Payment received', input('amount', { type: 'number', step: '0.01', required: true }))], 'Record payment', (v) => post({ what: 'payment', amount: toCents(v.amount) })), b.state === 'confirmed' && form([field('Weather message', input('note', { required: true, value: b.note }))], 'Send weather call', (v) => post({ what: 'weather', ...v })), h('div', { class: 'row' }, b.state === 'confirmed' && b.date <= d.today && h('button', { class: 'primary', onclick: guard(() => post({ what: 'run' })) }, 'Done'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Release this date?')) await post({ what: 'release' }) }) }, 'Release'))])
}

const admin = () => shell({ root, appName: 'Poppyfield Funfair Hire', screens: {
  fetes: { label: 'Fetes', async render(state) { const d = await api('/yard'); return [head('Fetes'), d.bookings.map((b) => card(b, state, d)), !d.bookings.length && h('p', { class: 'muted' }, 'No dates held.')] } },
  stock: { label: 'Stock', async render(state) { const d = await api('/yard'); return [head('Stock'), d.attractions.map((a) => { const box = input('stock', { type: 'number', min: 0, value: a.stock, 'aria-label': `${a.name} stock` }); box.addEventListener('change', guard(async () => { await api('/stock', 'POST', { name: a.name, stock: box.value }); await state.show() })); return h('div', { class: 'card row between' }, `${a.name} · ${a.kind} · ${a.staff} crew`, box) })] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('fete')) guard(() => fetePage(q.get('fete')))()
else guard(site)()
