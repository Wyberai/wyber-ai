import { $, h, api, field, input, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const breath = () => h('div', { class: 'breath', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'))

async function site() {
  const s = await api('/public/loft')
  const said = h('p', { role: 'status' })
  swap(root, h('div', { class: 'site' },
    h('aside', {}, h('strong', {}, s.studio), h('a', { href: '#week' }, 'Timetable'), h('a', { href: '#how' }, 'How'), h('a', { href: '#save' }, 'Save a mat')),
    h('main', {},
      h('section', { class: 'giant' }, breath(), h('h1', {}, 'A slower hour above the bookshop'), h('p', {}, 'Twelve mats under the roof beams, teachers who learn your name and tea after every class.'), h('a', { class: 'cta', href: '#save' }, 'Save a mat')),
      h('section', { id: 'week' }, h('h2', {}, 'The week'), h('ul', { class: 'rows' }, s.week.map((c) => h('li', {}, h('b', {}, c.day), h('span', {}, c.time), h('strong', {}, c.name), h('em', {}, c.style)))), h('p', {}, `Drop in ${money(s.dropin, s.currency)} · ten class card ${money(s.card, s.currency)}`)),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Pick a class', 'Mats provided', 'Stay for tea'].map((x) => h('li', {}, x)))),
      h('section', { id: 'save', class: 'card' }, h('h2', {}, 'Get your loft page'), h('p', {}, 'One page for saving mats and seeing your card.'), form([field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Anything your teacher should know', input('note', { maxlength: 300 }))], 'Open my page', async (v) => { const r = await api('/public/members', 'POST', v); if (r.token) location.href = `/?me=${r.token}`; else said.textContent = 'You already have a page. We have emailed you the link.' }), said),
      h('footer', {}, h('a', { href: '/?admin' }, 'Teacher sign-in')))))
}

async function mePage(token, given) {
  const m = given ?? await api('/public/member/' + token)
  const post = (body) => guard(async () => mePage(token, await api('/public/member/' + token, 'POST', body)))
  const have = new Set(m.mats.map((x) => x.name + x.date))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, m.studio), h('div', { class: 'row between' }, h('h2', {}, m.name), badge(`${m.credits} on your card`, m.credits ? 'good' : 'warn')),
    m.mats.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Your mats'), m.mats.map((x) => h('div', { class: 'row between' }, `${day(x.date)} ${x.time} · ${x.name}`, h('span', { class: 'row' }, badge(x.state === 'wait' ? 'waiting' : x.paid === 'card' ? 'on your card' : 'pay at the door', x.state === 'wait' ? 'warn' : 'good'), h('button', { class: 'ghost', onclick: () => { if (confirm('Cancel? Within 12 hours the class is used.')) post({ what: 'cancel', mat: x.id })() } }, 'Cancel'))))),
    h('div', { class: 'card' }, h('h2', {}, 'Next two weeks'), m.classes.map((c) => h('div', { class: 'row between' }, `${day(c.date)} ${c.time} · ${c.name}`, have.has(c.name + c.date) ? badge('yours', 'good') : h('button', { onclick: post({ what: 'save', class: c.class, date: c.date }) }, c.left > 0 ? `Save (${c.left} left)` : 'Wait'))))))
}

const admin = () => shell({ root, appName: 'Juniper Yoga Loft', screens: {
  classes: { label: 'Classes', async render(state) {
    const d = await api('/studio')
    return [head('Classes'), d.sessions.map((s) => { const key = s.class + s.date; return h('details', { class: 'card', open: state.open === key, ontoggle: (e) => { if (e.target.open) state.open = key } }, h('summary', {}, `${day(s.date)} ${s.time} · ${s.name} · ${12 - s.left} of 12`), s.people.map((p) => h('div', { class: 'row between' }, `${p.name}${p.note ? ` (${p.note})` : ''}`, p.state === 'in' ? h('button', { onclick: guard(async () => { await api(`/mats/${p.id}/came`, 'POST', {}); await state.show() }) }, p.paid === 'card' ? 'Came' : 'Came, paid at door') : badge(p.state === 'wait' ? 'waiting' : 'came', p.state === 'wait' ? 'warn' : 'good'))), !s.people.length && h('p', { class: 'muted' }, 'No one yet.'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Call this class off and tell everyone?')) { await api('/offs', 'POST', { class: s.class, date: s.date }); await state.show() } }) }, 'Call off')) })]
  } },
  members: { label: 'Members', async render(state) {
    const d = await api('/studio')
    return [head('Members'), d.members.map((m) => h('div', { class: 'card row between' }, `${m.name} · ${m.email}`, h('span', { class: 'row' }, badge(`${m.credits} left`), h('button', { onclick: guard(async () => { if (confirm(`Sell ${m.name} a ten class card?`)) { await api(`/members/${m.id}/card`, 'POST', {}); await state.show() } }) }, 'Sold a card')))), !d.members.length && h('p', { class: 'muted' }, 'No members yet.')]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('me')) guard(() => mePage(q.get('me')))()
else guard(site)()
