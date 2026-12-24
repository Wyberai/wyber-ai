import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const feet = () => h('div', { class: 'floor', 'aria-hidden': 'true' }, Array.from({ length: 10 }, (_, i) => h('i', { style: `--i:${i};--x:${8 + i * 9}%;--y:${i % 2 ? 34 : 62}%` })))

async function site() {
  const s = await api('/public/studio')
  const said = h('p', { role: 'status' })
  const offers = ['Ballroom basics', 'Salsa night', 'Swing class', 'Wedding first dance', 'Line dance', 'Private lesson', 'Kids ballet', 'Social evening']
  swap(root, h('div', { class: 'site' },
    h('aside', {}, h('strong', {}, s.studio), h('a', { href: '#dances' }, 'Dances'), h('a', { href: '#week' }, 'Week'), h('a', { href: '#join' }, 'Try a class')),
    h('main', {},
      h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'Two left feet welcome'), h('p', {}, 'A sprung floor above the old bank, beginner nights every week and no partner needed.'), h('a', { class: 'cta', href: '#join' }, 'Try a class')), feet()),
      h('section', { id: 'dances' }, h('h2', {}, 'Dances'), h('div', { class: 'tilts' }, offers.map((o) => h('a', { class: 'tilt', href: '#join' }, o)))),
      h('section', { id: 'week' }, h('h2', {}, 'This week'), h('ul', { class: 'week' }, s.week.map((c) => h('li', {}, h('b', {}, DAYS[c.weekday]), h('span', {}, `${c.time} · ${c.name}`)))), h('p', {}, `One class ${money(s.single, s.currency)} · ten ${money(s.ten, s.currency)}`), h('ol', { class: 'steps' }, ['Come once free', 'Learn in pairs or solo', 'Friday social'].map((x) => h('li', {}, x)))),
      h('section', { id: 'join', class: 'card' }, h('h2', {}, 'Get your dance card'), form([field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Open my card', async (v) => { const r = await api('/public/dancers', 'POST', v); if (r.token) location.href = `/?me=${r.token}`; else said.textContent = 'You already have a card. We have emailed you the link.' }), said),
      h('footer', {}, h('a', { href: '/?admin' }, 'Door sign-in')))))
}

async function mePage(token, given) {
  const d = given ?? await api('/public/dancer/' + token)
  const post = async (body) => mePage(token, await api('/public/dancer/' + token, 'POST', body))
  const role = select('role', [['Either', 'Either part'], ['Lead', 'Lead'], ['Follow', 'Follow']], localStorage.getItem('role') || 'Either')
  role.addEventListener('change', () => localStorage.setItem('role', role.value))
  const mine = new Set(d.spots.map((p) => p.name + p.date))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, d.studio), h('div', { class: 'row between' }, h('h2', {}, d.name), badge(`${d.passes} classes on your card`, d.passes ? 'good' : '')),
    d.spots.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Booked'), d.spots.map((p) => h('div', { class: 'row between' }, `${day(p.date)} ${p.time} · ${p.name}${p.role === 'Either' ? '' : ` · ${p.role}`} · ${p.paid}`, h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this class?')) await post({ what: 'cancel', spot: p.id }) }) }, 'Cancel')))),
    h('div', { class: 'card stack' }, h('h2', {}, 'Book a class'), field('I would like to', role), d.classes.map((c) => h('div', { class: 'row between' }, `${day(c.date)} ${c.time} · ${c.name}`, mine.has(c.name + c.date) ? badge('booked', 'good') : h('button', { disabled: c.left < 1, onclick: guard(() => post({ what: 'book', class: c.class, date: c.date, role: role.value })) }, c.left > 0 ? 'Book' : 'Full'))))))
}

const admin = () => shell({ root, appName: 'Southgate Dance Studio', screens: {
  door: { label: 'Door', async render(state) { const d = await api('/door'); return [head('Door sheet'), d.date && h('p', {}, day(d.date)), d.sheets.map((s) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, `${s.time} · ${s.name}`), badge(`${s.counts.lead} lead · ${s.counts.follow} follow · ${s.counts.either} either`)), s.people.map((p) => h('div', { class: 'row between' }, `${p.name} · ${p.role} · ${p.paid}`, p.state === 'came' ? badge('here', 'good') : d.date === d.today ? h('button', { onclick: guard(async () => { await api(`/spots/${p.id}/came`, 'POST', {}); await state.show() }) }, 'Here') : null)))), !d.sheets.length && h('p', { class: 'muted' }, 'No bookings yet.')] } },
  dancers: { label: 'Dancers', async render(state) { const d = await api('/door'); return [head('Dancers'), d.dancers.map((x) => h('div', { class: 'card row between' }, `${x.name} · ${x.email}`, h('span', { class: 'row' }, badge(`${x.passes} left`), h('button', { onclick: guard(async () => { if (confirm(`Sell ${x.name} ten classes?`)) { await api(`/dancers/${x.id}/pass`, 'POST', {}); await state.show() } }) }, 'Sold ten')))), !d.dancers.length && h('p', { class: 'muted' }, 'No dancers yet.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('me')) guard(() => mePage(q.get('me')))()
else guard(site)()
