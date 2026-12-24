import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const area = (name, label, value = '') => { const t = h('textarea', { name, rows: 3, 'aria-label': label }); t.value = value; return t }
const steps = () => h('div', { class: 'climb', 'aria-hidden': 'true' }, Array.from({ length: 5 }, (_, i) => h('i', { style: `--i:${i}` })), h('b'))

async function site() {
  const s = await api('/public/agency')
  const names = ['Maths catch up', 'Reading support', 'Science exam', 'English essays', 'Entrance prep', 'Homework club', 'Summer booster', 'Adult numeracy']
  swap(root, h('div', { class: 'site' },
    h('aside', {}, h('strong', {}, s.agency), h('a', { href: '#help' }, 'Help with'), h('a', { href: '#how' }, 'How'), h('a', { href: '#assess' }, 'Assessment'), h('span', {}, s.phone)),
    h('main', {},
      h('section', { class: 'giant' }, h('h1', {}, 'Confidence first, marks follow'), h('p', {}, 'Qualified teachers working one to one or in threes, with a short plain report every month.'), h('a', { class: 'cta', href: '#assess' }, 'Arrange an assessment'), steps()),
      h('section', { id: 'help' }, h('h2', {}, 'What we help with'), h('div', { class: 'marquee' }, h('div', {}, names.concat(names).map((n, i) => h('span', { 'aria-hidden': String(i >= names.length) }, n)))), h('p', {}, `One to one ${money(s.one, s.currency)} a session · in threes ${money(s.group, s.currency)}`)),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Friendly assessment', 'Matched tutor', 'Monthly progress note'].map((x) => h('li', {}, x)))),
      h('section', { id: 'assess', class: 'card' }, h('h2', {}, 'Arrange an assessment'), form([h('div', { class: 'row two' }, field('Subject', select('subject', s.subjects.map((x) => [x, x]))), field('Stage', select('stage', s.stages.map((x) => [x, x])))), field('What is getting in the way?', area('worry', 'What is getting in the way?')), field('Day', select('assess', s.days.map((d) => [d, day(d)]))), field('Learner’s first name', input('child', { required: true })), field('Your name', input('parent', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Book the assessment', async (v) => { const r = await api('/public/pupils', 'POST', v); location.href = `/?family=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Teacher sign-in')))))
}

async function familyPage(token) {
  const p = await api('/public/pupil/' + token)
  const label = { assessment: `assessment ${day(p.assess)}`, matching: 'finding a teacher', learning: 'learning', stopped: 'finished' }[p.state]
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, p.agency), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, `${p.child} · ${p.subject}`), badge(label, p.state === 'learning' ? 'good' : 'warn')), p.goal && h('p', {}, `Aim: ${p.goal}`), p.teacher && h('p', {}, `${p.teacher}, ${p.slot}`)),
    p.reports.map((r) => h('div', { class: 'card stack' }, h('h2', {}, `Note for ${r.month}`), h('p', { class: 'words' }, r.words), h('p', { class: 'muted' }, `${r.n} session(s) · ${money(r.total, p.currency)}${r.confidence ? ` · confidence ${r.confidence} of 5` : ''}`))),
    p.sessions.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Sessions'), p.sessions.map((s) => h('p', {}, `${day(s.date)} · ${s.attended ? 'attended' : 'missed'}`))), h('p', { class: 'muted' }, `Questions: ${p.phone}. This address is your family page.`)))
}

