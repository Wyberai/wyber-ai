import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { free: 'good', waiting: 'warn', none: 'bad', booked: 'warn', fixed: 'good', 'part needed': 'warn', 'could not fix': 'bad', 'no show': 'bad', cancelled: 'bad' }
const cogs = () => h('div', { class: 'cogs' }, h('span', {}, '⚙️'), h('span', {}, '🔧'), h('span', {}, '⚙️'))
const impactRow = (i) => h('div', { class: 'row' }, stat('Things fixed', i.fixed), stat('Kilos kept from landfill', i.kilos), stat('Success', `${i.rate}%`))

async function bookPage() {
  const d = await api('/public/sessions')
  const book = (s, c) => () => { const x = dialog(`${c.category} on ${s.date}`, form([c.times.length ? field('Time', select('time', c.times.map((t) => [t, t]), c.times[0])) : h('p', {}, 'Full: you will join the waiting list.'), field('What is it?', input('item', { required: true })), field('What is wrong with it?', input('fault', { required: true })), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], c.times.length ? 'Book' : 'Join the list', async (v) => { const r = await api('/public/book', 'POST', { ...v, session: s.id, category: c.category }); x.close(); location.search = '?repair=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, cogs(), h('h1', {}, d.cafe), h('p', {}, 'Bring it broken, leave it working. Free, and you learn how.'), impactRow(d.impact), h('div', { class: 'sessions' }, d.sessions.map((s) => h('article', { class: 'card stack' }, h('h2', {}, s.date), h('small', {}, `${s.starts} to ${s.ends}, ${s.place}`), s.categories.filter((c) => c.skilled).map((c) => h('div', { class: 'row' }, h('b', {}, c.category), badge(c.stage === 'free' ? `${c.times.length} times` : 'waiting list', tone[c.stage]), h('button', { onclick: book(s, c) }, 'Bring one'))))), !d.sessions.length && h('p', {}, 'The next session will be announced soon.'))))
}
async function repairPage(token, given) {
  const r = given ?? await api('/public/repair/' + token)
  swap(root, h('div', { class: 'page stack' }, cogs(), h('div', { class: 'card stack' }, h('p', {}, r.cafe), h('h1', {}, r.ref), badge(r.state, tone[r.state]), h('b', {}, r.item), h('p', {}, r.fault), h('p', {}, `${r.date}${r.time ? ` at ${r.time} with ${r.fixer}` : ''}, ${r.place}`), r.note && h('p', {}, r.note), ['booked', 'waiting'].includes(r.state) && h('button', { onclick: guard(async () => { if (confirm('Give up the place?')) await repairPage(token, await api(`/public/repair/${token}/cancel`, 'POST', {})) }) }, 'Cannot come'))))
}

const screens = {
  hall: { label: 'Hall', async render(state) {
    const d = await api('/hall' + (state.sid ? '?session=' + state.sid : ''))
    const s = d.current
    if (!s) return [head('Hall'), h('p', {}, 'Add a session first.')]
    const which = select('session', d.sessions.map((x) => [x.id, `${x.date} ${x.place}`]), s.id)
    which.addEventListener('change', async () => { state.sid = which.value; await state.show() })
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const close = (r) => () => { const x = dialog(`${r.ref} ${r.item}`, form([field('How did it go?', select('outcome', ['fixed', 'part needed', 'could not fix', 'no show'].map((o) => [o, o]), 'fixed')), field('Weight in grams (if fixed)', input('grams', { type: 'number', value: 1000 })), field('Note', input('note'))], 'Record', async (v) => { await post(`/repairs/${r.id}/outcome`, { ...v, grams: Number(v.grams) }); x.close() })) }
    return [head('Hall', which, h('a', { href: '/?book', target: '_blank' }, 'Public page')), impactRow(d.impact), h('div', { class: 'card' }, h('h2', {}, 'Who is coming to fix'), h('div', { class: 'row' }, d.fixers.map((f) => h('button', { class: s.rota.includes(f.id) ? 'primary' : '', title: f.skills, onclick: guard(() => post(`/sessions_/${s.id}/rota`, { fixer: f.id, on: !s.rota.includes(f.id) })) }, `${f.name}${s.rota.includes(f.id) ? ' ✓' : ''}`)))), table(['Time', 'Ref', 'Item', 'Fault', 'Who', 'Repairer', 'State', ''], s.repairs.map((r) => tr([r.time, r.ref, r.item, r.fault, r.name, r.fixer_name, badge(r.state, tone[r.state]), r.state === 'booked' && s.date <= d.today ? h('button', { class: 'primary', onclick: close(r) }, 'Outcome') : ['booked', 'waiting'].includes(r.state) ? h('button', { onclick: guard(() => post(`/repairs/${r.id}/cancel`)) }, 'Cancel') : ''])), 'Nothing booked.')]
  } },
  plan: { label: 'Sessions and repairers', async render(state) {
    const d = await api('/hall')
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    return [head('Sessions and repairers'), state.me.role === 'owner' && h('div', { class: 'card' }, h('h2', {}, 'New session'), form([h('div', { class: 'row' }, field('Date', input('date', { type: 'date', required: true })), field('From', input('starts', { type: 'time', value: '10:00' })), field('Until', input('ends', { type: 'time', value: '13:00' })), field('Place', input('place', { required: true })))], 'Add session', (v) => post('/sessions_', v))), h('div', { class: 'card' }, h('h2', {}, 'Repairers'), table(['Name', 'Skills'], d.fixers.map((f) => tr([f.name, f.skills])), 'Nobody yet.'), form([field('Name', input('name', { required: true })), h('div', { class: 'row' }, d.categories.map((c) => h('label', { class: 'row' }, input('s_' + c, { type: 'checkbox' }), c)))], 'Save repairer', (v) => post('/fixers', { name: v.name, skills: d.categories.filter((c) => v['s_' + c]) })))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Cafe'), form([field('Name', input('cafe', { value: s.cafe, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Repair Cafe', screens, load: async () => { const s = await api('/settings'); return { title: s.cafe, ...s } } })
guard(() => (q.has('book') ? bookPage() : q.has('repair') ? repairPage(q.get('repair')) : app.show()))()
