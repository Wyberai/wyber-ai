import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const keys = () => h('div', { class: 'keys', 'aria-hidden': 'true' }, Array.from({ length: 14 }, (_, i) => h('i', { style: `--i:${i}`, class: [1, 2, 4, 5, 6].includes(i % 7) ? 'sharp' : '' })))
// Looks up free times and draws them as buttons.
function picker(base, onPick) {
  const times = h('div', { class: 'row', 'aria-live': 'polite' })
  const look = async (q) => { const list = await api('/public/gaps?' + new URLSearchParams(q)); swap(times, list.length ? list.map((g) => h('button', { type: 'button', onclick: guard(() => onPick({ ...q, start: g.start, time: g.time })) }, g.time)) : h('p', {}, 'Nothing free that day.')) }
  return { times, look }
}

async function site() {
  const s = await api('/public/tuner')
  const next = h('div', { 'aria-live': 'polite' })
  const details = (q) => swap(next, h('div', { class: 'card stack' }, h('h3', {}, `${q.service}, ${day(q.date)} at ${q.time}`), form([field('Piano', select('kind', s.kinds.map((k) => [k, k]))), field('Make, if you know it', input('make')), field('Recital date, if there is one', input('recital', { type: 'date', min: q.date })), field('Your name', input('name', { required: true })), field('Address', input('address', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Book the visit', async (v) => { const r = await api('/public/visits', 'POST', { ...v, service: q.service, date: q.date, start: q.start }); location.href = `/?piano=${r.token}` })))
  const p = picker(s, details)
  const names = s.services.map((x) => x.name)
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'rail', 'aria-label': 'Sections' }, h('strong', {}, s.tuner), h('a', { href: '#work' }, 'Work'), h('a', { href: '#how' }, 'How'), h('a', { href: '#book' }, 'Book')),
    h('main', {},
      h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'In tune before the recital'), h('p', {}, 'A trained tuner and technician who will tell you when a piano is not worth spending on.'), h('a', { class: 'cta', href: '#book' }, 'Book a tuning')), keys()),
      h('section', { id: 'work' }, h('h2', {}, 'The work'), h('div', { class: 'marquee' }, h('ul', {}, [...names, ...names].map((n, i) => h('li', { 'aria-hidden': String(i >= names.length) }, h('strong', {}, n), h('span', {}, `from ${money(s.services.find((x) => x.name === n).price, s.currency)}`)))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Book a visit', 'Tune and check', 'Honest advice on repairs'].map((x) => h('li', {}, x)))),
      h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Find a time'), form([field('Service', select('service', names.map((n) => [n, n]))), field('Date', input('date', { type: 'date', min: s.today, required: true }))], 'Show times', p.look), p.times, next),
      h('footer', {}, h('a', { href: '/?admin' }, 'Tuner sign-in')))))
}

async function pianoPage(token, given) {
  const p = given ?? await api('/public/piano/' + token)
  const post = async (body) => pianoPage(token, await api('/public/piano/' + token, 'POST', body))
  const booked = p.visits.find((v) => v.state === 'booked')
  const again = picker(p, (q) => post({ what: 'book', ...q }))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, p.tuner), h('div', { class: 'card stack' }, h('h2', {}, `${p.name}'s ${p.make || p.kind.toLowerCase()} ${p.make ? p.kind.toLowerCase() : 'piano'}`), h('p', {}, p.address), p.due && h('p', { class: 'figure' }, `Next tuning due ${day(p.due)}`), form([field('Remind me every (months)', input('every', { type: 'number', min: 3, max: 24, value: p.every }))], 'Save', (v) => post({ what: 'every', ...v }))),
    booked ? h('div', { class: 'card stack' }, h('h2', {}, 'Booked'), h('p', {}, `${booked.service} · ${day(booked.date)} at ${booked.time} · ${money(booked.price, p.currency)}`), booked.recital && h('p', {}, `Recital ${day(booked.recital)}`), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this visit?')) await post({ what: 'cancel', visit: booked.id }) }) }, 'Cancel visit')) : h('div', { class: 'card stack' }, h('h2', {}, 'Book again'), form([field('Service', select('service', p.services.map((n) => [n, n]))), field('Date', input('date', { type: 'date', min: p.today, required: true }))], 'Show times', again.look), again.times),
    p.visits.filter((v) => v.state === 'done').map((v) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${day(v.date)} · ${v.service}`), badge(v.verdict, v.verdict.startsWith('Sound') ? 'good' : 'warn')), h('p', {}, v.report), h('p', { class: 'muted' }, `Arrived ${v.cents > 0 ? '+' : ''}${v.cents} cents · humidity ${v.humidity}%${v.humidity < 40 || v.humidity > 60 ? ' (aim for 40 to 60)' : ''}`))), h('p', { class: 'muted' }, `Ring ${p.phone}`)))
}

const admin = () => shell({ root, appName: 'Maplewood Piano Tuning', screens: {
  round: { label: 'Round', async render(state) {
    const d = await api('/round')
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    return [head('Round'), d.visits.map((v) => h('details', { class: 'card', open: state.open === v.id, ontoggle: (e) => { if (e.target.open) state.open = v.id } }, h('summary', {}, `${day(v.date)} ${v.time} · ${v.name} · ${v.service} `, v.recital ? badge(`recital ${day(v.recital)}`, 'bad') : null), h('p', { class: 'muted' }, `${v.address} · ${v.phone} · ${v.make} ${v.kind} · ${money(v.price, d.currency)}`),
      v.date <= d.today && form([h('div', { class: 'row' }, field('Cents from pitch', input('cents', { type: 'number', required: true })), field('Humidity %', input('humidity', { type: 'number', required: true }))), field('What you found', h('textarea', { name: 'report', rows: 3, required: true })), field('Verdict', select('verdict', d.verdicts.map((x) => [x, x])))], 'Finish visit', (x) => post(`/visits/${v.id}`, { what: 'done', ...x })),
      h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this visit?')) await post(`/visits/${v.id}`, { what: 'cancel' }) }) }, 'Cancel'))), !d.visits.length && h('p', { class: 'muted' }, 'Nothing booked.'),
      d.due.length > 0 && h('h2', {}, 'Due for tuning'), d.due.map((p) => h('div', { class: 'card row between' }, `${p.name} · due ${day(p.due)}`, h('button', { onclick: guard(() => post(`/pianos/${p.id}/remind`, {})) }, `Remind ${p.name}`))),
      d.owed.length > 0 && h('h2', {}, 'To be paid'), d.owed.map((v) => h('div', { class: 'card row between' }, `${v.name} · ${day(v.date)} · ${money(v.price, d.currency)}`, h('button', { onclick: guard(() => post(`/visits/${v.id}`, { what: 'paid' })) }, `Paid: ${v.name}`)))]
  } },
  pianos: { label: 'Pianos', async render() { const d = await api('/round'); return [head('Pianos'), d.pianos.map((p) => h('div', { class: 'card' }, h('strong', {}, `${p.name} · ${p.make} ${p.kind}`), p.visits.filter((v) => v.state === 'done').map((v) => h('p', { class: 'muted' }, `${day(v.date)} · ${v.cents} cents · ${v.humidity}% · ${v.verdict}`)))), !d.pianos.length && h('p', { class: 'muted' }, 'No pianos yet.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('piano')) guard(() => pianoPage(q.get('piano')))()
else guard(site)()
