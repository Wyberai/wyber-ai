import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const kettle = () => { const d = h('div', { class: 'kettle', 'aria-hidden': 'true' }); d.innerHTML = '<i></i><i></i><i></i><svg viewBox="0 0 160 120"><path d="M38 48h72l8 62H30zM110 62l34-22 6 9-30 34M50 48c0-30 48-30 48 0M66 26h16v-10H66z"/></svg>'; return d }

async function site() {
  const c = await api('/public/cafe')
  const times = h('div', { class: 'times', role: 'radiogroup', 'aria-label': 'Times' })
  const date = input('date', { type: 'date', min: c.today, value: c.today }), party = input('party', { type: 'number', min: 1, max: 8, value: 2 }), window_ = input('window', { type: 'checkbox' })
  let time = ''
  const load = guard(async () => { time = ''; const r = await api(`/public/times?date=${date.value}&party=${party.value}&window=${window_.checked ? 1 : 0}`); times.replaceChildren(...(r.times.length ? r.times.map((t) => h('button', { type: 'button', role: 'radio', 'aria-checked': 'false', onclick: (e) => { time = t; times.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b === e.target))) } }, t)) : [h('p', { class: 'muted' }, 'No table then. We close on Mondays.')])) })
  for (const x of [date, party, window_]) x.addEventListener('change', load)
  load()
  swap(root, h('div', { class: 'site' },
    h('aside', {}, h('strong', {}, c.cafe), h('a', { href: '#menu' }, 'Menu'), h('a', { href: '#how' }, 'Visiting'), h('a', { href: '#book' }, 'Reserve'), h('p', { class: 'loaf' }, c.bread > 0 ? `${c.bread} loaves left today` : 'Today’s bread has gone')),
    h('main', {},
      h('section', { class: 'hero' }, kettle(), h('h1', {}, 'Breakfast until the bread runs out'), h('p', {}, 'A corner cafe with nine tables, its own bakery downstairs and a window seat people argue over.'), h('a', { class: 'cta', href: '#book' }, 'Reserve a table')),
      h('section', { id: 'menu' }, h('h2', {}, 'On today'), ['Morning', 'Lunch', 'All day'].map((s) => h('div', {}, h('h3', {}, s), c.menu.filter((d) => d.served === s).map((d) => h('div', { class: d.available ? 'dish' : 'dish out' }, h('span', {}, d.name), h('i'), h('b', {}, d.available ? money(d.price, c.currency) : 'sold out')))))),
      h('section', { id: 'how' }, h('h2', {}, 'Visiting'), h('ol', { class: 'steps' }, ['Choose a time', 'We hold the table', 'Come hungry'].map((s) => h('li', {}, s)))),
      h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Reserve a table'), form([h('div', { class: 'row two' }, field('Day', date), field('People', party)), h('label', { class: 'row' }, window_, 'The window seat, please'), times, field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Anything we should know', input('note'))], 'Reserve', async (v) => { if (!time) throw new Error('Choose a time first'); const r = await api('/public/bookings', 'POST', { ...v, time, window: !!v.window }); location.href = `/?table=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Staff sign-in')))))
}

async function bookingPage(token, given) {
  const b = given ?? await api('/public/booking/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, b.cafe), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, `${b.date} at ${b.time}`), badge(b.state, b.state === 'cancelled' ? 'bad' : 'good')), h('p', {}, `${b.party} people · table ${b.table}`), b.state === 'booked' && h('button', { onclick: guard(async () => { if (confirm('Cancel this table?')) await bookingPage(token, await api(`/public/booking/${token}/cancel`, 'POST', {})) }) }, 'Cancel booking')), h('a', { href: '/' }, 'Back to the cafe')))
}

const admin = () => shell({ root, appName: 'Copperkettle Cafe', screens: {
  floor: { label: 'Floor', async render(state) {
    const d = await api('/floor')
    const act = (x, what) => guard(async () => { await api(`/bookings/${x.id}`, 'POST', { what }); await state.show() })
    return [head('Floor'), h('div', { class: 'floor' }, d.tables.map((t) => h('div', { class: t.here ? 'card busy' : 'card' }, h('strong', {}, `Table ${t.n}${t.window_ ? ' · window' : ''}`), h('small', {}, `seats ${t.seats}`), t.here ? [h('p', {}, `${t.here.name} · ${t.here.party}`), h('button', { onclick: act(t.here, 'leave') }, 'Cleared')] : [h('p', { class: 'muted' }, t.next ? `${t.next.time} ${t.next.name}` : 'Free'), h('button', { onclick: () => { const party = prompt('How many?', '2'); if (party) guard(async () => { await api('/walkins', 'POST', { table: t.n, party }); await state.show() })() } }, 'Seat walk-in')])))]
  } },
  book: { label: 'Bookings', async render(state) {
    const d = await api('/floor' + (state.date ? `?date=${state.date}` : ''))
    const date = input('date', { type: 'date', value: d.date, 'aria-label': 'Day' })
    date.addEventListener('change', () => { state.date = date.value; state.show() })
    const act = (x, what) => guard(async () => { await api(`/bookings/${x.id}`, 'POST', { what }); await state.show() })
    return [head('Bookings', date), d.bookings.map((x) => h('div', { class: 'card row between' }, h('span', {}, `${x.time} · table ${x.table_} · ${x.name} · ${x.party}${x.note ? ` · ${x.note}` : ''}`), h('span', { class: 'row' }, badge(x.state), x.state === 'booked' && [h('button', { class: 'primary', onclick: act(x, 'seat') }, 'Seat'), h('button', { onclick: act(x, 'noshow') }, 'No show'), h('button', { class: 'ghost', onclick: act(x, 'cancel') }, 'Cancel')]))), !d.bookings.length && h('p', { class: 'muted' }, 'No bookings that day.')]
  } },
  kitchen: { label: 'Kitchen', async render(state) {
    const d = await api('/floor')
    const post = (path, body) => guard(async () => { await api(path, 'POST', body); await state.show() })
    return [head('Kitchen'), h('div', { class: 'card' }, h('p', {}, `${d.slices} slices left from ${d.loaf.loaves} loaves`), form([field('Loaves baked today', input('loaves', { type: 'number', min: 0, value: d.loaf.loaves }))], 'Update bake', async (v) => { await api('/bread', 'POST', v); await state.show() })), h('div', { class: 'card stack' }, d.menu.map((x) => h('div', { class: 'row between' }, h('span', {}, `${x.name} · ${money(x.price, d.currency)}${x.slices ? ` · ${x.slices} slices` : ''}`), h('span', { class: 'row' }, h('button', { class: 'primary', disabled: !x.available, onclick: post('/orders', { dish: x.id }) }, 'Sold one'), h('button', { onclick: post(`/dishes/${x.id}`, {}) }, x.off === d.today ? 'Back on' : 'Off today'), h('button', { class: 'ghost', onclick: () => { const p = prompt(`New price for ${x.name}`, (x.price / 100).toFixed(2)); if (p) post(`/dishes/${x.id}`, { price: toCents(p) })() } }, 'Price')))))]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('table')) guard(() => bookingPage(q.get('table')))()
else guard(site)()
