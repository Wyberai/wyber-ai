import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, bars, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })
const bar = () => h('div', { class: 'rack', 'aria-hidden': 'true' }, h('div', { class: 'barbell' }, h('i'), h('i'), h('b'), h('i'), h('i')), h('u'), h('u'))
const names = ['Foundations', 'Barbell hour', 'Women’s strength', 'Over fifties', 'Open gym', 'Olympic lifts', 'Conditioning', 'One to one']

async function site() {
  const c = await api('/public/club')
  const open = c.sessions.filter((s) => !s.barbell)
  const pick = select('class', [['', 'Choose later'], ...open.map((s) => [`${s.id}|${s.date}`, `${day(s.date)} ${s.time} · ${s.name}`])])
  const track = names.map((n, i) => h('span', {}, h('em', {}, String(i + 1).padStart(2, '0')), n))
  swap(root, h('div', { class: 'site' },
    h('aside', {}, h('strong', {}, 'VANTA'), h('a', { href: '#week' }, 'Week'), h('a', { href: '#how' }, 'Start'), h('a', { href: '#trial' }, 'Try')),
    h('main', {},
      h('section', { class: 'hero' }, h('div', {}, h('p', { class: 'eyebrow' }, c.club), h('h1', {}, 'Coached lifting without the mirrors'), h('p', {}, 'A converted print works with eight platforms, coaches on the floor at every session and classes capped at ten.'), h('a', { class: 'cta', href: '#trial' }, 'Try a session')), bar()),
      h('div', { class: 'marquee', 'aria-label': 'Classes' }, h('div', {}, track, names.map((n, i) => h('span', { 'aria-hidden': 'true' }, h('em', {}, String(i + 1).padStart(2, '0')), n)))),
      h('section', { id: 'week' }, h('h2', {}, 'This week'), h('div', { class: 'week' }, c.sessions.map((s) => h('div', { class: 'slot' }, h('b', {}, s.time), h('span', {}, h('strong', {}, s.name), h('small', {}, `${day(s.date)}${s.barbell ? ' · barbell' : ''}`)), h('em', {}, s.left > 0 ? `${s.left} left` : 'waiting list'))))),
      h('section', { id: 'how' }, h('h2', {}, 'How you start'), h('ol', { class: 'steps' }, ['Come to a free session', 'We check your movement', 'Train on your plan'].map((s) => h('li', {}, s))), h('p', {}, `Membership is ${money(c.monthly, c.currency)} a month.`)),
      h('section', { id: 'trial', class: 'card' }, h('h2', {}, 'Try a session'), form([field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('What do you want to get stronger for?', input('goal')), field('Free session', pick)], 'Claim my free session', async (v) => { const [cls, date] = v.class ? v.class.split('|') : []; const r = await api('/public/trial', 'POST', { name: v.name, email: v.email, goal: v.goal, class: cls, date }); location.href = `/?lifter=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Coach sign-in')))))
}

async function lifterPage(token, given) {
  const l = given ?? await api('/public/lifter/' + token)
  const post = (body) => guard(async () => lifterPage(token, await api('/public/lifter/' + token, 'POST', body)))
  const lift = select('lift', l.lifts.map((x) => [x, x]))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, `${l.name}`), h('div', { class: 'row' }, badge(l.state, l.state === 'member' ? 'good' : 'warn'), badge(l.checked ? 'movement checked' : 'movement check to do', l.checked ? 'good' : '')),
    h('div', { class: 'card stack' }, h('h2', {}, 'My classes'), l.booked.map((b) => h('div', { class: 'row between' }, h('span', {}, `${day(b.date)} ${b.time} · ${b.name}`), h('span', { class: 'row' }, badge(b.state === 'in' ? 'booked' : 'waiting', b.state === 'in' ? 'good' : 'warn'), h('button', { class: 'ghost', onclick: post({ what: 'cancel', place: b.id }) }, 'Cancel')))), !l.booked.length && h('p', { class: 'muted' }, 'Nothing booked.')),
    h('div', { class: 'card stack' }, h('h2', {}, 'Book'), l.sessions.filter((s) => !l.booked.some((b) => b.date === s.date && b.time === s.time)).map((s) => h('div', { class: 'row between' }, h('span', {}, `${day(s.date)} ${s.time} · ${s.name}`), h('button', { disabled: s.barbell && !l.checked, onclick: post({ what: 'book', class: s.id, date: s.date }) }, s.left > 0 ? 'Book' : 'Wait list')))),
    h('div', { class: 'card stack' }, h('h2', {}, 'My lifts'), l.bests.length > 0 && bars('Estimated best, kg', l.bests), form([field('Lift', lift), h('div', { class: 'row' }, field('kg', input('kg', { type: 'number', step: '0.5', required: true })), field('Reps', input('reps', { type: 'number', min: 1, max: 10, value: 5 })))], 'Log set', async (v) => lifterPage(token, await api('/public/lifter/' + token, 'POST', { ...v, what: 'lift' })))),
    h('p', { class: 'muted' }, 'This address is your member link. Keep it private.')))
}

const admin = () => shell({ root, appName: 'Vanta Strength Club', screens: {
  today: { label: 'Classes', async render(state) {
    const d = await api('/gym')
    return [head('Classes'), d.sessions.map((s) => h('details', { class: 'card', open: state.open === s.id + s.date, ontoggle: (e) => { if (e.target.open) state.open = s.id + s.date } }, h('summary', {}, `${day(s.date)} ${s.time} · ${s.name} · ${s.cap - s.left}/${s.cap}${s.waiting ? ` · ${s.waiting} waiting` : ''}`), s.roster.map((r) => h('div', { class: 'row between' }, `${r.name}${r.lifter_state === 'trial' ? ' (first visit)' : ''}`, badge(r.state === 'in' ? 'in' : 'waiting', r.state === 'in' ? 'good' : 'warn'))), state.me.role === 'owner' && form([h('div', { class: 'row' }, field('Coach', input('coach', { value: s.coach })), field('Places', input('cap', { type: 'number', value: s.cap })))], 'Save', async (v) => { await api(`/classes/${s.id}`, 'POST', v); await state.show() })))]
  } },
  people: { label: 'Lifters', async render(state) {
    const d = await api('/gym')
    const post = (l, what) => guard(async () => { if (what === 'leave' && !confirm(`End ${l.name}’s membership?`)) return; await api(`/lifters/${l.id}`, 'POST', { what }); await state.show() })
    return [head('Lifters'), d.lifters.map((l) => h('div', { class: 'card row between' }, h('span', {}, `${l.name} · ${l.email}${l.goal ? ` · ${l.goal}` : ''}`), h('span', { class: 'row' }, badge(l.state, l.state === 'member' ? 'good' : 'warn'), l.checked ? badge('checked', 'good') : h('button', { onclick: post(l, 'check') }, 'Movement checked'), l.state !== 'member' && h('button', { class: 'primary', onclick: post(l, 'join') }, 'Join'), l.state === 'member' && h('button', { class: 'ghost', onclick: post(l, 'leave') }, 'End')))), !d.lifters.length && h('p', { class: 'muted' }, 'No one yet.')]
  } },
  settings: { label: 'Admin', owner: true, async render(state) {
    const d = await api('/gym')
    return [head('Admin'), h('div', { class: 'card' }, form([field('Monthly fee', input('monthly', { type: 'number', step: '0.01', value: d.monthly / 100 }))], 'Save fee', async (v) => { await api('/settings', 'PATCH', { monthly: String(toCents(v.monthly)) }); await state.show() })), ...await adminCards(state.show)]
  } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('lifter')) guard(() => lifterPage(q.get('lifter')))()
else guard(site)()
