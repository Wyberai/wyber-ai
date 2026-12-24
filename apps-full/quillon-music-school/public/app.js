import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const staff = () => h('div', { class: 'stave', 'aria-hidden': 'true' }, Array.from({ length: 5 }, () => h('u')), Array.from({ length: 9 }, (_, i) => h('i', { style: `--i:${i};--y:${[62, 38, 50, 14, 74, 26, 50, 38, 62][i]}px` })))

async function site() {
  const s = await api('/public/school')
  const course = select('course', s.courses.map((c) => [c.id, c.name]), s.courses[0].id), slot = h('select', { name: 'slot', 'aria-label': 'Lesson time', required: true })
  const load = () => { const list = s.courses.find((c) => c.id === course.value).slots; slot.replaceChildren(...list.map((x) => h('option', { value: `${x.weekday}|${x.time}` }, `${s.days[x.weekday]}s at ${x.time}`))) }
  course.addEventListener('change', load); load()
  const card = (c) => h('button', { class: 'disc', onclick: () => { course.value = c.id; load(); document.getElementById('trial').scrollIntoView({ behavior: 'smooth' }) } }, h('strong', {}, c.name), h('span', {}, `${money(c.price, s.currency)} a lesson${c.size > 1 ? ` · groups of ${c.size}` : ''}`))
  swap(root, h('div', { class: 'site' },
    h('section', { class: 'centre' }, h('p', { class: 'eyebrow' }, s.school), h('h1', {}, 'Lessons that end with a gig'), h('p', {}, 'Six teaching rooms, patient tutors and a stage night each term for anyone who wants it.'), h('a', { class: 'cta', href: '#trial' }, 'Book a trial'), staff(), s.show && h('p', { class: 'show' }, `${s.show.name}: ${day(s.show.date)}`)),
    h('section', { id: 'lessons' }, h('h2', {}, 'What you can learn'), h('div', { class: 'marquee' }, h('div', {}, s.courses.map(card), s.courses.map((c) => { const x = card(c); x.tabIndex = -1; x.setAttribute('aria-hidden', 'true'); return x })))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Free trial', 'Weekly lesson', 'Play at the termly show'].map((x) => h('li', {}, x)))),
    h('section', { id: 'trial', class: 'card' }, h('h2', {}, 'Book a trial'), form([field('What to learn', course), field('Your weekly slot', slot), field('Pupil’s name', input('name', { required: true })), field('Your phone', input('contact', { type: 'tel', required: true })), field('Your email', input('email', { type: 'email', required: true }))], 'Book a free trial', async (v) => { if (!v.slot) throw new Error('No slot free for that. Try another.'); const [weekday, time] = v.slot.split('|'); const r = await api('/public/pupils', 'POST', { ...v, weekday, time }); location.href = `/?pupil=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'Tutor sign-in')),
    h('nav', { class: 'dock', 'aria-label': 'Sections' }, h('a', { href: '#lessons' }, 'Lessons'), h('a', { href: '#how' }, 'How'), h('a', { href: '#trial' }, 'Trial'))))
}

async function pupilPage(token, given) {
  const p = given ?? await api('/public/pupil/' + token)
  const post = async (body) => pupilPage(token, await api('/public/pupil/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, p.name), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, p.course), badge(p.state === 'on' ? 'enrolled' : p.state, p.state === 'on' ? 'good' : 'warn')), h('p', {}, `${p.day}s at ${p.time} · room ${p.room} · ${p.tutor}`), p.state === 'trial' && h('p', {}, `Free trial on ${day(p.trial)}.`), h('div', { class: 'row' }, p.state === 'trial' && h('button', { class: 'primary', onclick: guard(() => post({ what: 'stay' })) }, 'Keep this slot'), p.state !== 'left' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Give up the slot?')) await post({ what: 'stop' }) }) }, 'Stop lessons'))),
    p.show && p.state === 'on' && h('div', { class: 'card' }, h('h2', {}, `${p.show.name}, ${day(p.show.date)}`), form([field('What will you play?', input('piece', { value: p.show.piece }))], p.show.piece ? 'Change' : 'Put me on', (v) => post({ what: 'show', piece: v.piece }))),
    p.lessons.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Practice notes'), p.lessons.map((l) => h('div', {}, h('strong', {}, `${day(l.date)} · ${l.mark}`), l.practise && h('p', {}, l.practise)))),
    p.bills.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Bills'), p.bills.map((b) => h('div', { class: 'row between' }, `${b.month} · ${b.lessons} lessons · ${money(b.total, p.currency)}`, badge(b.paid ? 'paid' : 'to pay', b.paid ? 'good' : 'warn'))))))
}

const last = (today, wd) => { const d = new Date(today + 'T12:00:00Z'); while (d.getUTCDay() !== wd) d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10) }
const admin = () => shell({ root, appName: 'Quillon Music School', screens: {
  week: { label: 'Register', async render(state) {
    const d = await api('/school')
    return [head('Register'), [1, 2, 3, 4, 5, 6].map((wd) => { const list = d.pupils.filter((p) => p.weekday === wd); return list.length > 0 && h('div', { class: 'card stack' }, h('h2', {}, d.days[wd]), list.map((p) => h('details', { open: state.open === p.id, ontoggle: (e) => { if (e.target.open) state.open = p.id } }, h('summary', {}, `${p.time} · room ${p.room} · ${p.name} · ${p.course} · ${p.tutor} `, p.state === 'trial' ? badge('trial', 'warn') : null), h('p', { class: 'muted' }, `${p.contact} · ${p.marks.map((m) => `${m.date.slice(5)} ${m.mark}`).join(', ') || 'no lessons yet'}`), form([h('div', { class: 'row' }, field('Lesson date', input('date', { type: 'date', max: d.today, value: last(d.today, wd) })), field('Mark', select('mark', [['here', 'Here'], ['absent', 'Absent'], ['cancelled', 'We cancelled']]))), field('To practise', input('practise'))], 'Save', async (v) => { await api(`/pupils/${p.id}/mark`, 'POST', v); await state.show() })))) }), !d.pupils.length && h('p', { class: 'muted' }, 'No pupils yet.')]
  } },
  money: { label: 'Bills', owner: true, async render(state) {
    const d = await api('/school')
    const prev = new Date(d.today.slice(0, 7) + '-01T12:00:00Z'); prev.setUTCMonth(prev.getUTCMonth() - 1)
    return [head('Bills'), h('div', { class: 'card' }, form([field('Month', input('month', { type: 'month', value: prev.toISOString().slice(0, 7) }))], 'Make bills', async (v) => { const r = await api('/bills', 'POST', v); alert(`${r.made} bills made`); await state.show() })), d.bills.map((b) => h('div', { class: 'card row between' }, `${b.month} · ${b.name} · ${b.lessons} lessons · ${money(b.total, d.currency)}`, h('button', { onclick: guard(async () => { await api(`/bills/${b.id}/paid`, 'POST', {}); await state.show() }) }, b.paid ? 'Paid ✓' : 'Mark paid')))]
  } },
  show: { label: 'Show', async render(state) {
    const d = await api('/school')
    const acts = d.pupils.filter((p) => p.show)
    return [head(d.showname), state.me.role === 'owner' && h('div', { class: 'card' }, form([field('Name', input('showname', { value: d.showname })), field('Date', input('showdate', { type: 'date', value: d.showdate }))], 'Save show', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), h('ol', { class: 'card' }, acts.map((p) => h('li', {}, `${p.name}: ${p.show}`))), !acts.length && h('p', { class: 'muted' }, 'No acts signed up yet.')]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { const d = await api('/school'); return [head('Admin'), h('div', { class: 'card' }, h('h2', {}, 'Tutors'), d.tutors.map((t) => h('p', {}, `${t.name}: ${t.instruments}`)), form([field('Name', input('name', { required: true })), field('Instruments, comma separated', input('instruments', { required: true }))], 'Add tutor', async (v) => { await api('/tutors', 'POST', v); await state.show() })), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('pupil')) guard(() => pupilPage(q.get('pupil')))()
else guard(site)()
