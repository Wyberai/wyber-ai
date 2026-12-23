import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { 'free dates': 'good', few: 'warn', 'booked out': 'bad', enquiry: 'warn', booked: 'good', done: 'good', cancelled: 'bad', lapsed: 'bad' }
const strip = () => h('div', { class: 'strip' }, ['🥳', '😎', '🤩', '😜'].map((e, i) => h('span', { style: `--i:${i}` }, e)), h('i'))

async function boothsPage() {
  const d = await api('/public/booths')
  const which = select('booth', d.booths.map((b) => [b.id, `${b.name}, ${money(b.price, d.currency)}`]), d.booths[0]?.id)
  const extras = d.extras.map((e) => [e, h('input', { type: 'checkbox' })])
  const date = input('date', { type: 'date', required: true, min: d.today }), miles = input('miles', { type: 'number', value: 10, min: 0 })
  const out = h('p', { class: 'quote' }, 'Pick a date to see your price.')
  const body = () => ({ booth: which.value, date: date.value, miles: Number(miles.value), extras: extras.filter(([, b]) => b.checked).map(([e]) => e.id) })
  const price = async () => { if (!date.value) return; try { const q = await api('/public/quote', 'POST', body()); out.textContent = q.free ? `${money(q.total, d.currency)} (travel ${money(q.travel, d.currency)}), ${money(q.deposit, d.currency)} deposit holds it` : 'That booth is taken on that date' } catch (e) { out.textContent = e.message } }
  for (const el of [which, date, miles, ...extras.map(([, b]) => b)]) el.addEventListener('change', price)
  swap(root, h('div', { class: 'page stack' }, strip(), h('h1', {}, d.company), h('p', {}, 'Booths that make the party.'), h('div', { class: 'booths' }, d.booths.map((b) => h('article', { class: 'card stack' }, h('h2', {}, b.name), h('small', {}, b.about), h('b', {}, `from ${money(b.price, d.currency)}`), badge(b.stage, tone[b.stage])))), h('div', { class: 'card stack' }, form([h('div', { class: 'row' }, field('Booth', which), field('Date', date), field(`Miles from us (${d.freeMiles} free)`, miles)), h('div', { class: 'row' }, extras.map(([e, b]) => h('label', { class: 'row' }, b, `${e.name} ${money(e.price, d.currency)}`))), out, h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { required: true }))), field('Venue and address', input('venue', { required: true })), field('Stairs, parking, power: anything we should know', input('access'))], 'Hold my date', async (v) => { const r = await api('/public/enquire', 'POST', { ...body(), name: v.name, email: v.email, phone: v.phone, venue: v.venue, access: v.access }); location.search = '?booking=' + r.token }))))
}
async function bookingPage(token, given) {
  const b = given ?? await api('/public/booking/' + token)
  swap(root, h('div', { class: 'page stack' }, strip(), h('div', { class: 'card stack' }, h('p', {}, b.company), h('h1', {}, b.date), h('b', {}, `${b.booth} at ${b.venue}`), badge(b.state === 'enquiry' ? `held until ${b.expires}` : b.state, tone[b.state]), b.extras.length > 0 && h('p', {}, b.extras.join(', ')), h('p', {}, `${money(b.paid, b.currency)} of ${money(b.total, b.currency)} paid${b.state === 'enquiry' ? `. Deposit: ${money(b.deposit, b.currency)}` : ''}`), b.attendant && h('p', {}, `${b.attendant} will look after you.`), b.state === 'enquiry' && !b.paid && h('button', { onclick: guard(async () => { if (confirm('Release the date?')) await bookingPage(token, await api(`/public/booking/${token}/cancel`, 'POST', {})) }) }, 'Release the date'))))
}

