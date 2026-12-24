import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, bars, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { open: 'good', busy: 'warn', full: 'bad', booked: 'warn', arrived: 'good', cancelled: 'bad' }
const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const arches = () => h('div', { class: 'arches' }, Array.from({ length: 5 }, (_, i) => h('i', { style: `--i:${i}` })))

async function visitPage(date) {
  const d = await api('/public/visit' + (date ? '?date=' + date : ''))
  const when = input('date', { type: 'date', value: d.date, min: d.today })
  when.addEventListener('change', guard(() => visitPage(when.value)))
  const boxes = d.tickets.map((t) => [t, input(t.id, { type: 'number', min: 0, value: 0 })])
  let hour = null
  const chosen = h('p', {}, 'Choose an entry time.')
  const times = h('div', { class: 'times' }, d.slots.map((s) => h('button', { type: 'button', class: s.late ? 'late' : '', disabled: s.stage === 'full', onclick: () => { hour = s.hour; chosen.textContent = `Entry at ${s.hour}:00${s.late ? ' (late night prices)' : ''}` } }, h('b', {}, `${s.hour}:00`), badge(s.stage, tone[s.stage]), s.late && h('small', {}, 'late night'))))
  swap(root, h('div', { class: 'page stack' }, arches(), h('h1', {}, d.museum), h('p', {}, 'Timed entry and late nights. ', badge(`right now: ${d.live}`, tone[d.live])), h('div', { class: 'card stack' }, field('Day', when), d.closed ? h('p', {}, `Closed: ${d.closed}`) : d.slots.length ? times : h('p', {}, 'Not open that day.'), chosen), !d.closed && d.slots.length > 0 && h('div', { class: 'card' }, form([h('div', { class: 'row' }, boxes.map(([t, box]) => field(`${t.name} ${money(t.price, d.currency)}${t.late_price !== null && t.late_price !== t.price ? ` / ${money(t.late_price, d.currency)} late` : ''}`, box))), h('small', {}, d.tickets.filter((t) => t.note).map((t) => `${t.name}: ${t.note}`).join(' · ')), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Member number, if any', input('member'))), field('Access needs', input('access'))], 'Book', async (v) => { if (hour === null) throw new Error('Choose an entry time'); const r = await api('/public/book', 'POST', { date: d.date, hour, name: v.name, email: v.email, member: v.member, access: v.access, tickets: Object.fromEntries(boxes.filter(([, b]) => Number(b.value) > 0).map(([t, b]) => [t.id, Number(b.value)])) }); location.search = '?visit=' + r.token }))))
}
async function bookingPage(token, given) {
  const v = given ?? await api('/public/booking/' + token)
  swap(root, h('div', { class: 'page stack' }, arches(), h('div', { class: 'card stack' }, h('p', {}, v.museum), h('h1', {}, `${v.hour}:00`), h('b', {}, `${v.date} · ${v.ref}`), badge(v.state, tone[v.state]), v.lines.map((l) => h('p', {}, `${l.qty} × ${l.name}`)), h('p', {}, v.total ? `${money(v.total, v.currency)} at the desk` : 'Free'), v.canCancel && h('button', { onclick: guard(async () => { if (confirm('Cancel the visit?')) await bookingPage(token, await api(`/public/booking/${token}/cancel`, 'POST', {})) }) }, 'Cancel'))))
}

const screens = {
  door: { label: 'Door', async render(state) {
    const d = await api('/desk' + (state.date ? '?date=' + state.date : ''))
    const when = input('date', { type: 'date', value: d.date })
    when.addEventListener('change', async () => { state.date = when.value; await state.show() })
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    const count = (n) => h('button', { onclick: guard(() => post('/door', { change: n })) }, n > 0 ? `+${n}` : String(n))
    const find = input('find', { placeholder: 'Name or MH number', value: state.find ?? '' })
    find.addEventListener('change', async () => { state.find = find.value; await state.show() })
    const list = d.visits.filter((v) => !state.find || `${v.name} ${v.ref}`.toLowerCase().includes(state.find.toLowerCase()))
    return [head('Door', when, h('a', { href: '/?visit-us', target: '_blank' }, 'Public page')), h('div', { class: 'card stack' }, h('div', { class: 'row' }, stat('In the building', `${d.live.inside} / ${d.live.capacity}`), badge(d.live.stage, tone[d.live.stage])), h('div', { class: 'meter' }, h('i', { style: `width:${Math.min(100, Math.round((d.live.inside / d.live.capacity) * 100))}%` })), h('div', { class: 'row' }, h('small', {}, 'Walk-ins and leavers:'), count(1), count(2), count(-1), count(-2), count(-5))), find, table(['Time', 'Ref', 'Name', 'Tickets', 'In', 'To pay', ''], list.map((v) => tr([`${v.hour}:00`, v.ref, v.access ? `${v.name} (${v.access})` : v.name, v.lines.map((l) => `${l.qty} ${l.name}`).join(', '), `${v.arrived}/${v.people}`, money(v.total, d.currency), d.date === d.today && v.arrived < v.people ? h('button', { class: 'primary', onclick: guard(() => post(`/visits/${v.id}/arrive`, {})) }, 'All in') : ''])), 'No bookings.')]
  } },
  plan: { label: 'Entry times', async render(state) {
    const d = await api('/desk')
    const boss = state.me.role === 'owner'
    const post = async (path, body) => { const r = await api(path, 'POST', body); await state.show(); return r }
    return [head('Entry times'), bars('Booked today, by hour', d.slots.map((s) => ({ name: `${s.hour}:00`, value: Number(state.data.slotPeople) - s.left }))), h('h2', {}, 'Members'), table(['Number', 'Name', 'Email', 'Until'], d.members.map((m) => tr([m.number, m.name, m.email, m.until])), 'No members yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Valid until', input('until', { type: 'date', required: true })))], 'Add or renew', async (v) => { const r = await post('/members', v); toast(`Member number ${r.number}`) })), boss && h('h2', {}, 'Opening hours'), boss && table(['Day', 'Open', 'Late from'], d.hours.map((o) => tr([days[o.weekday], `${o.opens}:00–${o.closes}:00`, o.late_from === null ? '' : `${o.late_from}:00`])), 'Shut all week.'), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Day', select('weekday', days.map((n, i) => [String(i), n]), '2')), field('Opens', input('opens', { type: 'number', value: 10 })), field('Closes', input('closes', { type: 'number', value: 17 })), field('Late prices from', input('late_from', { type: 'number' })), h('label', { class: 'row' }, input('shut', { type: 'checkbox' }), 'Shut'))], 'Save hours', (v) => post('/hours', { weekday: Number(v.weekday), opens: Number(v.opens), closes: Number(v.closes), late_from: v.late_from, shut: !!v.shut }))), boss && h('div', { class: 'card stack' }, h('h2', {}, 'Close for a day'), d.closures.map((c) => h('div', { class: 'row' }, h('span', {}, `${c.date}: ${c.why}`), h('button', { onclick: guard(() => post('/closures', { date: c.date, open: true })) }, 'Reopen'))), form([h('div', { class: 'row' }, field('Date', input('date', { type: 'date', required: true })), field('Why (visitors are told)', input('why', { required: true })))], 'Close and tell bookers', async (v) => { const r = await post('/closures', v); toast(`${r.told} booking(s) told`) })), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Ticket', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Late price', input('late', { type: 'number', step: '0.01' })), field('Who it is for', input('note')))], 'Add or update ticket', (v) => post('/tickets', { name: v.name, price: toCents(v.price), late_price: v.late === '' ? '' : toCents(v.late), note: v.note })))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Museum'), form([field('Name', input('museum', { value: s.museum, required: true })), h('div', { class: 'row' }, field('Booked places an hour', input('slotPeople', { type: 'number', value: s.slotPeople })), field('Building limit', input('building', { type: 'number', value: s.building })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Museum Hours', screens, load: async () => { const s = await api('/settings'); return { title: s.museum, ...s } } })
guard(() => (q.has('visit-us') ? visitPage() : q.has('visit') ? bookingPage(q.get('visit')) : app.show()))()
