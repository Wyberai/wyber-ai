import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', from = new Date().toLocaleDateString('en-CA')
const cash = (c) => money(c, currency)
const tone = { booked: '', taught: 'warn', noted: 'good', missed: 'bad', cancelled: '', 'late cancel': 'bad' }
const iso = (d) => d.toLocaleDateString('en-CA')
const plus = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d) }

function open(state, l) {
  const post = (what, body) => guard(async () => { const r = await api(`/lessons/${l.id}/${what}`, 'POST', body ?? {}); if (r.charged) toast('Late cancellation charged'); d.close(); await state.show() })
  const past = l.date <= iso(new Date())
  const d = dialog(`${l.student} · ${l.date} ${l.time}`, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(l.state, tone[l.state]), h('span', {}, `${l.minutes} minutes`)),
    past && ['booked', 'taught', 'noted'].includes(l.state) && form([field('Notes for the family', h('textarea', { name: 'notes', rows: 4 }, l.notes ?? '')), field('Homework', input('homework', { value: l.homework ?? '' })), field('Private note, staff only', input('private', { value: l.private ?? '' }))], 'Save lesson', async (v) => { await api(`/lessons/${l.id}/finish`, 'POST', v); d.close(); await state.show() }),
    l.state === 'booked' && h('div', { class: 'row' }, past && h('button', { onclick: post('missed') }, 'Did not turn up'), h('button', { class: 'ghost', onclick: post('cancel', { byFamily: true }) }, 'Family cancelled'), h('button', { class: 'ghost', onclick: post('cancel', { byFamily: false }) }, 'We cancelled'))))
}

