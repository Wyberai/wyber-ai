import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
const timetableView = (shows) => h('ul', { class: 'shows' }, shows.map((s) => h('li', { class: 'row between' }, h('span', {}, h('strong', {}, s.time), ` ${s.classes.join(', ')}`), badge(`${s.seats} seats`, 'good'))))
const sky = () => { const d = h('div', { class: 'dome', 'aria-hidden': 'true' }); d.append(...Array.from({ length: 26 }, (_, i) => h('i', { style: `left:${(i * 37) % 92 + 4}%;top:${(i * 23) % 80 + 10}%;--i:${i}` })), h('b')); return d }

async function site() {
  const s = await api('/public/company')
  const extras = Object.keys(s.extras).map((e) => [e, h('input', { type: 'checkbox' })])
  const figure = h('p', { class: 'figure', 'aria-live': 'polite' })
  const preview = h('div', {})
  const booking = form([h('div', { class: 'row' }, field('Date', input('date', { type: 'date', min: s.today, required: true })), field('Show', select('show', s.shows.map((x) => [x.name, `${x.name} (${x.stage})`])))), field('Classes, one a line: name, number', h('textarea', { name: 'classes', rows: 4, required: true, placeholder: 'Year 3, 28' })), field('Miles from us', input('miles', { type: 'number', min: 0, max: 120, required: true })), h('div', { class: 'row' }, extras.map(([e, box]) => h('label', { class: 'row' }, box, `${e} (${money(s.extras[e], s.currency)})`))), h('p', {}, `Your hall, in metres. The dome needs ${s.dome.width} × ${s.dome.length} and ${s.dome.height} high.`), h('div', { class: 'row' }, field('Width', input('width', { type: 'number', step: '0.1', required: true })), field('Length', input('length', { type: 'number', step: '0.1', required: true })), field('Height', input('height', { type: 'number', step: '0.1', required: true }))), field('School or venue', input('school', { required: true })), field('Your name', input('name', { required: true })), field('Postcode', input('postcode', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true })), figure, preview], 'Hold the date', async (v) => { const r = await api('/public/visits', 'POST', { ...v, extras: extras.filter(([, b]) => b.checked).map(([e]) => e) }); location.href = `/?visit=${r.token}` })
  booking.addEventListener('change', async () => { const v = Object.fromEntries(new FormData(booking)); if (!v.classes || v.miles === '') return; try { const p = await api('/public/price', 'POST', { ...v, extras: extras.filter(([, b]) => b.checked).map(([e]) => e) }); const f = v.date ? await api('/public/free?date=' + v.date) : null; figure.textContent = `${money(p.total, s.currency)} for ${p.shows.length} show${p.shows.length > 1 ? 's' : ''}${f && !f.free ? ' · that date is taken' : ''}`; swap(preview, timetableView(p.shows)) } catch (e) { figure.textContent = e.message; swap(preview) } })
  const names = s.shows.map((x) => x.name)
  swap(root, h('div', { class: 'site' },
    h('main', {},
      h('section', { class: 'hero' }, h('div', {}, h('h1', {}, 'The night sky in your school hall'), h('p', {}, 'An inflatable dome and an astronomer who takes every question, especially the odd ones.'), h('a', { class: 'cta', href: '#book' }, 'Book a visit')), h('div', { class: 'mosaic' }, sky(), h('span', {}, 'Thirty a show'), h('span', {}, 'Six shows a day'), h('span', {}, 'Every question'))),
      h('section', { id: 'shows' }, h('h2', {}, 'Shows'), h('div', { class: 'marquee' }, h('ul', {}, [...names, ...names].map((n, i) => h('li', { 'aria-hidden': String(i >= names.length) }, h('strong', {}, n), h('span', {}, s.shows.find((x) => x.name === n).stage)))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Pick a date', 'We inflate the dome', 'Thirty under the stars'].map((x) => h('li', {}, x)))),
      h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Pick a date'), booking),
      h('footer', {}, h('a', { href: '/?admin' }, 'Crew sign-in'))),
    h('nav', { class: 'dock', 'aria-label': 'Sections' }, h('strong', {}, s.company), h('a', { href: '#shows' }, 'Shows'), h('a', { href: '#how' }, 'How'), h('a', { href: '#book' }, 'Book'))))
}

async function visitPage(token, given) {
  const v = given ?? await api('/public/visit/' + token)
  const post = async (body) => visitPage(token, await api('/public/visit/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, v.company), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, `${v.ref} · ${v.school}`), badge({ held: 'date held', confirmed: 'confirmed', visited: 'visited', cancelled: 'cancelled' }[v.state], v.state === 'cancelled' ? 'bad' : 'good')), h('p', {}, `${day(v.date)} · ${v.show}`), h('p', { class: 'figure' }, money(v.total, v.currency)), v.paid ? badge('paid', 'good') : null, v.state === 'held' && h('button', { class: 'primary', onclick: guard(() => post({ what: 'confirm' })) }, 'Confirm the visit'), ['held', 'confirmed'].includes(v.state) && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel the visit?')) await post({ what: 'cancel' }) }) }, 'Cancel visit')),
    h('div', { class: 'card' }, h('h2', {}, 'Timetable'), timetableView(v.shows), h('p', { class: 'muted' }, `Keep the hall clear from 8:30. Dome ${v.dome.width} × ${v.dome.length} m, ${v.dome.height} m high, with a power socket.`)),
    ['confirmed', 'visited'].includes(v.state) && h('div', { class: 'card stack' }, h('h2', {}, 'Question cards'), v.questions.map((q) => h('div', { class: 'qa' }, h('strong', {}, q.question), h('p', {}, q.answer || 'Waiting for the astronomer'))), form([field('A question from a pupil', input('question', { required: true }))], 'Add question', (x) => post({ what: 'ask', ...x }))),
    v.pack && h('div', { class: 'card' }, h('h2', {}, 'Teacher pack'), h('p', {}, `Follow-up for ${v.show}: draw what you saw in the dome; keep a two week Moon diary; find one bright star after dark and name its constellation.`), h('button', { onclick: () => print() }, 'Print')), h('p', { class: 'muted' }, `Ring ${v.phone}`)))
}

