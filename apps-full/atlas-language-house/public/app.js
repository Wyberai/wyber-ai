import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, bars, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
const weekday = (n) => new Date(2027, 7, 1 + n).toLocaleDateString(undefined, { weekday: 'long' })
const HELLO = ['Hola', 'Bonjour', 'Hallo', 'こんにちは']
const hellos = () => h('div', { class: 'hellos', 'aria-hidden': 'true' }, HELLO.map((w, i) => h('span', { style: `--i:${i}` }, w)))

async function site() {
  const s = await api('/public/school')
  const can = s.questions.map((q, i) => h('label', { class: 'row' }, h('input', { type: 'checkbox', name: 'can', value: i }), q))
  const language = select('language', s.languages.map((l) => [l, l]))
  const box = h('div', {}, form([field('Language', language), h('fieldset', {}, h('legend', {}, 'What can you do already?'), can), field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Find my class', async (v) => { const r = await api('/public/learners', 'POST', { ...v, can: can.map((l) => l.querySelector('input')).filter((i) => i.checked).map((i) => Number(i.value)) }); location.href = `/?me=${r.token}` }))
  const card = (c, hidden) => h('button', { class: 'ticket', tabindex: hidden ? '-1' : '0', 'aria-hidden': String(!!hidden), onclick: () => { language.value = c.language; document.getElementById('join').scrollIntoView({ behavior: 'smooth' }) } }, h('em', {}, c.language), h('strong', {}, c.name), h('span', {}, `${weekday(c.weekday)} ${c.time} · from ${day(c.starts)}`), h('span', {}, `${money(c.price, s.currency)} · ${c.left > 0 ? `${c.left} places` : 'waiting list'}`))
  swap(root, h('div', { class: 'site' },
    h('main', {},
      h('section', { class: 'centre' }, hellos(), h('h1', {}, 'Speak on day one'), h('p', {}, 'Classes of eight or fewer where the textbook stays shut for the first half of every lesson.'), h('a', { class: 'cta', href: '#join' }, 'Join a class')),
      h('section', { id: 'classes' }, h('h2', {}, 'Classes'), h('div', { class: 'marquee' }, h('div', {}, s.classes.map((c) => card(c)), s.classes.map((c) => card(c, true))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Short level chat', 'Small group', 'Speak every session'].map((x) => h('li', {}, x)))),
      h('section', { id: 'join', class: 'card' }, h('h2', {}, 'Join a class'), box),
      h('footer', {}, h('a', { href: '/?admin' }, 'Teacher sign-in'))),
    h('aside', {}, h('strong', {}, s.school), h('a', { href: '#classes' }, 'Classes'), h('a', { href: '#how' }, 'How'), h('a', { href: '#join' }, 'Join'))))
}

async function mePage(token, given) {
  const l = given ?? await api('/public/learner/' + token)
  const post = (body) => guard(async () => mePage(token, await api('/public/learner/' + token, 'POST', body)))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, l.name), h('p', {}, `${l.language} · ${l.level}`),
    l.classes.map((c) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, c.name), c.mine ? badge(c.mine.state === 'in' ? (c.mine.paid ? 'paid' : 'your class') : 'waiting', c.mine.state === 'in' ? 'good' : 'warn') : badge(c.left > 0 ? `${c.left} places` : 'full', c.left > 0 ? '' : 'bad')), h('p', {}, `${weekday(c.weekday)}s ${c.time}, ${day(c.starts)} to ${day(c.ends)} · ${money(c.price, l.currency)}`), c.mine ? h('button', { class: 'ghost', onclick: () => { if (confirm('Leave this class?')) post({ what: 'leave', class: c.id })() } }, 'Leave') : h('button', { class: 'primary', onclick: post({ what: 'join', class: c.id }) }, c.left > 0 ? 'Take a place' : 'Join waiting list'))), !l.classes.length && h('p', { class: 'card muted' }, 'No course at your level just now. We will write when one opens.'),
    l.history.length > 0 && h('div', { class: 'card' }, h('p', {}, `You have spoken up ${l.history.reduce((n, x) => n + x.spoke, 0)} times.`), bars('Times you spoke', l.history.map((x) => ({ name: day(x.date), value: x.spoke })))), h('p', { class: 'muted' }, 'This address is your learner page.')))
}

