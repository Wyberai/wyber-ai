import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const when = (at) => new Date(at).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const area = (name, label) => h('textarea', { name, rows: 3, 'aria-label': label, required: true })
const beacon = () => h('div', { class: 'beacon', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('b'))
const STATE = { new: 'waiting for us', working: 'being worked on', visit: 'visit booked', fixed: 'fixed' }
const thread = (list) => h('div', { class: 'thread' }, list.map((m) => h('p', { class: m.who }, m.body, h('small', {}, `${m.who === 'us' ? 'Beacon' : 'Customer'} · ${when(m.at)}`))))

async function site() {
  const s = await api('/public/firm')
  const said = h('p', { role: 'status' })
  const jobs = ['One off fix', 'Home cover', 'Office cover', 'New laptop setup', 'Backup setup', 'Email move', 'Security check', 'Wifi survey']
  swap(root, h('div', { class: 'site' },
    h('aside', {}, h('strong', {}, s.firm), h('a', { href: '#help' }, 'Help'), h('a', { href: '#how' }, 'How'), h('a', { href: '#ask' }, 'Book'), h('a', { href: `tel:${s.phone}` }, s.phone)),
    h('main', {},
      h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'A human who fixes the printer'), h('p', {}, 'Local support that explains the fault in ordinary words and keeps your passwords in your hands.'), h('a', { class: 'cta', href: '#ask' }, 'Book support')), beacon()),
      h('section', { id: 'help' }, h('h2', {}, 'What we fix'), h('div', { class: 'marquee' }, h('div', {}, jobs.concat(jobs).map((j, i) => h('span', { 'aria-hidden': String(i >= jobs.length) }, j))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Tell us what is broken', 'Remote fix first', 'Visit if needed'].map((x) => h('li', {}, x))), h('ul', { class: 'plans' }, Object.entries(s.plans).map(([n, p]) => h('li', {}, h('strong', {}, n), `reply within ${p.hours} hours · ${money(p.quarter, s.currency)} a quarter hour`)))),
      h('section', { id: 'ask', class: 'card' }, h('h2', {}, 'Tell us what is broken'), h('p', { class: 'muted' }, 'Never send us a password. We will ask you to type it yourself.'), form([field('In a few words', input('title', { required: true, maxlength: 120 })), field('What happens?', area('detail', 'What happens?')), field('For', select('plan', Object.keys(s.plans).map((p) => [p, p]))), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Send', async (v) => { const r = await api('/public/tickets', 'POST', v); if (r.token) location.href = `/?me=${r.token}`; else said.textContent = 'Got it. It is on your support page; we have emailed the link.' }), said),
      h('footer', {}, h('a', { href: '/?admin' }, 'Technician sign-in')))))
}

async function mePage(token, given) {
  const c = given ?? await api('/public/customer/' + token)
  const post = async (body) => mePage(token, await api('/public/customer/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, c.firm), h('p', {}, `${c.name} · ${c.plan} · reply within ${c.hours} hours`),
    c.tickets.map((t) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, `${t.ref} · ${t.title}`), badge(STATE[t.state], t.state === 'fixed' ? 'good' : 'warn')), t.visit && t.state === 'visit' && h('p', {}, `Visit on ${t.visit}`), t.cause && h('p', {}, `What was wrong: ${t.cause}`), t.total != null && h('p', {}, `${money(t.total, c.currency)}${t.paid ? ' · paid' : ''}`), thread(t.messages), form([field(`Reply on ${t.ref}`, input('body', { required: true }))], t.state === 'fixed' ? 'It is still broken' : 'Send', (v) => post({ what: 'reply', ticket: t.id, body: v.body })))),
    h('details', { class: 'card' }, h('summary', {}, 'Something else is broken'), form([field('In a few words', input('title', { required: true })), field('What happens?', area('detail', 'What happens?'))], 'Send', (v) => post({ what: 'new', ...v }))), h('p', { class: 'muted' }, `Ring ${c.phone}.`)))
}

function card(t, state, d) {
  const post = async (body) => { await api(`/tickets/${t.id}`, 'POST', body); await state.show() }
  return h('details', { class: 'card', open: state.open === t.id, ontoggle: (e) => { if (e.target.open) state.open = t.id } }, h('summary', {}, `${t.ref} · ${t.title} · ${t.name} `, badge(STATE[t.state], t.late ? 'bad' : t.state === 'fixed' ? 'good' : 'warn'), t.late ? badge('reply late', 'bad') : null), h('p', { class: 'muted' }, `${t.plan} · ${t.email} · ${t.phone} · reply by ${when(t.due)} · ${t.minutes} min logged`), thread(t.messages),
    t.state !== 'fixed' && [form([field('Reply', area('body', 'Reply'))], 'Send reply', (v) => post({ what: 'reply', ...v })), h('div', { class: 'row' }, !t.remote && h('button', { onclick: guard(() => post({ what: 'remote' })) }, 'Tried remotely')),
      t.remote ? form([field('Visit date', input('date', { type: 'date', min: d.today, value: d.today }))], 'Book a visit', (v) => post({ what: 'visit', ...v })) : null,
      form([field('Minutes spent', input('minutes', { type: 'number', min: 1, value: 15 }))], 'Log time', (v) => post({ what: 'time', ...v })),
      form([field('What was wrong, in plain words', area('cause', 'What was wrong, in plain words'))], 'Mark fixed', (v) => post({ what: 'fixed', ...v }))],
    t.state === 'fixed' && h('button', { onclick: guard(() => post({ what: 'paid' })) }, `Mark ${money(t.total, d.currency)} paid`))
}

const admin = () => shell({ root, appName: 'Beacon IT Support', screens: {
  queue: { label: 'Queue', async render(state) { const d = await api('/desk'); return [head('Queue'), d.tickets.map((t) => card(t, state, d)), !d.tickets.length && h('p', { class: 'muted' }, 'Nothing open.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('me')) guard(() => mePage(q.get('me')))()
else guard(site)()
