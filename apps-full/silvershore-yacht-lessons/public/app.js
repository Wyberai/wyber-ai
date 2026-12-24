import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const berths = (left) => h('span', { class: 'berths', role: 'img', 'aria-label': `${left} of 4 berths free` }, [0, 1, 2, 3].map((i) => h('i', { class: i < 4 - left ? 'taken' : '' })))

async function site() {
  const s = await api('/public/school')
  const join = h('div', { 'aria-live': 'polite' })
  const take = (c) => { swap(join, h('div', { class: 'card stack' }, h('h3', {}, `${c.kind}, ${day(c.start)}`), form([field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Emergency contact and number', input('kin', { required: true })), field('Anything medical we should know', input('medical')), h('label', { class: 'row' }, input('swim', { type: 'checkbox' }), 'I can swim 50 metres in a lifejacket'), field('Email', input('email', { type: 'email', required: true }))], 'Join the course', async (v) => { const r = await api('/public/students', 'POST', { ...v, swim: !!v.swim, course: c.id }); location.href = `/?log=${r.token}` }))); join.scrollIntoView({ behavior: 'smooth' }) }
  const boat = h('div', { class: 'sea', 'aria-hidden': 'true' })
  boat.innerHTML = '<svg viewBox="0 0 240 200"><g class="boat"><path d="M118 18V140H52Z" class="sail"/><path d="M128 40V140H186Z" class="jib"/><path d="M40 146H200L174 176H70Z" class="hull"/></g><path class="wave" d="M-40 178q20-12 40 0t40 0 40 0 40 0 40 0 40 0 40 0"/></svg>'
  swap(root, h('div', { class: 'site' },
    h('main', {},
      h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'Learn the ropes, then the tides'), h('p', {}, 'A sailing school with four students a boat and instructors who let you make the small mistakes.'), h('a', { class: 'cta', href: '#dates' }, 'Join a course')), boat),
      h('section', { id: 'dates' }, h('h2', {}, 'Next tides'), h('ul', { class: 'rows' }, s.courses.map((c) => h('li', {}, h('time', {}, day(c.start)), h('div', {}, h('strong', {}, c.kind), h('p', {}, `${c.days} day${c.days > 1 ? 's' : ''} on ${c.boat} · £${c.pounds}${c.note ? ` · ${c.note}` : ''}`)), berths(c.left), h('button', { disabled: !c.left, 'aria-label': `Join ${c.kind}`, onclick: () => take(c) }, c.left ? 'Join' : 'Full')))), join),
      h('section', { id: 'courses' }, h('h2', {}, 'All courses'), h('ul', { class: 'plain' }, s.kinds.map((k) => h('li', {}, h('span', {}, k.name), h('b', {}, `${k.days}d · £${k.pounds}`))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Shore briefing', 'Days on the water', 'Certificate logbook'].map((x) => h('li', {}, x)))),
      h('footer', {}, h('a', { href: '/?admin' }, 'Instructor sign-in'))),
    h('nav', { class: 'dock', 'aria-label': 'Sections' }, h('strong', {}, s.school), h('a', { href: '#dates' }, 'Dates'), h('a', { href: '#courses' }, 'Courses'), h('a', { href: '#how' }, 'How'))))
}

async function logPage(token, given) {
  const s = given ?? await api('/public/log/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, s.school), h('div', { class: 'card stack' }, h('h2', {}, `${s.name}'s logbook`), h('div', { class: 'tally' }, [['days', 'days'], ['miles', 'miles'], ['night', 'night hours']].map(([k, l]) => h('div', {}, h('b', {}, String(s.totals[k])), h('span', {}, l)))), s.entries.map((e) => h('p', {}, `${day(e.date)} · ${e.note} · ${e.miles} miles · signed ${e.signed}`))),
    h('div', { class: 'card stack' }, h('h2', {}, 'Your courses'), s.places.map((p) => h('div', { class: 'row between' }, `${day(p.start)} · ${p.kind} on ${p.boat}`, badge(p.passed === 1 ? 'passed' : p.passed === 0 ? 'attended' : p.paid ? 'paid' : `£${p.pounds} to pay`, p.passed === 1 || p.paid ? 'good' : 'warn'))), s.places.filter((p) => p.note && p.state === 'open').map((p) => h('p', { class: 'muted' }, p.note))),
    s.courses.length > 0 && h('div', { class: 'card stack' }, h('h2', {}, 'Next step'), s.courses.map((c) => h('div', { class: 'row between' }, h('span', {}, `${day(c.start)} · ${c.kind}`, c.needs.length > 0 && h('small', {}, ` needs ${c.needs.join(' and ')}`)), h('button', { disabled: c.needs.length > 0, 'aria-label': `Book ${c.kind}`, onclick: guard(async () => logPage(token, await api('/public/log/' + token, 'POST', { course: c.id }))) }, 'Book')))), h('p', { class: 'muted' }, `Ring ${s.phone}`)))
}

function card(c, state, d) {
  const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
  const ticks = c.people.map((p) => [p, h('input', { type: 'checkbox', checked: true })])
  return h('details', { class: 'card', open: state.open === c.id, ontoggle: (e) => { if (e.target.open) state.open = c.id } }, h('summary', {}, `${day(c.start)} · ${c.kind} · ${c.boat} `, badge(`${c.people.length} of 4`, c.people.length ? 'good' : 'warn')), c.note && h('p', { class: 'muted' }, c.note),
    c.people.map((p) => h('div', { class: 'person' }, h('p', {}, `${p.name} · ${p.phone} · emergency ${p.kin}${p.medical ? ` · medical: ${p.medical}` : ''}`), h('div', { class: 'row' }, !p.paid && h('button', { onclick: guard(() => post(`/places/${p.id}`, { what: 'paid' })) }, `Paid: ${p.name}`), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Take ${p.name} off?`)) await post(`/places/${p.id}`, { what: 'remove' }) }) }, `Remove ${p.name}`)))),
    form([h('div', { class: 'row' }, field('New date', input('start', { type: 'date', min: d.today, required: true })), field('Why', input('why', { value: 'Forecast too strong', required: true })))], 'Move for weather', (v) => post(`/courses/${c.id}`, { what: 'weather', ...v })),
    c.people.length > 0 && c.start <= d.today && form([h('div', { class: 'row' }, field('Miles sailed', input('miles', { type: 'number', min: 0, required: true })), field('Night hours', input('night', { type: 'number', value: 0 }))), field('Logbook note', input('note')), ticks.map(([p, box]) => h('label', { class: 'row' }, box, `${p.name} passed`))], 'Sign logbooks', (v) => post(`/courses/${c.id}`, { what: 'complete', ...v, passed: ticks.filter(([, b]) => b.checked).map(([p]) => p.id) })))
}

const admin = () => shell({ root, appName: 'Silvershore Yacht Lessons', screens: {
  courses: { label: 'Courses', async render(state) { const d = await api('/harbour'); return [head('Courses'), d.courses.map((c) => card(c, state, d)), h('div', { class: 'card' }, h('h2', {}, 'Add a course'), form([h('div', { class: 'row' }, field('Course', select('kind', d.kinds.map((k) => [k, k]))), field('Boat', select('boat', d.boats.map((b) => [b, b]))), field('Start', input('start', { type: 'date', min: d.today, required: true })))], 'Add', async (v) => { await api('/courses', 'POST', v); await state.show() }))] } },
  students: { label: 'Students', async render() { const d = await api('/harbour'); return [head('Students'), d.students.map((s) => h('div', { class: 'card row between' }, `${s.name} · ${s.email}`, badge(`${s.totals.days} days, ${s.totals.miles} miles`))), !d.students.length && h('p', { class: 'muted' }, 'No students yet.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('log')) guard(() => logPage(q.get('log')))()
else guard(site)()
