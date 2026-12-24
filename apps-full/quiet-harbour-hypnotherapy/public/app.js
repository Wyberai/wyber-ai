import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, bars, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const slotField = (slots) => field('Time', select('slot', slots.map((s) => [`${s.date}|${s.time}`, `${day(s.date)} at ${s.time}`])))
const split = (v) => { const [date, time] = v.slot.split('|'); return { ...v, date, time } }

async function site() {
  const s = await api('/public/practice')
  swap(root, h('div', { class: 'site' },
    h('main', {},
      h('section', { class: 'centre' }, h('div', { class: 'ripple', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('h1', {}, 'One habit at a time'), h('p', {}, 'A registered practitioner who says at the first talk whether this is likely to help you.'), h('a', { class: 'cta', href: '#talk' }, 'Book a first talk')),
      h('section', { id: 'help' }, h('h2', {}, 'What we work on'), h('div', { class: 'grid' }, s.programmes.map((p) => h('a', { class: 'tile', href: '#talk' }, p)))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Free first talk', 'Agree a goal', 'Sessions with recordings'].map((x) => h('li', {}, x)))),
      h('section', { id: 'talk', class: 'card' }, h('h2', {}, 'Free first talk'), h('p', { class: 'muted' }, 'This is not a substitute for medical care.'), form([field('About', select('programme', s.programmes.map((p) => [p, p]))), slotField(s.slots), field('What would you like to change?', h('textarea', { name: 'story', rows: 3, required: true })), h('fieldset', {}, h('legend', {}, 'Do any apply to you?'), s.screen.map((x, i) => h('label', { class: 'row' }, input(`s${i}`, { type: 'checkbox' }), x))), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Book the talk', async (v) => { const x = split(v); const r = await api('/public/clients', 'POST', { ...x, screen: s.screen.filter((_, i) => v[`s${i}`]) }); location.href = `/?me=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Practitioner sign-in'))),
    h('aside', {}, h('strong', {}, s.practice), h('a', { href: '#help' }, 'Work on'), h('a', { href: '#how' }, 'How'), h('a', { href: '#talk' }, 'First talk'), h('a', { href: `tel:${s.phone}` }, s.phone))))
}

async function mePage(token, given) {
  const c = given ?? await api('/public/me/' + token)
  const post = async (body) => mePage(token, await api('/public/me/' + token, 'POST', body))
  const last = c.appointments.filter((a) => a.done).at(-1)
  const booked = c.appointments.find((a) => !a.done)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, c.practice), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, c.name), badge({ talk: 'first talk booked', agreed: 'on your way', declined: 'our advice', finished: 'finished' }[c.state], 'good')), c.date && h('p', {}, `Free talk ${day(c.date)} at ${c.time}`), c.advice && h('p', {}, c.advice), c.goal && h('p', {}, `Your goal: ${c.goal}`), c.goal && h('p', { class: 'muted' }, `${c.appointments.filter((a) => a.done).length} of ${c.sessions} sessions · ${money(c.price, c.currency)} each`), booked && h('p', {}, `Next session ${day(booked.date)} at ${booked.time}`)),
    last && h('div', { class: 'card stack' }, h('h2', {}, 'Your recording'), h('p', { class: 'script' }, last.script), 'speechSynthesis' in window && h('div', { class: 'row' }, h('button', { onclick: () => { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(last.script); u.rate = .82; speechSynthesis.speak(u) } }, 'Read it to me'), h('button', { class: 'ghost', onclick: () => speechSynthesis.cancel() }, 'Stop')), h('p', { class: 'muted' }, 'Never listen while driving or using machinery.')),
    c.state === 'agreed' && h('div', { class: 'card stack' }, h('h2', {}, 'Tonight'), c.logs.length > 0 && bars(c.logs.slice(-7).map((x) => [day(x.date), x.score])), form([field('How close to your goal, out of ten?', input('score', { type: 'number', min: 0, max: 10, required: true })), h('label', { class: 'row' }, input('listened', { type: 'checkbox' }), 'I listened today')], 'Save tonight', (v) => post({ what: 'log', score: v.score, listened: !!v.listened }))),
    c.canBook && h('div', { class: 'card' }, form([slotField(c.slots)], 'Book next session', (v) => post({ what: 'book', ...split(v) }))), h('p', { class: 'muted' }, `Ring ${c.phone} if anything feels wrong.`)))
}

function card(c, state, d) {
  const post = async (body) => { await api(`/clients/${c.id}`, 'POST', body); await state.show() }
  return h('details', { class: 'card', open: state.open === c.id, ontoggle: (e) => { if (e.target.open) state.open = c.id } }, h('summary', {}, `${c.name} · ${c.programme} `, badge(c.state, 'warn'), c.screen ? badge('check screening', 'bad') : null), h('p', { class: 'muted' }, `${c.phone} · ${c.email}${c.date ? ` · talk ${day(c.date)} ${c.time}` : ''}`), h('p', {}, c.story), c.screen && h('p', { class: 'error' }, c.screen), c.goal && h('p', {}, `Goal: ${c.goal} (started at ${c.start_score})`), c.logs.length > 0 && h('p', {}, `Latest ${c.logs.at(-1).score}/10 · listened ${c.logs.filter((x) => x.listened).length} of ${c.logs.length} days`),
    c.state === 'talk' && [form([field('Their goal', input('goal', { required: true })), h('div', { class: 'row' }, field('Score today', input('score', { type: 'number', min: 0, max: 10, required: true })), field('Sessions', input('sessions', { type: 'number', min: 1, max: 8, value: 3 })), field('Price each', input('price', { type: 'number', value: 60 }))), c.screen && h('label', { class: 'row' }, input('cleared', { type: 'checkbox' }), 'Their doctor has agreed')], 'Agree the goal', (v) => post({ what: 'agree', ...v, cleared: !!v.cleared, price: toCents(v.price) })), form([field('Not for them: what might help instead', input('advice', { required: true }))], 'Decline kindly', (v) => post({ what: 'decline', ...v }))],
    c.appointments.map((a) => h('div', { class: 'stack' }, h('p', {}, `${day(a.date)} ${a.time} · ${a.done ? 'done' : 'booked'}${a.paid ? ' · paid' : ''}`), a.note && h('p', { class: 'muted' }, a.note), !a.done && a.date <= d.today && form([field('Words for the recording', h('textarea', { name: 'script', rows: 5, required: true })), field('Private note', input('note'))], 'Session done', (v) => post({ what: 'done', appointment: a.id, ...v })), a.done && !a.paid ? h('button', { class: 'ghost', onclick: guard(() => post({ what: 'paid', appointment: a.id })) }, 'Fee received') : null)),
    c.state === 'agreed' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Finish this programme?')) await post({ what: 'finish' }) }) }, 'Finish programme'))
}

const admin = () => shell({ root, appName: 'Quiet Harbour Hypnotherapy', screens: {
  clients: { label: 'Clients', async render(state) { const d = await api('/practice'); return [head('Clients'), d.clients.map((c) => card(c, state, d)), !d.clients.length && h('p', { class: 'muted' }, 'No clients yet.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('me')) guard(() => mePage(q.get('me')))()
else guard(site)()
