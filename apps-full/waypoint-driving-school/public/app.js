import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, bars, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const area = (name, label) => h('textarea', { name, rows: 3, 'aria-label': label, required: true })
const road = () => h('div', { class: 'road', 'aria-hidden': 'true' }, h('i'), h('b', {}, h('u'), h('u')))
const LEVELS = ['not tried', 'introduced', 'with help', 'on your own', 'confident']
const meter = (s) => h('div', { class: 'skill' }, h('span', {}, s.skill), h('span', { class: 'pips', role: 'img', 'aria-label': LEVELS[s.level] }, [1, 2, 3, 4].map((n) => h('i', { class: n <= s.level ? 'on' : '' }))), h('small', {}, LEVELS[s.level]))

async function site() {
  const s = await api('/public/school')
  const said = h('p', { role: 'status' })
  swap(root, h('div', { class: 'site' },
    h('section', { class: 'giant' }, h('p', { class: 'eyebrow' }, s.school), h('h1', {}, 'Pass without dreading the next lesson'), h('p', {}, 'Patient instructors in dual control cars who write down what to practise after every lesson.'), h('a', { class: 'cta', href: '#join' }, 'Book a lesson'), road()),
    h('section', { id: 'lessons' }, h('h2', {}, 'Lessons'), h('ul', { class: 'rows' }, [['First lesson', money(s.lesson, s.currency)], ['Ten lesson block', money(s.block, s.currency)], ['Intensive week', 'ask us'], ['Motorway lesson', money(s.lesson, s.currency)], ['Night driving', money(s.lesson, s.currency)], ['Nervous driver', money(s.lesson, s.currency)], ['Mock test', money(s.lesson, s.currency)], ['Test day car', 'ask us']].map(([n, p]) => h('li', {}, h('strong', {}, n), h('span', {}, p))))),
    h('section', { id: 'how' }, h('h2', {}, 'The route'), h('ol', { class: 'steps' }, ['Assessment drive', 'Weekly lessons', 'Mock test before the real one'].map((x) => h('li', {}, x)))),
    h('section', { id: 'join', class: 'card' }, h('h2', {}, 'Get your lesson page'), form([field('Gearbox', select('gear', s.gears.map((g) => [g, g]))), field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Provisional licence number', input('licence', { required: true, minlength: 5 }))], 'Choose a time', async (v) => { const r = await api('/public/pupils', 'POST', v); if (r.token) location.href = `/?pupil=${r.token}`; else said.textContent = 'You already have a page. We have emailed you the link.' }), said),
    h('footer', {}, h('a', { href: '/?admin' }, 'Instructor sign-in'))))
}

async function pupilPage(token, given) {
  const p = given ?? await api('/public/pupil/' + token)
  const post = async (body) => pupilPage(token, await api('/public/pupil/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, p.school), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, p.name), badge(`${p.credit} lessons in hand`, p.credit ? 'good' : '')), h('p', {}, `With ${p.instructor}`), p.testdate && h('p', {}, `Test on ${day(p.testdate)}`), p.ready && badge('ready for your test', 'good')),
    h('div', { class: 'card' }, h('h2', {}, 'Your skills'), p.skills.map(meter)),
    h('div', { class: 'card' }, h('h2', {}, 'Lessons'), p.lessons.map((l) => h('div', { class: 'stack lesson' }, h('div', { class: 'row between' }, `${day(l.date)} ${l.hour}:00 · ${l.paid}`, l.state === 'booked' ? h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel? Under 48 hours the lesson is used.')) await post({ what: 'cancel', lesson: l.id }) }) }, 'Cancel') : badge(l.state === 'late' ? 'late cancel' : 'done', l.state === 'done' ? 'good' : 'bad')), l.practise && h('p', {}, `Practise: ${l.practise}`))), !p.lessons.length && h('p', { class: 'muted' }, 'None yet.')),
    h('div', { class: 'card' }, h('h2', {}, 'Book an hour'), form([field('Free times', select('slot', p.free.slice(0, 60).map((s) => [`${s.date}|${s.hour}`, `${day(s.date)} at ${s.hour}:00`])))], 'Book', (v) => { const [date, hour] = v.slot.split('|'); return post({ what: 'book', date, hour: Number(hour) }) }))))
}

const admin = () => shell({ root, appName: 'Waypoint Driving School', screens: {
  diary: { label: 'Diary', async render(state) {
    const d = await api('/diary')
    return [head('Diary'), d.lessons.map((l) => { const p = d.pupils.find((x) => x.id === l.pid); return h('details', { class: 'card', open: state.open === l.id, ontoggle: (e) => { if (e.target.open) state.open = l.id } }, h('summary', {}, `${day(l.date)} ${l.hour}:00 · ${l.pupil} · ${l.instructor} `, badge(l.paid, l.paid === 'block' ? 'good' : 'warn')), h('p', { class: 'muted' }, l.phone), l.date <= d.today ? form([field('What to practise', area('practise', 'What to practise')), p.skills.map((s) => field(s.skill, select(`s:${s.skill}`, LEVELS.map((n, i) => [String(i), n]), String(s.level))))], 'Lesson done', async (v) => { const skills = Object.fromEntries(Object.entries(v).filter(([k]) => k.startsWith('s:')).map(([k, x]) => [k.slice(2), Number(x)])); await api(`/lessons/${l.id}`, 'POST', { practise: v.practise, skills }); await state.show() }) : h('p', { class: 'muted' }, 'Coming up.')) }), !d.lessons.length && h('p', { class: 'muted' }, 'Nothing booked.')]
  } },
  pupils: { label: 'Pupils', async render(state) {
    const d = await api('/diary')
    const post = async (p, body) => { await api(`/pupils/${p.id}`, 'POST', body); await state.show() }
    return [head('Pupils'), d.pupils.map((p) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${p.name} · ${p.gear} · ${p.licence}`), h('span', { class: 'row' }, badge(`${p.credit} left`), p.ready ? badge('ready', 'good') : null)), h('p', { class: 'muted' }, `${p.email} · ${p.phone}${p.testdate ? ` · test ${day(p.testdate)}` : ''}`), bars(p.skills.filter((s) => s.level > 0).map((s) => [s.skill, s.level])), h('div', { class: 'row' }, h('button', { onclick: guard(async () => { if (confirm(`Sell ${p.name} a ten lesson block?`)) await post(p, { what: 'block' }) }) }, 'Sold a block')), p.ready && form([field('Test date', input('date', { type: 'date', required: true }))], 'Save test date', (v) => post(p, { what: 'test', ...v })))), !d.pupils.length && h('p', { class: 'muted' }, 'No pupils yet.')]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('pupil')) guard(() => pupilPage(q.get('pupil')))()
else guard(site)()
