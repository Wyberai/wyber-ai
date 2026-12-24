import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { open: 'good', 'nearly full': 'warn', full: 'bad', booked: 'warn', in: 'good' }
const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const water = () => h('div', { class: 'water' }, h('i'), h('i'), h('i'), h('span', {}, '🏊'))
const card = (s, currency, ...more) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, s.starts), badge(s.cancelled ? 'called off' : s.stage, s.cancelled ? 'bad' : tone[s.stage])), h('b', {}, `${s.kind}, ${s.minutes} min`), h('small', {}, `adult ${money(s.adult, currency)} · child ${money(s.child, currency)}`), h('small', {}, s.cancelled ?? `${s.left} place(s) left`), s.free_lanes.length > 0 && h('div', { class: 'lanes' }, s.free_lanes.map((l) => h('span', { class: l.left ? '' : 'taken', title: `lane ${l.lane}: ${l.left} left` }, String(l.lane)))), ...more)

async function sessionsPage(date) {
  const d = await api('/public/sessions' + (date ? '?date=' + date : ''))
  const when = input('date', { type: 'date', value: d.date, min: d.today })
  when.addEventListener('change', guard(() => sessionsPage(when.value)))
  swap(root, h('div', { class: 'page stack' }, water(), h('h1', {}, d.pool), h('p', {}, `Swim lanes and family splash. ${d.passVisits} visits for ${money(d.passPrice, d.currency)} at the desk.`), h('div', { class: 'card' }, field('Day', when)), h('div', { class: 'sessions' }, d.sessions.map((s) => card(s, d.currency))), !d.sessions.length && h('p', {}, 'No more sessions that day.'), h('div', { class: 'card' }, h('h2', {}, 'Get your booking link'), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Register', async (v) => { const r = await api('/public/register', 'POST', v); location.search = '?me=' + r.token }))))
}
async function mePage(token, given, date) {
  const me = given ?? await api('/public/me/' + token)
  const d = await api('/public/sessions?date=' + (date ?? me.today))
  const when = input('date', { type: 'date', value: d.date, min: d.today })
  when.addEventListener('change', guard(() => mePage(token, me, when.value)))
  const send = async (body) => mePage(token, await api('/public/me/' + token, 'POST', body), d.date)
  const book = (s) => () => { const pass = input('usePass', { type: 'checkbox', checked: me.visits > 0 }); const x = dialog(`${s.kind}, ${d.date} ${s.starts}`, form([h('div', { class: 'row' }, field('Adults', input('adults', { type: 'number', value: 1, min: 0 })), field('Children', input('children', { type: 'number', value: 0, min: 0 }))), s.lanes ? field('Lane', select('lane', [['', 'Quietest'], ...s.free_lanes.filter((l) => l.left).map((l) => [String(l.lane), `Lane ${l.lane} (${l.left} left)`])], '')) : h('p', {}, `One adult for every ${d.ratio} children.`), me.visits ? h('label', { class: 'row' }, pass, `Use my pass (${me.visits} visits)`) : null], 'Book', async (v) => { await send({ action: 'book', session: s.id, date: d.date, adults: Number(v.adults), children: Number(v.children), lane: v.lane ?? '', usePass: me.visits > 0 && pass.checked }); x.close() })) }
  swap(root, h('div', { class: 'page stack' }, water(), h('p', {}, d.pool), h('h1', {}, me.name), badge(`${me.visits} pass visits left`, me.visits ? 'good' : 'warn'), table(['Day', 'Time', 'What', 'Who', 'Lane', 'To pay', ''], me.bookings.map((b) => tr([b.date, b.starts, b.kind, `${b.adults} + ${b.children}`, b.lane ?? '', money(b.price, me.currency), b.state === 'booked' ? h('button', { onclick: guard(() => send({ action: 'cancel', booking: b.id })) }, 'Cancel') : badge('in', 'good')])), 'No swims booked.'), h('div', { class: 'card' }, field('Book a day', when)), h('div', { class: 'sessions' }, d.sessions.map((s) => card(s, d.currency, h('button', { class: 'primary', disabled: !s.left, onclick: book(s) }, 'Book'))))))
}

const screens = {
  desk: { label: 'Poolside', async render(state) {
    const d = await api('/desk' + (state.date ? '?date=' + state.date : ''))
    const when = input('date', { type: 'date', value: d.date })
    when.addEventListener('change', async () => { state.date = when.value; await state.show() })
    const post = async (path, body = {}) => { const r = await api(path, 'POST', body); await state.show(); return r }
    const off = (s) => () => { const x = dialog(`Call off ${s.starts}`, form([field('Why? Everyone booked is told', input('why', { required: true }))], 'Call off', async (v) => { const r = await post('/calloff', { session: s.id, date: d.date, why: v.why }); x.close(); toast(`${r.told} booking(s) told`) })) }
    return [head('Poolside', when, h('a', { href: '/?swim', target: '_blank' }, 'Public page')), d.sessions.map((s) => h('section', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, `${s.starts} ${s.kind}`), stat('Booked', `${s.heads} / ${s.capacity}`), s.cancelled ? badge(`called off: ${s.cancelled}`, 'bad') : d.date >= d.today && h('button', { onclick: off(s) }, 'Call off')), table(['Who', 'Adults', 'Children', 'Lane', 'To pay', 'Pass', ''], s.bookings.map((b) => tr([b.name, b.adults, b.children, b.lane ?? '', money(b.price, d.currency), b.used_visits || '', b.state === 'in' ? badge('in', 'good') : d.date === d.today ? h('button', { class: 'primary', onclick: guard(() => post(`/bookings/${b.id}/in`)) }, 'Check in') : ''])), 'No bookings.'))), h('div', { class: 'card' }, form([field('Swimmer email', input('email', { type: 'email', required: true }))], 'Sell a pass', async (v) => { const r = await post('/passes', v); toast(`${r.visits} visits on the pass`) }))]
  } },
  week: { label: 'Timetable', owner: true, async render(state) {
    const d = await api('/desk')
    return [head('Timetable'), table(['Day', 'Starts', 'Minutes', 'What', 'Swimmers', 'Lanes', 'Adult', 'Child'], d.timetable.filter((s) => !s.off).map((s) => tr([days[s.weekday], s.starts, s.minutes, s.kind, s.capacity, s.lanes || '', money(s.adult, d.currency), money(s.child, d.currency)])), 'No sessions.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Day', select('weekday', days.map((n, i) => [String(i), n]), '1')), field('Starts', input('starts', { type: 'time', value: '12:00' })), field('Minutes', input('minutes', { type: 'number', value: 60 })), field('What', select('kind', [['Lane swim', 'Lane swim'], ['Family splash', 'Family splash']], 'Lane swim'))), h('div', { class: 'row' }, field('Swimmers', input('capacity', { type: 'number', value: 30 })), field('Lanes', input('lanes', { type: 'number', value: 6 })), field('Adult price', input('adult', { type: 'number', step: '0.01', value: 6.5 })), field('Child price', input('child', { type: 'number', step: '0.01', value: 4 })), h('label', { class: 'row' }, input('off', { type: 'checkbox' }), 'Remove'))], 'Save session', async (v) => { await api('/timetable', 'POST', { ...v, weekday: Number(v.weekday), minutes: Number(v.minutes), capacity: Number(v.capacity), lanes: Number(v.lanes), adult: toCents(v.adult), child: toCents(v.child), off: !!v.off }); await state.show() })), h('h2', {}, 'Swimmers'), table(['Name', 'Email', 'Pass visits'], d.swimmers.map((s) => tr([s.name, s.email, s.visits])), 'No swimmers yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Pool'), form([field('Name', input('pool', { value: s.pool, required: true })), h('div', { class: 'row' }, field('Children per adult', input('ratio', { type: 'number', value: s.ratio })), field('Swimmers per lane', input('perLane', { type: 'number', value: s.perLane })), field('Visits on a pass', input('passVisits', { type: 'number', value: s.passVisits })), field('Pass price, cents', input('passPrice', { type: 'number', value: s.passPrice })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Poolpass', screens, load: async () => { const s = await api('/settings'); return { title: s.pool, ...s } } })
guard(() => (q.has('swim') ? sessionsPage() : q.has('me') ? mePage(q.get('me')) : app.show()))()
