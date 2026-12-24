import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const holds = () => h('div', { class: 'holds', 'aria-hidden': 'true' }, Array.from({ length: 16 }, (_, i) => h('i', { style: `--i:${i};--x:${(i * 37) % 88 + 4}%;--y:${92 - i * 5.6}%` })), h('b'))

async function site() {
  const s = await api('/public/wall')
  swap(root, h('div', { class: 'site' },
    h('section', { class: 'giant' }, holds(), h('p', { class: 'eyebrow' }, s.wall), h('h1', {}, 'First rope, first summit of the wall'), h('p', {}, 'A wall with forty lines, a separate bouldering cave and instructors who do not rush the knots.'), h('a', { class: 'cta', href: '#join' }, 'Book a taster')),
    h('section', { id: 'courses' }, h('h2', {}, 'Sessions'), h('ul', { class: 'rows' }, s.courses.map((c) => h('li', {}, h('strong', {}, c.name), h('span', {}, c.maxage < 99 ? `ages ${c.minage} to ${c.maxage}` : `${c.minage}+`), h('b', {}, money(c.price, s.currency))))), h('p', {}, `Monthly pass ${money(s.monthly, s.currency)}`)),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Taster', 'Learn to belay', 'Climb on your own card'].map((x) => h('li', {}, x)))),
    h('section', { id: 'join', class: 'card' }, h('h2', {}, 'Sign the form, get your page'), h('p', {}, s.rules), form([field('Climber’s name', input('name', { required: true })), field('Date of birth', input('born', { type: 'date', required: true })), field('Parent or guardian (under 18s)', input('guardian')), field('Email', input('email', { type: 'email', required: true })), h('label', { class: 'row' }, input('agree', { type: 'checkbox', required: true }), 'I agree to the wall rules')], 'Continue', async (v) => { const r = await api('/public/climbers', 'POST', { ...v, agree: !!v.agree }); location.href = `/?me=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'Desk sign-in')),
    h('nav', { class: 'dock', 'aria-label': 'Sections' }, h('a', { href: '#courses' }, 'Sessions'), h('a', { href: '#how' }, 'How'), h('a', { href: '#join' }, 'Join'))))
}

async function mePage(token, given) {
  const c = given ?? await api('/public/climber/' + token)
  const post = async (body) => mePage(token, await api('/public/climber/' + token, 'POST', body))
  const mine = new Set(c.places.map((p) => p.name + p.date))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, c.wall), h('h2', {}, c.name), h('div', { class: 'row' }, badge(c.belay ? 'belay signed off' : 'no belay sign-off yet', c.belay ? 'good' : 'warn'), c.passuntil && badge(c.passuntil >= c.today ? `pass to ${day(c.passuntil)}` : 'pass ended', c.passuntil >= c.today ? 'good' : 'bad')),
    c.places.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Booked'), c.places.map((p) => h('div', { class: 'row between' }, `${day(p.date)} ${p.time} · ${p.name} · ${money(p.price, c.currency)}`, p.date > c.today ? h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this place?')) await post({ what: 'cancel', place: p.id }) }) }, 'Cancel') : badge('today', 'good')))),
    h('div', { class: 'card' }, h('h2', {}, 'Book a session'), c.sessions.slice(0, 30).map((s) => h('div', { class: 'row between' }, `${day(s.date)} ${s.time} · ${s.name}`, mine.has(s.name + s.date) ? badge('booked', 'good') : h('button', { disabled: s.left < 1, onclick: guard(() => post({ what: 'book', course: s.course, date: s.date })) }, s.left > 0 ? `Book (${s.left})` : 'Full'))))))
}

const admin = () => shell({ root, appName: 'Granite Peak Climbing', screens: {
  register: { label: 'Register', async render(state) { const d = await api('/desk'); return [head('Today’s sessions'), h('p', {}, `${d.inToday} free climbers in today`), d.register.map((r) => h('div', { class: 'card row between' }, `${r.time} · ${r.course} · ${r.name} (${r.age})${r.guardian ? ` · ${r.guardian}` : ''}`, r.state === 'came' ? badge('here', 'good') : h('button', { onclick: guard(async () => { await api(`/places/${r.id}/came`, 'POST', {}); await state.show() }) }, 'Here'))), !d.register.length && h('p', { class: 'muted' }, 'No sessions booked today.')] } },
  climbers: { label: 'Climbers', async render(state) {
    const d = await api('/desk')
    const post = (c, body, ask) => guard(async () => { if (ask && !confirm(ask)) return; await api(`/climbers/${c.id}`, 'POST', body); await state.show() })
    return [head('Climbers'), d.climbers.map((c) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${c.name} · ${c.age}`), h('span', { class: 'row' }, badge(c.belay ? 'belay' : 'no belay', c.belay ? 'good' : ''), badge(`${c.visits} visits`))), h('div', { class: 'row' }, !c.belay && h('button', { onclick: post(c, { what: 'belay' }, `Has ${c.name} passed the belay test?`) }, 'Sign off belay'), h('button', { onclick: post(c, { what: 'pass' }, `Sell ${c.name} a monthly pass?`) }, 'Sell pass'), h('button', { onclick: post(c, { what: 'admit', how: 'day' }) }, 'Day entry'), c.passuntil && c.passuntil >= d.today && h('button', { onclick: post(c, { what: 'admit', how: 'pass' }) }, 'Entry on pass')))), !d.climbers.length && h('p', { class: 'muted' }, 'No climbers yet.')]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('me')) guard(() => mePage(q.get('me')))()
else guard(site)()
