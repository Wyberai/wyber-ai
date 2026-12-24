import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { free: 'good', booked: 'warn', maintenance: 'bad', used: 'good', missed: 'bad', cancelled: 'bad', 'late cancel': 'bad' }
const seam = () => h('div', { class: 'seam' }, h('i'), h('span', {}, '🪡'))
const benches = (d, pick) => h('div', { class: 'benches' }, d.machines.map((m) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, m.name), badge(m.stage, tone[m.stage])), h('small', {}, `${m.kind}${m.induction ? ' · induction needed' : ''}`), m.fault && h('small', {}, m.fault), m.sessions.map((s) => h('button', { class: s.taken ? 'taken' : '', disabled: s.taken || s.past || !!m.fault || !pick, onclick: pick ? guard(() => pick(m, s.session)) : undefined }, `${s.session} ${d.sessions[s.session]}${s.taken ? ' · taken' : ''}`)))))

async function benchPage() {
  const when = input('date', { type: 'date' })
  const list = h('div')
  let d
  const draw = async () => { d = await api('/public/benches?date=' + when.value); when.value = d.date; swap(list, benches(d)) }
  when.addEventListener('change', guard(draw))
  await draw()
  swap(root, h('div', { class: 'page stack' }, seam(), h('h1', {}, d.studio), h('p', {}, `Sewing machines by the session. ${money(d.onePrice, d.currency)} each, ten for ${money(d.tenPrice, d.currency)}.`), when, list, h('div', { class: 'card' }, h('h2', {}, 'Join'), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Become a member', async (v) => { const r = await api('/public/join', 'POST', v); location.search = '?me=' + r.token }))))
}
async function mePage(token, given) {
  const me = given ?? await api('/public/me/' + token)
  const send = async (body) => mePage(token, await api('/public/me/' + token, 'POST', body))
  const when = input('date', { type: 'date', value: mePage.date ?? me.today, min: me.today })
  const d = await api('/public/benches?date=' + when.value)
  when.addEventListener('change', guard(async () => { mePage.date = when.value; await mePage(token) }))
  swap(root, h('div', { class: 'page stack' }, seam(), h('p', {}, me.studio), h('h1', {}, me.name), h('div', { class: 'row' }, stat('Sessions on your pass', me.credits), me.inducted.map((k) => badge(`${k} ✓`, 'good'))), h('div', { class: 'card' }, table(['Day', 'Session', 'Machine', 'State', ''], me.bookings.map((b) => tr([b.date, b.session, b.machine, badge(b.state, tone[b.state]), b.state === 'booked' ? h('button', { onclick: guard(async () => { if (confirm(`Cancel? The credit comes back only with ${me.cancelHours} hours notice.`)) await send({ action: 'cancel', booking: b.id }) }) }, 'Cancel') : ''])), 'Nothing booked.')), h('h2', {}, 'Book a bench'), when, benches(d, (m, session) => send({ action: 'book', machine: m.id, date: d.date, session }))))
}

const screens = {
  bench: { label: 'Benches', async render(state) {
    const d = await api('/bench' + (state.day ? '?date=' + state.day : ''))
    const when = input('date', { type: 'date', value: d.date })
    when.addEventListener('change', async () => { state.day = when.value; await state.show() })
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const broken = (m) => () => { const x = dialog(`Fault on ${m.name}`, form([field('What is wrong? Bookings are cancelled and refunded', input('fault', { required: true }))], 'Take off the bench', async (v) => { await post(`/machines/${m.id}/fault`, v); x.close() })) }
    return [head('Benches', when, h('a', { href: '/?benches', target: '_blank' }, 'Public page')), h('div', { class: 'card' }, table(['Session', 'Machine', 'Member', 'State', ''], d.today_.map((b) => tr([b.session, b.machine, b.member, badge(b.state, tone[b.state]), b.state === 'booked' && d.date <= d.today ? h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(() => post(`/bookings/${b.id}/attend`, { came: true })) }, 'Came'), h('button', { onclick: guard(() => post(`/bookings/${b.id}/attend`, { came: false })) }, 'Missed')) : ''])), 'No sessions booked that day.')), h('div', { class: 'benches' }, d.machines.map((m) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, m.name), m.fault ? badge('maintenance', 'bad') : m.due ? badge('service due', 'warn') : badge('fine', 'good')), h('small', {}, `${m.kind} · ${m.used} sessions`), m.fault && h('b', {}, m.fault), h('div', { class: 'row' }, m.fault || m.due ? h('button', { class: 'primary', onclick: guard(() => post(`/machines/${m.id}/serviced`)) }, 'Serviced') : null, !m.fault && h('button', { onclick: broken(m) }, 'Fault'))))), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Kind', input('kind', { value: 'Domestic' })))], 'Add machine', (v) => post('/machines', v)))]
  } },
  members: { label: 'Members', async render(state) {
    const d = await api('/bench')
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    return [head('Members'), stat('Pass sales this month', money(d.takings, d.currency)), table(['Name', 'Email', 'Credits', 'Inducted', 'Sell', 'Induct'], d.members.map((m) => tr([m.name, m.email, m.credits, m.inducted, h('div', { class: 'row' }, h('button', { onclick: guard(() => post(`/members/${m.id}/pass`, { sessions: 1 })) }, `1 · ${money(d.onePrice, d.currency)}`), h('button', { onclick: guard(() => post(`/members/${m.id}/pass`, { sessions: 10 })) }, `10 · ${money(d.tenPrice, d.currency)}`)), h('div', { class: 'row' }, d.needs.filter((k) => !m.inducted.includes(k)).map((k) => h('button', { onclick: guard(() => post(`/members/${m.id}/induct`, { kind: k })) }, k)))])), 'No members yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Studio'), form([field('Name', input('studio', { value: s.studio, required: true })), h('div', { class: 'row' }, field('One session, cents', input('onePrice', { type: 'number', value: s.onePrice })), field('Ten sessions, cents', input('tenPrice', { type: 'number', value: s.tenPrice })), field('Cancel notice, hours', input('cancelHours', { type: 'number', value: s.cancelHours })), field('Service every N sessions', input('serviceEvery', { type: 'number', value: s.serviceEvery })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Stitchbay Workshop', screens, load: async () => { const s = await api('/settings'); return { title: s.studio, ...s } } })
guard(() => (q.has('benches') ? benchPage() : q.has('me') ? mePage(q.get('me')) : app.show()))()
