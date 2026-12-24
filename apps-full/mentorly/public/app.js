import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { matched: 'warn', introduced: '', meeting: 'good', completed: '' }

const link = (p) => h('div', { class: `pairing${p.quiet ? ' quiet' : ''}${p.ended ? ' over' : ''}` }, h('span', { class: 'who' }, p.mentorName), h('span', { class: 'thread' }, Array.from({ length: Math.min(p.meetings, 8) }, () => h('i'))), h('span', { class: 'who' }, p.menteeName))

const screens = {
  pairs: { label: 'Pairs', async render(state) {
    const d = await api('/programme')
    const waiting = d.members.filter((m) => m.role === 'mentee' && !m.active)
    const match = (m) => guard(async () => { const list = await api(`/members/${m.id}/suggestions`); const x = dialog(`Mentor for ${m.name}`, h('div', { class: 'stack' }, h('p', {}, `Looking for: ${m.topics.join(', ')}`), h('p', {}, m.about), list.map((s) => h('button', { onclick: guard(async () => { await api('/pairs', 'POST', { mentee: m.id, mentor: s.id }); x.close(); await state.show() }) }, `${s.name} · shares ${s.shared.join(', ')} · ${s.free} place(s)`)), !list.length && h('p', {}, 'No mentor with room shares a topic yet.'))) })
    return [head('Pairs', h('a', { href: '/?join', target: '_blank' }, 'Sign-up page'), d.stats.quiet > 0 && h('button', { onclick: guard(async () => { const r = await api('/nudge', 'POST', {}); toast(`Nudged ${r.nudged}`) }) }, 'Nudge quiet pairs')), h('div', { class: 'stats' }, stat('Active pairs', d.stats.active), stat('Meetings held', d.stats.meetings), stat('Gone quiet', d.stats.quiet), stat('Waiting', d.stats.waiting)),
      waiting.length > 0 && h('div', { class: 'card stack' }, h('h2', {}, 'Waiting for a mentor'), waiting.map((m) => h('div', { class: 'row' }, h('b', {}, m.name), h('small', {}, m.topics.join(', ')), h('button', { class: 'primary', onclick: match(m) }, 'Find a mentor')))), h('div', { class: 'stack' }, d.pairs.map((p) => h('div', { class: 'card' }, link(p), h('div', { class: 'row' }, badge(p.stage, tone[p.stage]), p.quiet && badge('gone quiet', 'bad'), h('small', {}, `since ${p.started} · ${p.meetings} meeting(s)${p.last ? ', last ' + p.last : ''}`), !p.ended && h('button', { onclick: guard(async () => { if (confirm('Close this pairing?')) { await api(`/pairs/${p.id}/end`, 'POST', {}); await state.show() } }) }, 'Close')))))]
  } },
  people: { label: 'People', async render() {
    const d = await api('/programme')
    return [head('People'), table(['Name', 'Role', 'Topics', 'Places', ''], d.members.map((m) => tr([m.name, m.role, m.topics.join(', '), m.role === 'mentor' ? `${m.active}/${m.capacity}` : m.active ? 'paired' : 'waiting', h('a', { href: '/?me=' + m.token, target: '_blank' }, 'Their page')])), 'Nobody has signed up yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Programme'), form([field('Name', input('programme', { value: state.data.programme, required: true })), field('Length, months', input('months', { type: 'number', value: state.data.months })), field('Quiet after, days', input('quiet', { type: 'number', value: state.data.quiet }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function joinPage() {
  const p = await api('/public/programme')
  swap(root, h('div', { class: 'page card stack' }, h('h1', {}, p.programme), h('p', {}, `A ${p.months} month mentoring programme.`), form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('I want to', select('role', [['mentee', 'be mentored'], ['mentor', 'mentor someone']], 'mentee')), field('Topics, separated by commas', input('topics', { required: true })), field('About you', h('textarea', { name: 'about', rows: 3, required: true })), field('Mentors: how many people can you take?', input('capacity', { type: 'number', value: 1, min: 1, max: 5 }))], 'Sign up', async (v) => { await api('/public/join', 'POST', { ...v, capacity: Number(v.capacity) }); swap(root, h('div', { class: 'page card' }, h('h1', {}, 'Thank you'), h('p', {}, 'Your own link is in your email.'))) })))
}
async function mePage(token, given) {
  const m = given ?? await api('/public/me/' + token)
  const send = async (body) => mePage(token, await api('/public/me/' + token, 'POST', body))
  swap(root, h('div', { class: 'page stack' }, h('p', {}, m.programme), h('h1', {}, m.name), m.pairs.map((p) => h('div', { class: 'card stack' }, h('h2', {}, `With ${p.with}`), h('small', {}, `${p.topics.join(', ')} · ${p.email} · ${p.ended ? 'finished ' + p.ended : 'until about ' + p.ends}`), h('p', {}, p.about), p.goal && h('p', {}, h('b', {}, 'Goal: '), p.goal), !p.ended && [form([field('What you want to get from this', input('goal', { value: p.goal, required: true }))], 'Save goal', (v) => send({ pair: p.id, action: 'goal', goal: v.goal })), form([h('div', { class: 'row' }, field('Met on', input('date', { type: 'date', value: m.today, max: m.today })), field('Minutes', input('minutes', { type: 'number', value: 60 }))), field('Your private note', h('textarea', { name: 'note', rows: 3 }))], 'Log meeting', (v) => send({ pair: p.id, action: 'meeting', ...v, minutes: Number(v.minutes) }))], p.meetings.map((x) => h('p', {}, h('b', {}, `${x.date} · ${x.minutes} min`), x.note && ` ${x.note}`)))), !m.pairs.length && h('p', {}, 'You have not been matched yet.')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Mentorly', screens, load: async () => { const s = await api('/settings'); return { title: s.programme, ...s } } })
guard(() => (q.has('join') ? joinPage() : q.has('me') ? mePage(q.get('me')) : app.show()))()