const screens = {
  jobs: { label: 'Jobs', async render(state) {
    const d = await api('/office')
    const post = async (path, body = {}) => { const r = await api(path, 'POST', body); await state.show(); return r }
    const take = (b) => () => { const x = dialog(`Money for ${b.ref}`, form([field('Amount (minus for a refund)', input('amount', { type: 'number', step: '0.01', value: (((b.paid < b.deposit ? b.deposit : b.total) - b.paid) / 100).toFixed(2) }))], 'Record', async (v) => { await post(`/bookings/${b.id}/money`, { amount: toCents(v.amount) }); x.close() })) }
    const who = (b) => { const s = select('attendant', [['', 'Who is going?'], ...d.crew.map((c) => [c.id, c.name])], b.attendant ?? ''); s.addEventListener('change', guard(() => post(`/bookings/${b.id}/attendant`, { attendant: s.value }))); return s }
    const owed = d.bookings.filter((b) => b.state === 'booked').reduce((n, b) => n + b.total - b.paid, 0)
    return [head('Jobs', h('button', { onclick: guard(async () => { const r = await post('/chase'); toast(`${r.sent} reminder(s) queued`) }) }, 'Chase balances'), h('a', { href: '/?booths', target: '_blank' }, 'Public page')), h('div', { class: 'row' }, stat('Enquiries', d.bookings.filter((b) => b.state === 'enquiry').length), stat('Booked', d.bookings.filter((b) => b.state === 'booked').length), stat('Owed to you', money(owed, d.currency))), h('div', { class: 'jobs' }, d.bookings.map((b) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, b.date), badge(b.state, tone[b.state])), h('b', {}, `${b.ref} · ${b.booth_name}`), h('small', {}, `${b.name}, ${b.phone}`), h('small', {}, `${b.venue} (${b.miles} miles)${b.from_day !== b.date ? ', travel days blocked' : ''}`), b.access && h('small', {}, b.access), b.extras.length > 0 && h('small', {}, `Pack: ${b.extras.map((e) => e.name).join(', ')}`), h('b', {}, `${money(b.paid, d.currency)} / ${money(b.total, d.currency)}`), ['enquiry', 'booked'].includes(b.state) && who(b), h('div', { class: 'row' }, ['enquiry', 'booked', 'done'].includes(b.state) && h('button', { class: 'primary', onclick: take(b) }, 'Money'), b.state === 'booked' && b.date <= d.today && h('button', { onclick: guard(() => post(`/bookings/${b.id}/done`)) }, 'Done'), ['enquiry', 'booked'].includes(b.state) && h('button', { onclick: guard(async () => { if (confirm('Cancel this booking?')) await post(`/bookings/${b.id}/cancel`) }) }, 'Cancel')))), !d.bookings.length && h('p', { class: 'muted' }, 'No enquiries yet.'))]
  } },
  kit: { label: 'Kit and crew', owner: true, async render(state) {
    const d = await api('/office')
    const save = async (path, body) => { await api(path, 'POST', body); toast('Saved'); await state.show() }
    return [head('Kit and crew'), table(['Booth', 'Price', ''], d.booths.map((b) => tr([b.name, money(b.price, d.currency), b.off ? badge('not hired', 'bad') : ''])), ''), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Booth', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), h('label', { class: 'row' }, input('off', { type: 'checkbox' }), 'Not hired out')), field('About', input('about', { required: true }))], 'Add or update booth', (v) => save('/booths', { ...v, price: toCents(v.price), off: !!v.off }))), h('h2', {}, 'Extras'), table(['Extra', 'Price', 'We own'], d.extras.map((e) => tr([e.name, money(e.price, d.currency), e.stock])), ''), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Extra', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('We own', input('stock', { type: 'number', value: 1 })))], 'Add or update extra', (v) => save('/extras', { ...v, price: toCents(v.price), stock: Number(v.stock) }))), h('h2', {}, 'Crew'), h('div', { class: 'row' }, d.crew.map((c) => badge(c.name))), h('div', { class: 'card' }, form([field('Name', input('name', { required: true }))], 'Add person', (v) => save('/crew', v)))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: s.company, required: true })), h('div', { class: 'row' }, field('Free miles', input('freeMiles', { type: 'number', value: s.freeMiles })), field('A mile after, cents', input('perMile', { type: 'number', value: s.perMile })), field('Travel days from, miles', input('farMiles', { type: 'number', value: s.farMiles })), field('Deposit %', input('deposit', { type: 'number', value: s.deposit })), field('Days a date is held', input('holdDays', { type: 'number', value: s.holdDays })), field('Chase balance, days before', input('balanceDays', { type: 'number', value: s.balanceDays })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Snapbooth Hire', screens, load: async () => { const s = await api('/settings'); return { title: s.company, ...s } } })
guard(() => (q.has('booths') ? boothsPage() : q.has('booking') ? bookingPage(q.get('booking')) : app.show()))()