function card(p, state, d) {
  const post = async (body) => { await api(`/pupils/${p.id}`, 'POST', body); await state.show() }
  const pick = p.options.length ? h('select', { name: 'choice', 'aria-label': 'Slot' }, p.options.map((o) => h('option', { value: `${o.teacher}|${o.slot}` }, `${o.name} · ${o.slot} · ${o.with} there`))) : null
  return h('details', { class: 'card stack', open: state.open === p.id, ontoggle: (e) => { if (e.target.open) state.open = p.id } }, h('summary', {}, `${p.child} · ${p.stage} ${p.subject} `, badge(p.state === 'assessment' ? `assess ${p.assess.slice(5)}` : p.state === 'learning' ? p.slot : 'to match', p.state === 'learning' ? 'good' : 'warn')), h('p', {}, `${p.parent} · ${p.phone} · ${p.email}`), p.worry && h('p', { class: 'muted' }, p.worry), p.finding && h('p', {}, `Found: ${p.finding} Aim: ${p.goal}`),
    p.state === 'assessment' && form([field('What you found', area('finding', 'What you found')), field('The goal', input('goal', { required: true }))], 'Save assessment', (v) => post({ what: 'assessed', ...v })),
    ['matching', 'learning'].includes(p.state) && (pick ? form([field('Slot', pick), h('label', { class: 'row' }, input('alone', { type: 'checkbox' }), 'One to one')], p.state === 'learning' ? 'Move' : 'Match', (v) => { const [teacher, slot] = v.choice.split('|'); return post({ what: 'match', teacher, slot, alone: !!v.alone }) }) : h('p', { class: 'error' }, 'No free slot fits.')),
    p.state === 'learning' && [h('h3', {}, `With ${p.teacherName}`), p.sessions.slice(0, 4).map((s) => h('p', {}, `${day(s.date)}: ${s.covered} (${s.confidence}/5)${s.attended ? '' : ' missed'}`)), form([h('div', { class: 'row' }, field('Date', input('date', { type: 'date', value: d.today, max: d.today })), field('Confidence 1 to 5', input('confidence', { type: 'number', min: 1, max: 5, value: 3 }))), field('Covered', input('covered', { required: true })), h('label', { class: 'row' }, input('attended', { type: 'checkbox', checked: true }), 'Attended')], 'Log session', (v) => post({ what: 'session', ...v, attended: !!v.attended })),
      form([field('Report month', input('month', { type: 'month', value: d.today.slice(0, 7) })), field('Note to the parent', area('words', 'Note to the parent'))], 'Save draft', (v) => post({ what: 'report', ...v })), p.reports.map((r) => h('div', { class: 'row between' }, `${r.month}: ${r.words.slice(0, 80)}`, r.sent ? badge('sent', 'good') : h('button', { onclick: guard(() => post({ what: 'send', month: r.month })) }, 'Send to parent'))), h('p', { class: 'muted' }, `This month: ${p.due.n} session(s), ${money(p.due.total, d.currency)}`)],
    h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Stop lessons for ${p.child}?`)) await post({ what: 'stop' }) }) }, 'Stop'))
}

const admin = () => shell({ root, appName: 'Stonebridge Tutoring', screens: {
  new_: { label: 'Matching', async render(state) { const d = await api('/centre'); const list = d.pupils.filter((p) => p.state !== 'learning'); return [head('Matching'), list.map((p) => card(p, state, d)), !list.length && h('p', { class: 'muted' }, 'No one waiting.')] } },
  learners: { label: 'Learners', async render(state) { const d = await api('/centre'); const list = d.pupils.filter((p) => p.state === 'learning'); return [head('Learners'), list.map((p) => card(p, state, d)), !list.length && h('p', { class: 'muted' }, 'No one matched yet.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { const d = await api('/centre'); return [head('Admin'), h('div', { class: 'card' }, h('h2', {}, 'Teachers'), d.teachers.map((t) => h('p', {}, `${t.name}: ${t.subjects} · ${t.stages} · ${t.slots}`)), form([field('Name', input('name', { required: true })), field('Subjects, comma separated', input('subjects', { required: true })), field('Stages, comma separated', input('stages', { required: true })), field('Slots, e.g. Mon 16:00,Sat 10:00', input('slots', { required: true }))], 'Add teacher', async (v) => { await api('/teachers', 'POST', v); await state.show() })), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('family')) guard(() => familyPage(q.get('family')))()
else guard(site)()
