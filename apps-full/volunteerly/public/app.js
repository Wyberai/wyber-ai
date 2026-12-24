import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, adminCards, shell } from '/ui.js'

const root = $('#root')
const today = () => new Date().toLocaleDateString('en-CA')
const nice = (d) => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
const byDate = (rows) => [...new Set(rows.map((r) => r.date))].map((d) => [d, rows.filter((r) => r.date === d)])
const seats = (s) => h('span', { class: 'seats', 'aria-label': `${s.filled} of ${s.needed} filled` }, Array.from({ length: s.needed }, (_, i) => h('i', { class: i < s.filled ? 'on' : '' })))

async function open(state, s) {
  const vols = (await api('/volunteers')).filter((v) => v.active && !s.people.some((p) => p.id === v.id))
  const act = async (what, body) => { await api(`/slots/${s.id}/${what}`, 'POST', body); d.close(); await state.show() }
  const d = dialog(`${s.role} · ${s.start}`, h('div', { class: 'stack' }, h('p', {}, `${s.event}, ${nice(s.date)}, ${s.start}–${s.end}${s.skill ? ' · needs ' + s.skill : ''}`),
    table(['Name', 'Status', ''], s.people.map((p) => tr([p.name, badge(p.state, p.state === 'attended' ? 'good' : p.state === 'missed' ? 'bad' : ''), h('span', { class: 'row' }, s.date <= today() ? [h('button', { onclick: guard(() => act('mark', { volunteerId: p.id, state: 'attended' })) }, 'Came'), h('button', { onclick: guard(() => act('mark', { volunteerId: p.id, state: 'missed' })) }, 'Missed')] : h('button', { onclick: guard(() => act('cancel', { volunteerId: p.id })) }, 'Remove'))])), 'Nobody yet.'),
    s.gap > 0 && s.date >= today() && vols.length > 0 && form([field('Add someone', select('volunteerId', vols.map((v) => [v.id, v.name]), vols[0].id))], 'Book them', (v) => act('book', v))))
}

const screens = {
  rota: { label: 'Rota', async render(state) {
    const rows = await api('/slots')
    const add = () => { const d = dialog('New shift', form([field('Event', input('event', { required: true })), field('Role', input('role', { required: true })), h('div', { class: 'row' }, field('Date', input('date', { type: 'date', value: today() })), field('From', input('start', { type: 'time', value: '10:00' })), field('To', input('end', { type: 'time', value: '13:00' }))), h('div', { class: 'row' }, field('People needed', input('needed', { type: 'number', value: 3, min: 1 })), field('Repeat for weeks', input('weeks', { type: 'number', value: 1, min: 1 }))), field('Skill required, optional', input('skill'))], 'Add', async (v) => { await api('/slots', 'POST', { ...v, needed: Number(v.needed), weeks: Number(v.weeks) }); d.close(); await state.show() })) }
    const gaps = rows.filter((r) => r.date >= today()).reduce((n, r) => n + r.gap, 0)
    return [head('Rota', h('span', {}, `${gaps} places to fill`), h('button', { onclick: guard(async () => { const r = await api('/remind', 'POST', {}); toast(`${r.sent} reminder(s) queued`) }) }, 'Remind tomorrow’s'), h('button', { class: 'primary', onclick: add }, 'New shift')), byDate(rows).map(([d, list]) => h('section', {}, h('h3', { class: d < today() ? 'muted' : '' }, nice(d)), h('div', { class: 'shifts' }, list.map((s) => h('button', { class: 'shift' + (s.gap && s.date >= today() ? ' short' : ''), onclick: guard(() => open(state, s)) }, h('b', {}, s.role), h('small', {}, `${s.start}–${s.end} · ${s.event}`), seats(s), h('small', {}, s.people.map((p) => p.name.split(' ')[0]).join(', ') || 'nobody yet')))))), !rows.length && h('p', { class: 'muted' }, 'Add your first shift.')]
  } },
  people: { label: 'Volunteers', async render(state) {
    const rows = await api('/volunteers')
    return [head('Volunteers', h('a', { href: '/?join', target: '_blank' }, 'Sign-up page')), table(['Name', 'Skills', 'Shifts', 'Hours', 'Missed', ''], rows.map((v) => tr([v.name, v.skills, v.shifts, v.hours, v.missed, h('span', { class: 'row' }, h('a', { href: '/?me=' + v.token, target: '_blank' }, 'Their page'), h('button', { onclick: guard(async () => { const skills = prompt(`Skills for ${v.name}, comma separated`, v.skills); if (skills != null) { await api('/volunteers/' + v.id, 'PATCH', { skills }); await state.show() } }) }, 'Skills'), h('button', { onclick: guard(async () => { await api('/volunteers/' + v.id, 'PATCH', { active: !v.active }); await state.show() }) }, v.active ? 'Pause' : 'Restore'))])), 'No volunteers yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Skills', input('skills')))], 'Add volunteer', async (v) => { await api('/volunteers', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Charity'), form([field('Name', input('charity', { value: state.data.charity, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function joinPage() {
  swap(root, h('div', { class: 'page card stack' }, h('h1', {}, 'Lend a hand'), h('p', {}, 'Leave your details and we will email you your own page for choosing shifts.'), form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Send me my link', async (v) => { await api('/public/join', 'POST', v); swap(root, h('div', { class: 'page card' }, h('h1', {}, 'Check your email'), h('p', {}, 'Your link is on its way.'))) })))
}
async function mePage(token, given) {
  const m = given ?? await api('/public/me/' + token)
  const set = (s, cancel) => guard(async () => { await mePage(token, await api('/public/me/' + token, 'POST', { slot: s.id, cancel })); toast(cancel ? 'Cancelled. Thank you for telling us.' : 'You are down for it') })
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, m.charity), h('h1', {}, `Hello, ${m.name.split(' ')[0]}`), h('p', {}, `${m.hours} hours given so far. Thank you.`), byDate(m.shifts).map(([d, list]) => h('section', {}, h('h3', {}, nice(d)), list.map((s) => h('article', { class: 'card row spread' }, h('div', {}, h('b', {}, s.role), h('small', { class: 'muted' }, ` ${s.start}–${s.end} · ${s.event}${s.skill ? ' · needs ' + s.skill : ''}`)), s.booked ? h('span', { class: 'row' }, badge('you’re in', 'good'), h('button', { onclick: set(s, true) }, 'Can’t make it')) : s.can ? h('button', { class: 'primary', onclick: set(s, false) }, 'I’ll do it') : h('small', {}, 'needs a skill'))))), !m.shifts.length && h('p', {}, 'No shifts need people just now.')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Volunteerly', screens, load: async () => { const s = await api('/settings'); return { title: s.charity, ...s } } })
guard(() => (q.has('me') ? mePage(q.get('me')) : q.has('join') ? joinPage() : app.show()))()