const screens = {
  week: { label: 'Week', async render(state) {
    const [w, students] = await Promise.all([api('/week?from=' + from), api('/students')])
    const book = () => { const active = students.filter((s) => s.active); if (!active.length) return toast('Add a student first', true); const d = dialog('Book lessons', form([field('Student', select('studentId', active.map((s) => [s.id, `${s.name} · ${s.subject}`]), active[0].id)), h('div', { class: 'row' }, field('First date', input('date', { type: 'date', value: from, required: true })), field('Time', input('time', { type: 'time', value: '16:00', required: true })), field('Minutes', input('minutes', { type: 'number', value: 60 }))), field('Weeks in a row', input('weeks', { type: 'number', value: 1, min: 1, max: 26 })), state.me.role === 'owner' && field('Tutor', select('tutorId', state.data.people.map((p) => [p.id, p.name]), state.me.id))].filter(Boolean), 'Book', async (v) => { const r = await api('/lessons', 'POST', { ...v, minutes: Number(v.minutes), weeks: Number(v.weeks) }); toast(`${r.booked} booked`); d.close(); await state.show() })) }
    const move = (n) => () => { from = plus(from, n); state.show() }
    return [head('Week', h('button', { onclick: move(-7), 'aria-label': 'Previous week' }, '‹'), h('button', { onclick: move(7), 'aria-label': 'Next week' }, '›'), h('button', { class: 'primary', onclick: book }, 'Book lessons')),
      w.toWrite.length > 0 && h('div', { class: 'card nudge' }, h('b', {}, `${w.toWrite.length} lesson(s) need writing up: `), w.toWrite.slice(0, 8).map((x) => h('button', { onclick: guard(async () => { const full = (await api('/week?from=' + x.date)).lessons.find((l) => l.id === x.id); open(state, full) }) }, `${x.student} ${x.date.slice(5)}`))),
      h('div', { class: 'week' }, Array.from({ length: 7 }, (_, i) => plus(from, i)).map((date) => h('section', {}, h('h3', {}, new Date(date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })), w.lessons.filter((l) => l.date === date).map((l) => h('button', { class: 'lesson ' + l.state.replace(' ', '-'), onclick: () => open(state, l) }, h('b', {}, l.time), h('span', {}, l.student), h('small', {}, l.subject + (state.me.role === 'owner' && state.data.people.length > 1 ? ' · ' + l.tutor : '')))))))]
  } },
  students: { label: 'Students', async render(state) {
    const rows = await api('/students')
    const boss = state.me.role === 'owner'
    const openStudent = (s) => guard(async () => {
      const x = await api('/students/' + s.id)
      const again = async () => { d.close(); await state.show(); await openStudent(s)() }
      const d = dialog(x.name, h('div', { class: 'stack' }, h('p', {}, `${x.parent} · ${x.email} · ${x.subject} · ${cash(x.rate)} an hour`), h('p', {}, h('b', {}, x.balance > 0 ? `Owes ${cash(x.balance)}` : x.balance < 0 ? `${cash(-x.balance)} in credit` : 'Paid up')), h('a', { href: '/?family=' + x.token, target: '_blank' }, 'Family page'),
        form([h('div', { class: 'row' }, field('Amount', input('amount', { type: 'number', step: '0.01', value: Math.max(0, x.balance) / 100 })), field('Method', select('method', ['bank', 'cash', 'card'].map((m) => [m, m]), 'bank')))], 'Record payment', async (v) => { await api(`/students/${s.id}/pay`, 'POST', { amount: toCents(v.amount), method: v.method }); await again() }),
        h('button', { class: 'ghost', onclick: guard(async () => { if (x.active && !confirm('Stop lessons? Future bookings are cancelled.')) return; await api(`/students/${s.id}/active`, 'POST', { on: !x.active }); await again() }) }, x.active ? 'Stop lessons' : 'Start again'),
        h('h3', {}, 'Statement'), table(['Date', 'What', 'Charge'], x.lessons.map((l) => tr([l.date, l.state, cash(l.charge)])), ''), table(['Paid on', 'Method', 'Amount'], x.payments.map((p) => tr([p.date, p.method, cash(p.amount)])), 'No payments yet.')))
    })
    const add = () => { const d = dialog('New student', form([field('Student', input('name', { required: true })), field('Parent or carer', input('parent', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Subject', input('subject', { required: true })), field('Hourly rate', input('rate', { type: 'number', step: '0.01', required: true }))], 'Add', async (v) => { await api('/students', 'POST', { ...v, rate: toCents(v.rate) }); d.close(); await state.show() })) }
    return [head('Students', boss && h('button', { class: 'primary', onclick: add }, 'New student')), table(['Student', 'Subject', 'Parent', 'Next lesson', boss ? 'Balance' : ''], rows.map((s) => tr([s.name + (s.active ? '' : ' (stopped)'), s.subject, s.parent, s.next ? `${s.next.date} ${s.next.time}` : '—', boss ? badge(cash(s.balance), s.balance > 0 ? 'warn' : 'good') : ''], boss ? openStudent(s) : undefined)), 'No students yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Business'), form([field('Name', input('business', { value: state.data.business, required: true })), field('Hours of notice to cancel free', input('notice', { type: 'number', value: state.data.notice })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function familyPage(token) {
  const f = await api('/public/family/' + token)
  currency = f.currency
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, f.business), h('h1', {}, `${f.name} · ${f.subject}`), h('p', {}, f.balance > 0 ? `To pay: ${cash(f.balance)}` : f.balance < 0 ? `In credit: ${cash(-f.balance)}` : 'Nothing to pay.'),
    h('h2', {}, 'Coming up'), h('p', { class: 'muted' }, `Cancelling with less than ${f.notice} hours’ notice is charged.`), table(['Date', 'Time', ''], f.upcoming.map((l) => tr([l.date, l.time, h('button', { onclick: guard(async () => { if (!confirm(`Cancel the lesson on ${l.date}?`)) return; await api('/public/family/' + token, 'POST', { lesson: l.id }); await familyPage(token) }) }, 'Cancel')])), 'Nothing booked.'),
    h('h2', {}, 'Recent lessons'), f.past.map((l) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('b', {}, l.date), badge(l.state, tone[l.state])), l.notes && h('p', {}, l.notes), l.homework && h('p', {}, h('b', {}, 'Homework: '), l.homework)))))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Tutorloop', screens, load: async () => { const [s, people] = await Promise.all([api('/settings'), api('/people').catch(() => [])]); currency = s.currency; return { title: s.business, ...s, people } } })
guard(() => (q.has('family') ? familyPage(q.get('family')) : app.show()))()
