import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, adminCards, shell } from '/ui.js'

const root = $('#root')
let current = null
const tone = { raised: 'warn', accepted: '', 'in progress': '', done: 'good' }
const NEXT = { raised: [['accepted', 'Accept']], accepted: [['in progress', 'Start'], ['done', 'Done']], 'in progress': [['done', 'Done']] }
const actionRow = (a, post, move, who = true) => h('div', { class: `act ${a.stage.replace(' ', '-')}${a.late ? ' late' : ''}` }, h('span', { class: 'ring' }), h('div', {}, h('b', {}, a.what), h('br'), h('small', {}, `${who ? a.ownerName + ' · ' : ''}due ${a.due}${a.moved ? ` · moved ${a.moved}×` : ''}${a.note ? ' · ' + a.note : ''}`)), badge(a.late ? 'late' : a.stage, a.late ? 'bad' : tone[a.stage]), h('div', { class: 'row' }, (NEXT[a.stage] ?? []).map(([to, label]) => h('button', { onclick: guard(() => post(a, to)) }, label)), a.stage !== 'done' && h('button', { onclick: () => move(a) }, 'New date')))
const moveDialog = (a, today, send) => { const d = dialog('Move the date', form([field('New date', input('due', { type: 'date', min: today, required: true })), field('Why', input('reason', { required: true }))], 'Move', async (v) => { d.close(); await send(v) })) }

async function meetingScreen(state) {
  const [m, b] = await Promise.all([api('/meetings/' + current), api('/board')])
  const reload = () => state.show()
  const post = async (path, body = {}) => { await api(path, 'POST', body); await reload() }
  const act = (a, to) => post(`/actions/${a.n}/stage`, { stage: to })
  const mv = (a) => moveDialog(a, b.today, (v) => post(`/actions/${a.n}/move`, v))
  const total = m.agenda.reduce((n, i) => n + i.minutes, 0)
  return [head(m.title, h('button', { onclick: guard(async () => { current = null; await reload() }) }, '‹ Meetings'), !m.closed && h('button', { class: 'primary', onclick: guard(() => post(`/meetings/${m.id}/close`)) }, 'Close and send')), h('div', { class: 'row' }, h('span', {}, `${m.date} · ${m.series}`), m.closed ? badge('minutes sent', 'good') : badge('open', 'warn')),
    m.carried.length > 0 && h('section', { class: 'card stack' }, h('h2', {}, 'Carried over'), m.carried.map((a) => actionRow(a, act, mv))),
    h('section', { class: 'card stack' }, h('h2', {}, `Agenda · ${total} min`), m.agenda.map((i) => h('div', { class: 'item' }, h('b', {}, `${i.topic} (${i.minutes}m)`), m.closed ? h('span', {}, i.decision ? 'Decided: ' + i.decision : '') : h('input', { value: i.decision, placeholder: 'Decision', 'aria-label': 'Decision for ' + i.topic, onchange: guard(async (e) => { await api(`/agenda/${i.id}/decision`, 'POST', { decision: e.target.value }); toast('Saved') }) }))), !m.closed && form([h('div', { class: 'row' }, field('Topic', input('topic', { required: true })), field('Minutes', input('minutes', { type: 'number', value: 10 })))], 'Add item', (v) => post(`/meetings/${m.id}/agenda`, { topic: v.topic, minutes: Number(v.minutes) }))),
    h('section', { class: 'card stack' }, h('h2', {}, 'Actions'), m.actions.map((a) => actionRow(a, act, mv)), !m.closed && (b.people.length ? form([h('div', { class: 'row' }, field('What', input('what', { required: true })), field('Owner', select('owner', b.people.map((p) => [p.id, p.name]), b.people[0].id)), field('By', input('due', { type: 'date', value: m.date, min: m.date })))], 'Add action', (v) => post(`/meetings/${m.id}/actions`, v)) : h('p', {}, 'Add people on the Team screen first.'))),
    h('section', { class: 'card stack' }, h('h2', {}, 'Notes'), m.closed ? h('p', { class: 'notes' }, m.notes || 'None.') : form([h('textarea', { name: 'notes', rows: 6, 'aria-label': 'Notes' }, m.notes)], 'Save notes', (v) => post(`/meetings/${m.id}/notes`, v)))]
}

const screens = {
  meetings: { label: 'Meetings', async render(state) {
    if (current) return meetingScreen(state)
    const b = await api('/board')
    const add = () => { const d = dialog('New meeting', form([field('Title', input('title', { required: true })), field('Series (actions carry over within it)', input('series')), field('Date', input('date', { type: 'date', value: b.today }))], 'Create', async (v) => { const r = await api('/meetings', 'POST', v); d.close(); current = r.id; await state.show() })) }
    return [head('Meetings', h('button', { class: 'primary', onclick: add }, 'New meeting')), table(['Date', 'Meeting', 'Series', 'Actions', ''], b.meetings.map((m) => tr([m.date, m.title, m.series, m.actions, m.closed ? badge('sent', 'good') : badge('open', 'warn')], guard(async () => { current = m.id; await state.show() }))), 'No meetings yet.')]
  } },
  actions: { label: 'Actions', async render(state) {
    const b = await api('/board')
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    return [head('Open actions'), h('div', { class: 'stack' }, b.open.map((a) => actionRow(a, (x, to) => post(`/actions/${x.n}/stage`, { stage: to }), (x) => moveDialog(x, b.today, (v) => post(`/actions/${x.n}/move`, v)))), !b.open.length && h('p', { class: 'muted' }, 'Nothing open.'))]
  } },
  team: { label: 'Team', async render(state) {
    const b = await api('/board')
    return [head('Team'), table(['Name', 'Given', 'Done', 'On time', 'Late now', ''], b.score.map((s) => tr([s.name, s.total, s.done, s.done ? Math.round(s.ontime / s.done * 100) + '%' : '—', s.late ? badge(String(s.late), 'bad') : '0', h('a', { href: '/?mine=' + b.people.find((p) => p.id === s.id).token, target: '_blank' }, 'Their actions')])), 'Nobody yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Add person', async (v) => { await api('/team', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Team'), form([field('Name', input('team', { value: state.data.team, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function minePage(token, given) {
  const m = given ?? await api('/public/mine/' + token)
  const send = async (body) => minePage(token, await api('/public/mine/' + token, 'POST', body))
  swap(root, h('div', { class: 'page stack' }, h('p', {}, m.team), h('h1', {}, m.name), m.actions.map((a) => actionRow(a, (x, to) => send({ n: x.n, stage: to }), (x) => moveDialog(x, m.today, (v) => send({ n: x.n, ...v })), false)), !m.actions.length && h('p', {}, 'Nothing on your list.')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Minutely', screens, load: async () => { const s = await api('/settings'); return { title: s.team, ...s } } })
guard(() => (q.has('mine') ? minePage(q.get('mine')) : app.show()))()