function card(v, state, d) {
  const post = async (body) => { await api(`/visits/${v.id}`, 'POST', body); await state.show() }
  return h('details', { class: 'card', open: state.open === v.id, ontoggle: (e) => { if (e.target.open) state.open = v.id } }, h('summary', {}, `${day(v.date)} · ${v.school} · ${v.show} `, badge(v.state, v.state === 'held' ? 'warn' : 'good')), h('p', { class: 'muted' }, `${v.ref} · ${v.name} · ${v.phone} · ${v.postcode} · ${v.miles} miles · ${money(v.total, d.currency)}${v.paid ? ' paid' : ''}${v.extras.length ? ` · ${v.extras.join(', ')}` : ''}`), timetableView(v.shows),
    v.questions.map((q) => form([field(q.question, input('answer', { value: q.answer, required: true }))], 'Save answer', (x) => post({ what: 'answer', question: q.id, ...x }))),
    h('div', { class: 'row' }, v.state === 'confirmed' && v.date <= d.today && h('button', { class: 'primary', onclick: guard(() => post({ what: 'done' })) }, 'Visit done'), !v.paid && h('button', { onclick: guard(() => post({ what: 'paid' })) }, `Paid: ${v.ref}`), v.state !== 'visited' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Release this date?')) await post({ what: 'release' }) }) }, 'Release')))
}

const admin = () => shell({ root, appName: 'Orbit Planetarium Van', screens: {
  visits: { label: 'Visits', async render(state) { const d = await api('/van'); return [head('Visits'), d.visits.map((v) => card(v, state, d)), !d.visits.length && h('p', { class: 'muted' }, 'No visits yet.')] } },
  asked: { label: 'Unanswered', async render(state) { const d = await api('/van'); const list = d.visits.flatMap((v) => v.questions.filter((q) => !q.answer).map((q) => ({ ...q, v }))); return [head('Unanswered questions'), list.map((q) => h('div', { class: 'card' }, form([field(`${q.question} (${q.v.school})`, input('answer', { required: true }))], 'Answer', async (x) => { await api(`/visits/${q.v.id}`, 'POST', { what: 'answer', question: q.id, ...x }); await state.show() }))), !list.length && h('p', { class: 'muted' }, 'All answered.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('visit')) guard(() => visitPage(q.get('visit')))()
else guard(site)()
