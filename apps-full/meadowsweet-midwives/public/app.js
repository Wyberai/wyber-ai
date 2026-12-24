import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const petals = () => h('div', { class: 'bloom', 'aria-hidden': 'true' }, Array.from({ length: 8 }, (_, i) => h('i', { style: `--i:${i}` })), h('b'))

async function site() {
  const s = await api('/public/practice')
  const work = ['Antenatal course', 'Birth support', 'Home visits', 'Feeding help', 'Scan referral', 'Postnatal plan', 'Partner class', 'Second opinion']
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, s.practice), h('nav', {}, h('a', { href: '#care' }, 'Care'), h('a', { href: '#how' }, 'How'), h('a', { href: '#chat' }, 'Chat'))),
    h('main', {},
      h('section', { class: 'centre' }, petals(), h('h1', {}, 'Care that remembers your name'), h('p', {}, 'Registered independent midwives offering long appointments and the same face from first visit to last.'), h('a', { class: 'cta', href: '#chat' }, 'Arrange a chat')),
      h('section', { id: 'care' }, h('h2', {}, 'What we offer'), h('div', { class: 'grid' }, work.map((w) => h('a', { class: 'tile', href: '#chat' }, w)))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['A no cost chat', 'Your own midwife', 'Visits at home'].map((x) => h('li', {}, x)))),
      h('section', { id: 'chat', class: 'card' }, h('h2', {}, 'A no cost chat'), h('p', { class: 'muted' }, `If something is wrong right now: ${s.advice}`), form([field('Your due date', input('due', { type: 'date', required: true })), h('label', { class: 'row' }, input('first', { type: 'checkbox' }), 'This is my first baby'), field('Day we should ring', input('chat', { type: 'date', min: s.today, required: true })), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true })), field('Anything you would like us to know', h('textarea', { name: 'message', rows: 3 }))], 'Ask for a chat', async (v) => { const r = await api('/public/families', 'POST', { ...v, first: !!v.first }); location.href = `/?family=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Midwife sign-in')))))
}

async function familyPage(token, given) {
  const f = given ?? await api('/public/family/' + token)
  const post = async (body) => familyPage(token, await api('/public/family/' + token, 'POST', body))
  const has = ['care', 'born'].includes(f.state)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, f.practice), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, f.name), badge({ chat: 'chat booked', care: 'in our care', born: 'baby is here', closed: 'closed' }[f.state], 'good')), f.chat && h('p', {}, `We ring on ${day(f.chat)}`), f.midwife && h('p', {}, `Your midwife: ${f.midwife} · on call ${f.oncall}`), f.week !== null && h('p', { class: 'week' }, `Week ${f.week}`), f.week !== null && h('progress', { max: 40, value: Math.min(f.week, 40), 'aria-label': 'Weeks of pregnancy' })),
    f.answer && h('p', { class: 'urgent', role: 'alert' }, f.answer),
    has && h('div', { class: 'card stack' }, h('h2', {}, 'Worried?'), h('p', {}, f.advice.replace('now.', 'now if any of these apply.')), form([f.urgent.map((s, i) => h('label', { class: 'row' }, input(`s${i}`, { type: 'checkbox' }), s)), field('In your words', input('note'))], 'Tell my midwife', (v) => post({ what: 'worry', signs: f.urgent.filter((_, i) => v[`s${i}`]), note: v.note }))),
    f.visits.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Visits'), f.visits.map((v) => h('div', { class: 'visit' }, h('div', { class: 'row between' }, `${day(v.date)} ${v.time} · ${v.kind}`, badge(v.done ? 'done' : 'coming', v.done ? 'good' : 'warn')), v.advice && h('p', { class: 'muted' }, v.advice)))),
    has && h('div', { class: 'card' }, h('h2', {}, 'Your birth wishes'), form([field('In your own words', h('textarea', { name: 'plan', rows: 6, required: true }, f.plan))], 'Save wishes', (v) => post({ what: 'plan', ...v })))))
}

function card(f, state, d) {
  const post = async (body) => { await api(`/families/${f.id}`, 'POST', body); await state.show() }
  if (f.hidden) return h('div', { class: 'card row between' }, `${f.name} · due ${f.due} · with ${f.midwife_name}`, badge('private'))
  return h('details', { class: 'card', open: state.open === f.id, ontoggle: (e) => { if (e.target.open) state.open = f.id } }, h('summary', {}, `${f.name} · due ${day(f.due)} `, badge(f.state === 'born' ? 'born' : `week ${f.week}`, f.week >= 37 ? 'warn' : ''), f.state === 'chat' ? badge('to ring', 'warn') : badge(f.midwife_name, 'good')), h('p', { class: 'muted' }, `${f.phone} · ${f.email}${f.first ? ' · first baby' : ''}${f.chat ? ` · ring ${day(f.chat)}` : ''}`), f.message && h('p', {}, f.message), f.plan && h('p', {}, `Wishes: ${f.plan}`),
    f.state === 'chat' && h('button', { class: 'primary', onclick: guard(() => post({ what: 'take' })) }, `Take on ${f.name}`),
    f.state !== 'chat' && f.mine && [f.visits.map((v) => h('div', { class: 'visit' }, h('p', {}, `${day(v.date)} ${v.time} · ${v.kind}${v.done ? '' : ' · booked'}`), v.notes && h('p', {}, v.notes), !v.done && v.date <= d.today && form([field('Clinical notes', h('textarea', { name: 'notes', rows: 3, required: true })), field('Advice the family will see', input('advice'))], 'Save visit', (x) => post({ what: 'done', visit: v.id, ...x })))),
      form([h('div', { class: 'row' }, field('Date', input('date', { type: 'date', min: d.today, value: d.today })), field('Time', input('time', { type: 'time', required: true })), field('Kind', select('kind', d.kinds.map((k) => [k, k])))) ], 'Book visit', (v) => post({ what: 'visit', ...v })),
      f.state === 'care' && form([field('Date of birth of the baby', input('date', { type: 'date', max: d.today, required: true }))], 'Record birth', (v) => post({ what: 'born', ...v }))],
    (f.state === 'chat' || f.mine) && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Close this record?')) await post({ what: 'close' }) }) }, 'Close'))
}

const admin = () => shell({ root, appName: 'Meadowsweet Midwives', screens: {
  families: { label: 'Families', async render(state) { const d = await api('/caseload'); return [head('Families'), d.families.map((f) => card(f, state, d)), !d.families.length && h('p', { class: 'muted' }, 'No families yet.')] } },
  diary: { label: 'Diary', async render() { const d = await api('/caseload'); const list = d.families.flatMap((f) => (f.visits ?? []).filter((v) => !v.done).map((v) => ({ ...v, name: f.name }))).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)); return [head('Diary'), list.map((v) => h('div', { class: 'card row between' }, `${day(v.date)} ${v.time} · ${v.name}`, badge(v.kind))), !list.length && h('p', { class: 'muted' }, 'No visits booked.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('family')) guard(() => familyPage(q.get('family')))()
else guard(site)()
