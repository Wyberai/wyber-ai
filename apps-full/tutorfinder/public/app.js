import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const LEVELS = ['primary', 'secondary', 'exam year', 'adult']
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const opts = (l) => l.map((v) => [v, v])
const tone = { 'taking students': 'good', 'few slots': 'warn', full: 'bad', trial: 'warn', regular: 'good', ended: '' }
const dots = (n) => h('span', { class: 'dots' }, [1, 2, 3, 4, 5].map((i) => h('i', { class: i <= n ? 'on' : '' })))
const notes = (lessons) => lessons.map((l) => h('div', { class: 'note stack' }, h('div', { class: 'row' }, h('b', {}, l.date), dots(l.score), h('small', {}, `${l.minutes} min`)), h('p', {}, l.note)))

async function findPage(q = {}) {
  const d = await api('/public/match?' + new URLSearchParams(q))
  const ask = (t) => () => { const x = dialog(`Trial with ${t.name}`, form([h('p', {}, 'The first lesson is half price.'), h('div', { class: 'row' }, field("Child's name", input('child', { required: true })), field('Day', select('day', opts(t.days), t.days.includes(q.day) ? q.day : t.days[0]))), h('div', { class: 'row' }, field('Your name', input('parent', { required: true })), field('Email', input('email', { type: 'email', required: true }))), field('What would help most?', input('goal'))], 'Request trial', async (v) => { const r = await api('/public/request', 'POST', { ...v, tutor: t.id, subject: q.subject, level: q.level }); x.close(); location.search = '?family=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, d.agency), h('p', { class: 'chalk' }, 'Tell us once. See who fits, and why.'), h('div', { class: 'card' }, d.subjects.length ? form([h('div', { class: 'row' }, field('Subject', select('subject', opts(d.subjects), q.subject ?? d.subjects[0])), field('Level', select('level', opts(LEVELS), q.level ?? 'secondary')), field('Best day', select('day', [['', 'any'], ...opts(DAYS)], q.day ?? '')))], 'Find a tutor', (v) => findPage({ subject: v.subject, level: v.level, day: v.day })) : h('p', {}, 'Tutors are joining.')), q.subject && h('div', { class: 'matches' }, d.matches.map((t, i) => h('article', { class: 'card stack', style: `--i:${i}` }, i === 0 && badge('best match', 'good'), h('h2', {}, t.name), h('p', {}, t.about), h('ul', {}, t.why.map((w) => h('li', {}, w))), h('div', { class: 'row' }, h('b', {}, `${money(t.rate, d.currency)} an hour`), badge(t.stage, tone[t.stage])), h('button', { class: 'primary', onclick: ask(t) }, 'Ask for a trial'))), !d.matches.length && h('p', {}, 'Nobody free for that yet. Try another day or level.'))))
}
const logForm = (today, send) => form([h('div', { class: 'row' }, field('Date', input('date', { type: 'date', value: today, max: today })), field('Minutes', input('minutes', { type: 'number', value: 60 })), field('How it went, 1 to 5', input('score', { type: 'number', value: 4, min: 1, max: 5 }))), field('What did you cover?', input('note', { required: true }))], 'Log lesson', (v) => send({ ...v, minutes: Number(v.minutes), score: Number(v.score) }))
async function tutorPage(token, given) {
  const d = given ?? await api('/public/tutor/' + token)
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, d.name), d.pupils.map((p) => h('div', { class: 'card stack' }, h('h2', {}, `${p.child} · ${p.subject}`), h('small', {}, `${p.level}, ${p.day}. ${p.goal}`), logForm(d.today, async (v) => tutorPage(token, await api('/public/tutor/' + token, 'POST', { ...v, pupil: p.id }))), notes(p.lessons))), !d.pupils.length && h('p', {}, 'No pupils yet.')))
}
async function familyPage(token, given) {
  const f = given ?? await api('/public/family/' + token)
  const set = (state) => guard(async () => familyPage(token, await api('/public/family/' + token, 'POST', { state })))
  swap(root, h('div', { class: 'page stack' }, h('p', {}, f.agency), h('h1', {}, `${f.child}, ${f.subject}`), h('p', {}, `With ${f.tutor} on ${f.day}. ${f.goal}`), h('div', { class: 'row' }, badge(f.state, tone[f.state]), f.state === 'trial' && f.lessons.length > 0 && h('button', { class: 'primary', onclick: set('regular') }, 'Carry on weekly'), f.state !== 'ended' && h('button', { onclick: set('ended') }, 'Stop lessons')), notes(f.lessons), !f.lessons.length && h('p', {}, 'Notes appear after the first lesson.')))
}

const screens = {
  pupils: { label: 'Pupils', async render(state) {
    const d = await api('/agency')
    const log = (p) => () => { const x = dialog(`${p.child}, ${p.tutor_name}`, h('div', { class: 'stack' }, logForm(d.today, async (v) => { await api(`/pupils/${p.id}/lessons`, 'POST', v); x.close(); await state.show() }), notes(p.lessons))) }
    return [head('Pupils', h('a', { href: '/?find', target: '_blank' }, 'Family page')), table(['Pupil', 'Family', 'Subject', 'Tutor', 'Day', 'Lessons', 'State', ''], d.pupils.map((p) => tr([p.child, `${p.parent}, ${p.email}`, `${p.subject}, ${p.level}`, p.tutor_name, p.day, p.lessons.length, badge(p.state, tone[p.state]), p.state === 'ended' ? '' : h('div', { class: 'row' }, h('button', { class: 'primary', onclick: log(p) }, 'Lesson'), h('button', { onclick: guard(async () => { await api(`/pupils/${p.id}/state`, 'POST', { state: 'ended' }); await state.show() }) }, 'End'))])), 'No requests yet.')]
  } },
  tutors: { label: 'Tutors', async render(state) {
    const d = await api('/agency')
    const boss = state.me.role === 'owner'
    return [head('Tutors'), table(['Name', 'Teaches', 'Days', 'Price', 'Places', 'Check', ''], d.tutors.map((t) => tr([t.name, `${t.subjects.join(', ')} (${t.levels.join(', ')})`, t.days.join(' '), money(t.rate, d.currency), badge(`${t.free} of ${t.places} free`, tone[t.stage]), t.checked ?? badge('not checked: hidden', 'bad'), h('div', { class: 'row' }, boss && !t.checked && h('button', { class: 'primary', onclick: guard(async () => { const ref = prompt('Background check reference'); if (ref) { await api(`/tutors/${t.id}/check`, 'POST', { ref }); await state.show() } }) }, 'Record check'), h('a', { href: '/?tutor=' + t.link, target: '_blank' }, 'Their page'))])), 'No tutors yet.'), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Places', input('places', { type: 'number', value: 6 }))), h('div', { class: 'row' }, field('Subjects', input('subjects', { required: true, placeholder: 'Maths, Physics' })), field('Levels', input('levels', { value: 'secondary, exam year' })), field('Days', input('days', { value: 'Mon, Wed' }))), h('div', { class: 'row' }, field('Price an hour', input('rate', { type: 'number', step: '0.01', required: true })), field('Pay an hour', input('pay', { type: 'number', step: '0.01', required: true })), field('Online', select('online', [['1', 'Yes'], ['', 'No']], '1'))), field('About', input('about'))], 'Add or update tutor', async (v) => { await api('/tutors', 'POST', { ...v, places: Number(v.places), rate: toCents(v.rate), pay: toCents(v.pay), online: !!v.online }); await state.show() }))]
  } },
  money: { label: 'Money', owner: true, async render(state) {
    const m = await api('/money')
    const post = (path) => guard(async () => { await api(path, 'POST', {}); await state.show() })
    return [head('Money'), h('h2', {}, 'Fees owed'), table(['Date', 'Pupil', 'Family', 'Fee', ''], m.owing.map((l) => tr([l.date, l.child, `${l.parent}, ${l.email}`, money(l.charge, m.currency), h('button', { onclick: post(`/lessons/${l.id}/paid`) }, 'Paid')])), 'Nothing owed.'), h('h2', {}, 'Tutor pay due'), table(['Tutor', 'Lessons', 'Due', ''], m.payroll.map((p) => tr([p.name, p.lessons, money(p.due, m.currency), h('button', { class: 'primary', onclick: post('/payroll/' + p.id) }, 'Paid them')])), 'Nothing due.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Agency'), form([field('Name', input('agency', { value: s.agency, required: true })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Tutorfinder', screens, load: async () => { const s = await api('/settings'); return { title: s.agency, ...s } } })
guard(() => (q.has('find') ? findPage() : q.has('tutor') ? tutorPage(q.get('tutor')) : q.has('family') ? familyPage(q.get('family')) : app.show()))()