const lastLesson = (c, today) => { const d = new Date(today + 'T12:00:00Z'); while (d.getUTCDay() !== c.weekday) d.setUTCDate(d.getUTCDate() - 1); const x = d.toISOString().slice(0, 10); return x < c.starts ? c.starts : x > c.ends ? c.ends : x }
const admin = () => shell({ root, appName: 'Atlas Language House', screens: {
  classes: { label: 'Classes', async render(state) {
    const d = await api('/house')
    return [head('Classes'), d.classes.map((c) => {
      const inside = c.people.filter((p) => p.state === 'in')
      const date = input('date', { type: 'date', value: lastLesson(c, d.today), 'aria-label': 'Lesson date' })
      const rows = inside.map((p) => { const here_ = h('input', { type: 'checkbox', 'aria-label': `${p.name} attended`, checked: true }), spoke = input('spoke', { type: 'number', min: 0, max: 99, value: 0, 'aria-label': `Times ${p.name} spoke` }); return { p, here_, spoke, el: h('div', { class: 'reg' }, h('span', {}, `${p.name} (${p.attended} lessons, spoke ${p.spoke})`), here_, spoke, state.me.role === 'owner' && h('button', { onclick: guard(async () => { await api(`/places/${p.place}/paid`, 'POST', {}); await state.show() }) }, p.paid ? 'Paid ✓' : 'Paid?')) } })
      return h('details', { class: 'card stack', open: state.open === c.id, ontoggle: (e) => { if (e.target.open) state.open = c.id } }, h('summary', {}, `${c.language} · ${c.name} · ${weekday(c.weekday)} ${c.time} · ${inside.length}/${c.size}${c.people.length > inside.length ? ` · ${c.people.length - inside.length} waiting` : ''}`), inside.length > 0 && [date, rows.map((r) => r.el), h('button', { class: 'primary', onclick: guard(async () => { await api(`/classes/${c.id}/register`, 'POST', { date: date.value, rows: rows.map((r) => ({ learner: r.p.id, here: r.here_.checked, spoke: r.spoke.value })) }); await state.show() }) }, 'Save register')], c.people.filter((p) => p.state === 'wait').map((p) => h('p', { class: 'muted' }, `Waiting: ${p.name}`)), !c.people.length && h('p', { class: 'muted' }, 'No one yet.'))
    }), state.me.role === 'owner' && h('details', { class: 'card' }, h('summary', {}, 'Add a course'), form([field('Name', input('name', { required: true })), h('div', { class: 'row' }, field('Language', select('language', d.languages.map((x) => [x, x]))), field('Level', select('level', d.levels.map((x) => [x, x])))), h('div', { class: 'row' }, field('Starts', input('starts', { type: 'date', required: true })), field('Time', input('time', { type: 'time', value: '18:30' }))), h('div', { class: 'row' }, field('Weeks', input('weeks', { type: 'number', value: 10 })), field('Places', input('size', { type: 'number', value: 8, max: 8 })), field('Price', input('price', { type: 'number', value: 140 })))], 'Add course', async (v) => { await api('/classes', 'POST', { ...v, price: toCents(v.price) }); await state.show() }))]
  } },
  people: { label: 'Learners', async render(state) {
    const d = await api('/house')
    return [head('Learners'), d.learners.map((l) => { const level = select('level', d.levels.map((x) => [x, x]), l.level); level.setAttribute('aria-label', `Level for ${l.name}`); level.addEventListener('change', guard(async () => { await api(`/learners/${l.id}/level`, 'POST', { level: level.value }); await state.show() })); return h('div', { class: 'card row between' }, `${l.name} · ${l.language} · ${l.email}`, level) }), !d.learners.length && h('p', { class: 'muted' }, 'No learners yet.')]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('me')) guard(() => mePage(q.get('me')))()
else guard(site)()
