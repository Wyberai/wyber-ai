import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', from = ''
const cash = (c) => money(c, currency)
const tone = { requested: 'warn', approved: 'warn', confirmed: 'good', held: 'good', declined: 'bad', cancelled: 'bad' }
const plus = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
const nice = (d) => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const when_ = (rooms, date) => [field('Room', select('roomId', rooms.map((r) => [r.id, `${r.name} (${r.seats}) · ${cash(r.rate)}/h`]), rooms[0]?.id)), h('div', { class: 'row' }, field('Date', input('date', { type: 'date', value: date, min: date, required: true })), field('From', input('start', { type: 'time', step: 900, value: '18:00' })), field('To', input('end', { type: 'time', step: 900, value: '20:00' })))]
const who = () => [field('What is it for?', input('title', { required: true })), field('Name', input('contact', { required: true })), field('Email', input('email', { type: 'email', required: true }))]

const screens = {
  week: { label: 'Week', async render(state) {
    const w = await api('/week' + (from ? '?from=' + from : ''))
    const move = (n) => () => { from = plus(w.from, n); state.show() }
    const addService = () => { const d = dialog('Add a service', form([field('Service', input('title', { required: true })), when_(w.rooms, w.today), h('div', { class: 'row' }, field('Led by', input('leader')), field('Repeat for weeks', input('weeks', { type: 'number', value: 1, min: 1, max: 26 })))], 'Add', async (v) => { await api('/services', 'POST', { ...v, weeks: Number(v.weeks) }); d.close(); await state.show() })) }
    return [head('Week', h('button', { onclick: move(-7), 'aria-label': 'Previous week' }, '‹'), h('button', { onclick: move(7), 'aria-label': 'Next week' }, '›'), h('a', { href: '/?whatson', target: '_blank' }, 'Public page'), h('button', { class: 'primary', onclick: addService }, 'Add service')),
      h('div', { class: 'psalter' }, Array.from({ length: 7 }, (_, i) => plus(w.from, i)).map((d) => h('section', { class: new Date(d + 'T12:00').getDay() === 0 ? 'sunday' : '' }, h('h3', {}, nice(d)), w.bookings.filter((b) => b.date === d).map((b) => h('div', { class: 'entry ' + b.kind + ' ' + b.stage }, h('b', {}, `${b.start} ${b.title}`), h('small', {}, `${b.room}${b.leader ? ' · ' + b.leader : ''}${b.kind === 'hire' ? ' · ' + b.stage : ''}`))))))]
  } },
  hires: { label: 'Hires', async render(state) {
    const [rows, w] = await Promise.all([api('/hires'), api('/week')])
    const boss = state.me.role === 'owner'
    const open = (b) => () => {
      const due = b.fee + b.deposit - b.paid
      const d = dialog(b.title, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(b.stage, tone[b.stage]), h('span', {}, `${b.room} · ${nice(b.date)} ${b.start}–${b.end}`)), h('p', {}, `${b.contact} · ${b.email}`), h('p', {}, `Fee ${cash(b.fee)} · deposit ${cash(b.deposit)} · paid ${cash(b.paid)}`), h('a', { href: '/?booking=' + b.token, target: '_blank' }, 'Hirer’s page'),
        b.stage === 'requested' && form([field('Fee to charge', input('fee', { type: 'number', step: '0.01', value: b.fee / 100 }))], 'Approve', (v) => done('', { action: 'approve', fee: toCents(v.fee || 0) })),
        ['requested', 'approved'].includes(b.stage) && form([field('Reason', input('reason', { required: true }))], 'Decline', (v) => done('', { action: 'decline', reason: v.reason })),
        boss && ['approved', 'confirmed'].includes(b.stage) && due > 0 && form([field('Payment received', input('amount', { type: 'number', step: '0.01', value: due / 100 }))], 'Record', (v) => done('/pay', { amount: toCents(v.amount) })),
        h('div', { class: 'row' }, ['approved', 'confirmed'].includes(b.stage) && h('button', { onclick: guard(() => done('', { action: 'cancel' })) }, 'Cancel booking'), boss && b.deposit > 0 && !b.deposit_back && (b.date < w.today || b.stage === 'cancelled') && h('button', { onclick: guard(() => done('/refund', {})) }, 'Deposit returned'))))
      async function done(path, body) { await api(`/hires/${b.id}${path}`, 'POST', body); d.close(); await state.show() }
    }
    const add = () => { const d = dialog('Enter a hire request', form([who(), when_(w.rooms, w.today)], 'Add', async (v) => { await api('/hires', 'POST', v); d.close(); await state.show() })) }
    return [head('Hires', h('button', { class: 'primary', onclick: add }, 'Enter request')), table(['Date', 'Time', 'Room', 'For', 'Contact', 'Stage', 'Owing'], rows.map((b) => tr([b.date, `${b.start}–${b.end}`, b.room, b.title, b.contact, badge(b.stage, tone[b.stage]), ['approved', 'confirmed'].includes(b.stage) ? cash(b.fee + b.deposit - b.paid) : '—'], open(b))), 'No hire requests.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Parish'), form([field('Name', input('parish', { value: state.data.parish, required: true })), field('Minutes to set up and clear between bookings', input('buffer', { type: 'number', value: state.data.buffer })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }), h('h3', {}, 'Add a room'), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Seats', input('seats', { type: 'number', value: 30 })), field('Rate an hour', input('rate', { type: 'number', value: 20 })), field('Deposit', input('deposit', { type: 'number', value: 0 })))], 'Add', async (v) => { await api('/rooms', 'POST', { name: v.name, seats: Number(v.seats), rate: toCents(v.rate || 0), deposit: toCents(v.deposit || 0) }); toast('Room added'); await state.show() })), await adminCards(state.show))]
  } },
}

async function whatsOn() {
  const w = await api('/public/whats-on')
  currency = w.currency
  const days = [...new Set(w.days.map((d) => d.date))]
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, w.parish), h('h2', {}, 'The next four weeks'), days.map((d) => h('section', { class: 'card' }, h('h3', {}, nice(d)), w.days.filter((x) => x.date === d).map((x) => h('p', { class: x.service ? '' : 'muted' }, `${x.start}–${x.end} · ${x.title} · ${x.room}`)))), !days.length && h('p', {}, 'Nothing listed yet.'), h('details', { class: 'card' }, h('summary', {}, 'Ask to hire a room'), form([who(), when_(w.rooms, w.today)], 'Send request', async (v) => { await api('/public/request', 'POST', v); toast('Thank you. Check your email.') }))))
}
async function hirer(token) {
  const b = await api('/public/booking/' + token)
  currency = b.currency
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, b.parish), h('h1', {}, b.title), h('p', {}, `${b.room} · ${nice(b.date)} · ${b.start}–${b.end}`), badge(b.stage, tone[b.stage]), h('p', {}, `Fee ${cash(b.fee)} · deposit ${cash(b.deposit)} · paid ${cash(b.paid)}`), ['approved', 'confirmed'].includes(b.stage) && b.fee + b.deposit > b.paid && h('p', {}, h('b', {}, `Still to pay: ${cash(b.fee + b.deposit - b.paid)}`)), b.depositBack && h('p', {}, 'Your deposit has been returned.')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Parishbook', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.parish, ...s } } })
guard(() => (q.has('booking') ? hirer(q.get('booking')) : q.has('whatson') ? whatsOn() : app.show()))()
