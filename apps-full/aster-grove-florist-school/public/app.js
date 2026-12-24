import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long' })
const bloom = (hue) => { const d = h('div', { class: 'bloom', 'aria-hidden': 'true', style: `--h:${hue}` }); d.append(...Array.from({ length: 8 }, (_, i) => h('i', { style: `--i:${i}` }))); return d }

async function site() {
  const s = await api('/public/school')
  const out = h('div', { 'aria-live': 'polite' })
  const open = (c) => { swap(out, h('div', { class: 'card stack' }, h('h3', {}, `${c.course}, ${day(c.date)} at ${c.time}`), h('p', {}, c.left > 0 ? `${c.left} place${c.left > 1 ? 's' : ''} left` : 'Full. Join the waiting list.'), form([field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Allergies or anything we should know', input('note'))], c.left > 0 ? 'Take the place' : 'Join the list', async (v) => { const r = await api('/public/places', 'POST', { ...v, class: c.id }); location.href = `/?place=${r.token}` }))); out.scrollIntoView({ block: 'nearest' }) }
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('nav', {}, h('a', { href: '#courses' }, 'Courses'), h('a', { href: '#dates' }, 'Dates'), h('a', { href: '#how' }, 'How')), h('strong', {}, s.school)),
    h('main', {},
      h('section', { class: 'hero' }, h('div', { class: 'mosaic' }, bloom(330), bloom(45), bloom(265), bloom(12)), h('div', {}, h('h1', {}, 'Learn to make it stand up'), h('p', {}, 'A teaching studio with eight places a class and buckets of whatever is best that week.'), h('a', { class: 'cta', href: '#dates' }, 'Book a place'))),
      h('section', { id: 'courses' }, h('h2', {}, 'Courses'), h('div', { class: 'grid' }, s.courses.map((c) => h('article', { class: 'tile' }, h('h3', {}, c.name), h('p', {}, `${c.kind}${c.weeks > 1 ? ` · ${c.weeks} weeks` : ''}`), h('b', {}, money(c.price, s.currency)))))),
      h('section', { id: 'dates' }, h('h2', {}, 'Coming up'), s.classes.length ? h('ul', { class: 'dates' }, s.classes.map((c) => h('li', { class: 'card' }, h('span', {}, h('strong', {}, `${day(c.date)} ${c.time}`), ` ${c.course}${c.flowers ? ` · ${c.flowers}` : ''}`), h('button', { onclick: () => open(c) }, c.left > 0 ? `Book (${c.left} left)` : 'Waiting list')))) : h('p', {}, 'New dates soon.'), out),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Choose a course', 'Flowers provided', 'Take your work home'].map((x) => h('li', {}, x)))),
      h('footer', {}, `Ring ${s.phone} · `, h('a', { href: '/?admin' }, 'Studio sign-in')))))
}

async function placePage(token, given) {
  const p = given ?? await api('/public/place/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, p.school), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, p.course), badge({ booked: 'your place', waiting: `waiting, number ${p.waiting}`, cancelled: 'cancelled' }[p.state], p.state === 'cancelled' ? 'bad' : p.state === 'waiting' ? 'warn' : 'good')), h('p', {}, `${day(p.date)} at ${p.time}${p.weeks > 1 ? ` and weekly until ${day(p.until)}` : ''}`), p.flowers && h('p', {}, `This week: ${p.flowers}`), h('p', { class: 'figure' }, money(p.price, p.currency)), h('p', { class: 'muted' }, p.paid ? 'Paid' : p.state === 'booked' ? 'Please pay before the first class' : ''), p.weeks > 1 && h('p', {}, `Attended ${p.attended} of ${p.weeks}`), p.canCancel && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Give up this place?')) await placePage(token, await api(`/public/place/${token}/cancel`, 'POST', {})) }) }, 'Cancel my place')),
    p.certificate && h('div', { class: 'card certificate' }, h('p', {}, p.school), h('h2', {}, 'Certificate of completion'), h('p', { class: 'figure' }, p.name), h('p', {}, `${p.course}, ${p.weeks} weeks, to ${day(p.until)}`), h('button', { onclick: () => print() }, 'Print certificate')), h('p', { class: 'muted' }, `Ring ${p.phone}`)))
}

const admin = () => shell({ root, appName: 'Aster Grove Florist School', screens: {
  classes: { label: 'Classes', async render(state) {
    const d = await api('/studio')
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    return [head('Classes'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Course', select('course', d.courses.map((c) => [c, c]))), field('First date', input('date', { type: 'date', required: true })), field('Time', input('time', { type: 'time', value: '18:30', required: true })), field('Flowers', input('flowers')))], 'Add class', (v) => post('/classes', v))),
      d.classes.map((c) => h('details', { class: 'card', open: state.open === c.id, ontoggle: (e) => { if (e.target.open) state.open = c.id } }, h('summary', {}, `${day(c.date)} ${c.time} · ${c.course} `, badge(`${c.people.filter((p) => p.state === 'booked').length} of ${c.seats}`, 'good'), c.people.some((p) => p.state === 'waiting') ? badge(`${c.people.filter((p) => p.state === 'waiting').length} waiting`, 'warn') : null),
        c.people.map((p) => h('div', { class: 'row between' }, h('span', {}, `${p.name} · ${p.phone}${p.note ? ` · ${p.note}` : ''}`, p.state === 'waiting' ? ' · waiting' : p.paid ? ' · paid' : ' · unpaid', c.weeks > 1 ? ` · ${p.attended}/${c.weeks}` : ''), h('span', { class: 'row' }, p.state === 'booked' && !p.paid && h('button', { onclick: guard(() => post(`/places/${p.id}`, { what: 'paid' })) }, `Paid: ${p.name}`), p.state === 'booked' && c.date <= d.today && h('button', { onclick: guard(() => post(`/places/${p.id}`, { what: 'attended' })) }, `Here: ${p.name}`), h('button', { class: 'ghost', 'aria-label': `Remove ${p.name}`, onclick: guard(async () => { if (confirm(`Remove ${p.name}?`)) await post(`/places/${p.id}`, { what: 'remove' }) }) }, 'Remove')))),
        h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this class and tell everyone?')) await post(`/classes/${c.id}/cancel`, {}) }) }, 'Cancel class'))), !d.classes.length && h('p', { class: 'muted' }, 'No classes yet.')]
  } },
  flowers: { label: 'Flower order', async render() { const d = await api('/studio'); return [head('Flowers for the next week'), d.order.map((o) => h('div', { class: 'card row between' }, `${day(o.date)} · ${o.course} · ${o.people} coming · ${o.flowers || 'choose flowers'}`, badge(`${o.stems} stems`, 'good'))), !d.order.length && h('p', { class: 'muted' }, 'Nothing to order.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('place')) guard(() => placePage(q.get('place')))()
else guard(site)()
