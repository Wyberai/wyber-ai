import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const tone = { booking: 'good', 'nearly full': 'warn', full: 'bad', cancelled: 'bad', played: '' }
const lamps = (taken, total) => h('div', { class: 'lamps', title: `${taken} of ${total} tables` }, Array.from({ length: Math.min(total, 30) }, (_, i) => h('i', { class: i < taken ? 'on' : '', style: `--i:${i}` })))
const league = (rows) => table(['Team', 'Points', 'Nights', 'Wins'], rows.map((l, i) => tr([`${i + 1}. ${l.team}`, l.points, l.nights, l.wins])), 'No scores yet.')

async function nightsPage() {
  const d = await api('/public/nights')
  swap(root, h('div', { class: 'page stack' }, h('h1', { class: 'neon' }, d.circuit), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Team name', input('team', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Make our team', async (v) => { const r = await api('/public/register', 'POST', v); location.search = '?team=' + r.token })), h('div', { class: 'board' }, d.nights.map((n) => h('article', { class: 'card stack' }, h('b', {}, n.date === d.today ? 'Tonight' : n.date), h('h2', {}, n.name), h('small', {}, `${n.area} · ${n.time} · ${n.theme}`), lamps(n.taken, n.tables), h('div', { class: 'row' }, badge(n.stage, tone[n.stage]), h('span', {}, n.fee ? `${money(n.fee, d.currency)} each` : 'free'))))), h('h2', {}, 'League'), league(d.league)))
}
async function teamPage(token, given) {
  const d = given ?? await api('/public/team/' + token)
  const send = async (body) => teamPage(token, await api('/public/team/' + token, 'POST', body))
  const book = (n) => () => { const x = dialog(`${n.name}, ${n.date}`, form([field('How many of you?', input('people', { type: 'number', value: 4, min: 1, max: 8 }))], n.stage === 'full' ? 'Join the waiting list' : 'Take a table', async (v) => { await send({ action: 'book', venue: n.venue, date: n.date, people: Number(v.people) }); x.close() })) }
  swap(root, h('div', { class: 'page stack' }, h('p', {}, d.circuit), h('h1', { class: 'neon' }, d.team), d.standing > 0 && h('p', {}, `League position ${d.standing}`), table(['Night', 'Where', 'People', 'Status', ''], d.mine.map((b) => tr([b.date, `${b.name} ${b.time}`, b.people, b.score === null ? badge(b.state === 'in' ? 'table held' : 'waiting', b.state === 'in' ? 'good' : 'warn') : `scored ${b.score}`, b.score === null && b.date >= d.today ? h('button', { onclick: guard(() => send({ action: 'cancel', booking: b.id })) }, 'Cancel') : ''])), 'No bookings yet.'), h('div', { class: 'board' }, d.nights.map((n) => h('article', { class: 'card stack' }, h('b', {}, n.date === d.today ? 'Tonight' : n.date), h('h2', {}, n.name), h('small', {}, `${n.time} · ${n.theme}`), lamps(n.taken, n.tables), n.stage !== 'cancelled' && !d.mine.some((b) => b.date === n.date) && h('button', { class: 'primary', onclick: book(n) }, n.stage === 'full' ? 'Waiting list' : 'Book'))))))
}

const screens = {
  nights: { label: 'Nights', async render(state) {
    const d = await api('/circuit')
    const scoring = (n) => () => { const x = dialog(`${n.name}, ${n.date}`, form(n.sheet.filter((s) => s.state === 'in').map((s) => field(s.name, input(s.id, { type: 'number', value: s.score ?? '' }))), 'Save scores', async (v) => { await api(`/venues/${n.venue}/scores`, 'POST', { date: n.date, scores: v }); x.close(); await state.show() })) }
    return [head('Nights', h('a', { href: '/?nights', target: '_blank' }, 'Public page')), d.unscored.length > 0 && h('div', { class: 'card stack' }, h('h2', {}, 'Scores to enter'), d.unscored.map((n) => h('button', { class: 'primary', onclick: scoring(n) }, `${n.name}, ${n.date}`))), h('div', { class: 'board' }, d.nights.map((n) => h('article', { class: 'card stack' }, h('b', {}, `${n.date} ${n.time}`), h('h2', {}, n.name), lamps(n.taken, n.tables), h('ul', {}, n.sheet.map((s) => h('li', {}, `${s.name}, ${s.people}${s.state === 'waiting' ? ' (waiting)' : ''}`))), n.stage === 'cancelled' ? badge('cancelled', 'bad') : h('button', { onclick: guard(async () => { if (confirm(`Cancel ${n.name} on ${n.date}?`)) { await api(`/venues/${n.venue}/cancel`, 'POST', { date: n.date }); await state.show() } }) }, 'Cancel night'))), !d.nights.length && h('p', { class: 'muted' }, 'Add a venue to start.'))]
  } },
  league: { label: 'League', async render(state) {
    const d = await api('/circuit')
    return [head('League, 12 weeks'), league(d.league), h('h2', {}, 'Venues'), table(['Venue', 'Day', 'Time', 'Tables', 'Fee'], d.venues.map((v) => tr([v.name, DAYS[v.weekday], v.time, v.tables, money(v.fee, d.currency)])), 'No venues yet.'), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Venue', input('name', { required: true })), field('Area', input('area', { required: true })), field('Theme', input('theme', { value: 'General knowledge' }))), h('div', { class: 'row' }, field('Day', select('weekday', DAYS.map((x, i) => [i, x]), 2)), field('Time', input('time', { type: 'time', value: '20:00' })), field('Tables', input('tables', { type: 'number', value: 12 })), field('Fee each', input('fee', { type: 'number', step: '0.01', value: 2 })))], 'Add or update venue', async (v) => { await api('/venues', 'POST', { ...v, weekday: Number(v.weekday), tables: Number(v.tables), fee: toCents(v.fee) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Circuit'), form([field('Name', input('circuit', { value: s.circuit, required: true })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Quizcircuit', screens, load: async () => { const s = await api('/settings'); return { title: s.circuit, ...s } } })
guard(() => (q.has('nights') ? nightsPage() : q.has('team') ? teamPage(q.get('team')) : app.show()))()
