import { $, h, api, toast, dialog, field, input, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const tone = { enrolled: 'good', offered: 'warn', waiting: '', withdrawn: 'bad', lapsed: 'bad' }
const dots = (c) => h('div', { class: 'seats', title: `${c.seats - c.left} of ${c.seats} taken` }, Array.from({ length: Math.min(c.seats, 30) }, (_, i) => h('i', { class: i < c.seats - c.left ? 'on' : '' })))

async function register(state, id) {
  const c = await api('/classes/' + id)
  const boss = state.me.role === 'owner'
  const again = async () => { d.close(); await state.show(); await register(state, id) }
  const post = (path, body) => guard(async () => { await api(path, 'POST', body ?? {}); await again() })
  const d = dialog(c.title, h('div', { class: 'stack' }, h('p', { class: 'muted' }, `${c.tutor} · from ${c.start} · ${c.sessions} sessions · ${cash(c.fee)}`),
    h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Student'), h('th', {}, 'State'), Array.from({ length: c.sessions }, (_, i) => h('th', {}, i + 1)), h('th', {}, 'Paid'), h('th', {}, ''))), h('tbody', {}, c.people.map((p) => h('tr', {}, h('td', {}, p.name, h('small', { class: 'muted' }, ' ' + p.email)), h('td', {}, badge(p.state === 'offered' ? 'held to ' + p.offer_until : p.state, tone[p.state])), Array.from({ length: c.sessions }, (_, i) => h('td', {}, p.state === 'enrolled' && h('input', { type: 'checkbox', checked: p.marks[i + 1] ? true : null, 'aria-label': `${p.name} session ${i + 1}`, onchange: guard(async (e) => { await api(`/enrolments/${p.id}/mark`, 'POST', { session: i + 1, present: e.target.checked }) }) }))), h('td', {}, p.state === 'enrolled' ? `${cash(p.paid)} / ${cash(p.fee)}` : ''), h('td', { class: 'row' }, boss && p.state === 'enrolled' && p.paid < !!p.fee && h('button', { onclick: guard(async () => { const v = prompt('Amount received', String((p.fee - p.paid) / 100)); if (!v) return; await api(`/enrolments/${p.id}/pay`, 'POST', { amount: toCents(v) }); await again() }) }, 'Pay'), h('button', { class: 'ghost', onclick: post(`/enrolments/${p.id}/withdraw`) }, 'Withdraw'))))))),
    form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Add student', async (v) => { const r = await api(`/classes/${id}/enrol`, 'POST', v); toast(r.state === 'enrolled' ? 'Enrolled' : 'Added to the waiting list'); await again() }),
    boss && form([field('Seats', input('seats', { type: 'number', value: c.seats, min: 1 }))], 'Change seats', async (v) => { await api('/classes/' + id, 'PATCH', { seats: Number(v.seats) }); await again() })))
}

const screens = {
  classes: { label: 'Classes', async render(state) {
    const rows = await api('/classes')
    const add = () => { const d = dialog('New class', form([field('Title', input('title', { required: true })), field('Tutor', input('tutor', { required: true })), h('div', { class: 'row' }, field('Starts', input('start', { type: 'date', required: true })), field('Sessions', input('sessions', { type: 'number', value: 6 })), field('Seats', input('seats', { type: 'number', value: 10 })), field('Fee', input('fee', { type: 'number', step: '0.01', required: true })))], 'Create', async (v) => { await api('/classes', 'POST', { ...v, sessions: Number(v.sessions), seats: Number(v.seats), fee: toCents(v.fee) }); d.close(); await state.show() })) }
    return [head('Classes', h('a', { href: '/?timetable', target: '_blank' }, 'Public timetable'), state.me.role === 'owner' && h('button', { class: 'primary', onclick: add }, 'New class')), h('div', { class: 'cards' }, rows.map((c) => h('button', { class: 'class-card', onclick: guard(() => register(state, c.id)) }, h('b', {}, c.title), h('small', { class: 'muted' }, `${c.tutor} · ${c.start}`), dots(c), h('span', {}, c.left ? `${c.left} places left` : 'Full'), c.waiting > 0 && badge(`${c.waiting} waiting`, 'warn'))))]
  } },
  money: { label: 'Fees', owner: true, async render() {
    const rows = await api('/money')
    return [head('Fees'), table(['Class', 'Due', 'Paid', 'Outstanding'], rows.map((r) => tr([r.title, cash(r.due), cash(r.paid), cash(r.due - r.paid)])), 'No enrolments yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'School'), form([field('Name', input('school', { value: state.data.school, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 })), field('Days a waiting-list offer is held', input('hold', { type: 'number', value: state.data.hold }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function timetable() {
  const t = await api('/public/classes')
  currency = t.currency
  const join = (c) => { const d = dialog(c.title, form([field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], c.left ? 'Take a place' : 'Join the waiting list', async (v) => { const r = await api('/public/classes/' + c.id, 'POST', v); d.close(); toast(r.state === 'enrolled' ? 'You are in. Check your email.' : 'You are on the waiting list.'); await timetable() })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, t.school), h('div', { class: 'cards' }, t.classes.map((c) => h('article', { class: 'card stack' }, h('h2', {}, c.title), h('p', { class: 'muted' }, `${c.tutor} · from ${c.start} · ${c.sessions} sessions`), dots(c), h('b', {}, cash(c.fee)), h('button', { class: 'primary', onclick: () => join(c) }, c.left ? `Join · ${c.left} left` : 'Waiting list'))))))
}
async function place(token) {
  const p = await api('/public/place/' + token)
  currency = p.currency
  const answer = (accept) => guard(async () => { if (!accept && !confirm('Give up this place?')) return; await api('/public/place/' + token, 'POST', { accept }); await place(token) })
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, p.school), h('h1', {}, p.class), h('p', {}, `${p.name} · starts ${p.start} with ${p.tutor}`), badge(p.state, tone[p.state]), p.state === 'offered' && h('p', {}, `This place is held for you until ${p.offerUntil}.`), p.owed > 0 && h('p', {}, `To pay: ${cash(p.owed)}`), h('div', { class: 'row' }, p.state === 'offered' && h('button', { class: 'primary', onclick: answer(true) }, 'Accept the place'), ['enrolled', 'offered', 'waiting'].includes(p.state) && h('button', { class: 'ghost', onclick: answer(false) }, 'I can’t come'))))
}

const q = new URLSearchParams(location.search)
const { show } = shell({ root, appName: 'Coursemint', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.school, ...s } } })
guard(() => (q.has('place') ? place(q.get('place')) : q.has('timetable') ? timetable() : show()))()
