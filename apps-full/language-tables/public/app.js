import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, adminCards, shell } from '/ui.js'

const root = $('#root')
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const tone = { open: 'good', few: 'warn', full: 'bad', off: 'bad', going: 'good', waiting: 'warn', came: 'good', missed: 'bad' }
const hello = () => h('div', { class: 'hellos' }, ['Hola', 'Bonjour', 'こんにちは', 'Ciao', 'Hello'].map((w, i) => h('span', { style: `--i:${i}` }, w)))
const tableCard = (t, pick) => h('article', { class: 'card stack' }, h('h2', {}, t.language), h('small', {}, `${t.level} · ${t.day}s ${t.time}`), h('b', {}, `${t.cafe}, with ${t.host}`), t.meetings.map((m) => h('div', { class: 'row' }, h('span', {}, m.date), badge(m.stage === 'open' || m.stage === 'few' ? `${m.left} left` : m.stage, tone[m.stage]), pick && m.stage !== 'off' && h('button', { onclick: guard(() => pick(t, m)) }, m.stage === 'full' ? 'Wait' : 'I am coming'))))

async function tablesPage() {
  const d = await api('/public/tables')
  swap(root, h('div', { class: 'page stack' }, hello(), h('h1', {}, d.circle), h('p', {}, 'Practise over coffee, at a small table with a host.'), h('div', { class: 'tables' }, d.tables.map((t) => tableCard(t))), h('div', { class: 'card' }, h('h2', {}, 'Join'), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))), h('div', { class: 'row' }, field('You speak', input('speaks', { required: true })), field('You are learning', input('learning', { required: true })))], 'Join', async (v) => { const r = await api('/public/join', 'POST', v); location.search = '?me=' + r.token }))))
}
async function mePage(token, given) {
  const d = given ?? await api('/public/me/' + token)
  const send = async (body) => mePage(token, await api('/public/me/' + token, 'POST', body))
  swap(root, h('div', { class: 'page stack' }, hello(), h('p', {}, d.circle), h('h1', {}, d.name), h('small', {}, `Speaks ${d.speaks} · learning ${d.learning}`), d.strikes > 0 && badge(`${d.strikes} of ${d.allowed} missed`, 'warn'), h('div', { class: 'card' }, table(['Day', 'Time', 'Table', 'Cafe', '', ''], d.seats.map((s) => tr([s.date, s.time, `${s.language} ${s.level}`, s.cafe, badge(s.state, tone[s.state]), h('button', { onclick: guard(() => send({ action: 'leave', seat: s.id })) }, 'Cannot make it')])), 'You are not down for any.')), h('div', { class: 'tables' }, d.tables.map((t) => tableCard(t, (x, m) => send({ action: 'sit', table: x.id, date: m.date }))))))
}

const screens = {
  week: { label: 'Tables', async render(state) {
    const d = await api('/organise')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const off = (t, m) => () => { const x = dialog(`Call off ${t.language} on ${m.date}`, form([field('Why? Everyone is told', input('why', { required: true }))], 'Call off', async (v) => { await post(`/tables/${t.id}/cancel`, { date: m.date, why: v.why }); x.close() })) }
    return [head('Tables', h('a', { href: '/?tables', target: '_blank' }, 'Public page')), h('div', { class: 'tables' }, d.tables.map((t) => h('article', { class: 'card stack' }, h('h2', {}, `${t.language} · ${t.level}`), h('small', {}, `${t.day}s ${t.time}, ${t.cafe} (${t.host})`), t.meetings.map((m) => h('div', { class: 'stack' }, h('div', { class: 'row' }, h('b', {}, m.date), badge(m.stage, tone[m.stage]), m.date >= d.today && m.stage !== 'off' && h('button', { onclick: off(t, m) }, 'Call off')), m.people.map((p) => h('div', { class: 'row' }, h('span', {}, `${p.name} (speaks ${p.speaks})`), badge(p.state, tone[p.state]), p.state === 'going' && m.date <= d.today && [h('button', { class: 'primary', onclick: guard(() => post(`/seats/${p.id}/mark`, { came: true })) }, 'Came'), h('button', { onclick: guard(() => post(`/seats/${p.id}/mark`, { came: false })) }, 'Missed')])))))))]
  } },
  members: { label: 'Members', async render(state) {
    const d = await api('/organise')
    return [head('Members'), table(['Name', 'Email', 'Speaks', 'Learning', 'Missed', ''], d.members.map((m) => tr([m.name, m.email, m.speaks, m.learning, m.strikes, m.strikes ? h('button', { onclick: guard(async () => { await api(`/members/${m.id}/clear`, 'POST', {}); await state.show() }) }, 'Clear') : ''])), 'No members yet.')]
  } },
  add: { label: 'New table', owner: true, async render(state) {
    return [head('New table'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Language', input('language', { required: true })), field('Level', input('level', { value: 'Beginner' })), field('Day', select('weekday', DAYS.map((d, i) => [String(i), d]), '2')), field('Time', input('time', { type: 'time', value: '18:30' }))), h('div', { class: 'row' }, field('Cafe', input('cafe', { required: true })), field('Host', input('host', { required: true })), field('Seats', input('seats', { type: 'number', value: 6 })))], 'Add table', async (v) => { await api('/tables', 'POST', { ...v, weekday: Number(v.weekday), seats: Number(v.seats) }); state.view = 'week'; await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Circle'), form([field('Name', input('circle', { value: s.circle, required: true })), h('div', { class: 'row' }, field('Missed before pause', input('strikesAllowed', { type: 'number', value: s.strikesAllowed })), field('Weeks open ahead', input('weeksAhead', { type: 'number', value: s.weeksAhead })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Language Tables', screens, load: async () => { const s = await api('/settings'); return { title: s.circle, ...s } } })
guard(() => (q.has('tables') ? tablesPage() : q.has('me') ? mePage(q.get('me')) : app.show()))()
