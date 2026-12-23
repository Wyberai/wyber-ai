import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const wheel = () => { const d = h('div', { class: 'wheel', 'aria-hidden': 'true' }); d.innerHTML = '<svg viewBox="0 0 200 180"><path class="pot" d="M70 40h60c-6 14-4 20 6 32 18 24 10 58-12 66H76c-22-8-30-42-12-66 10-12 12-18 6-32z"/><path class="ring" d="M58 90h84M54 108h92M62 126h76"/><ellipse cx="100" cy="150" rx="80" ry="14"/></svg>'; return d }

async function site() {
  const s = await api('/public/studio')
  const run = select('run', s.runs.filter((r) => r.left > 0).map((r) => [r.id, `${r.name} · ${day(r.date)} ${r.time} · ${r.left} free`]))
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, s.studio), h('nav', {}, h('a', { href: '#courses' }, 'Courses'), h('a', { href: '#how' }, 'How'), h('a', { href: '#book' }, 'Book'))),
    h('section', { class: 'giant' }, h('h1', {}, 'Throw something lopsided and love it'), wheel(), h('p', {}, 'A light studio by the marsh with ten wheels, two kilns and a kettle that is never cold.'), h('a', { class: 'cta', href: '#book' }, 'Book a wheel')),
    h('section', { id: 'courses' }, h('h2', {}, 'Courses'), h('div', { class: 'grid' }, s.courses.map((c, i) => h('button', { class: 'course', onclick: () => { const r = s.runs.find((x) => x.course === c.id && x.left > 0); if (r) run.value = r.id; document.getElementById('book').scrollIntoView({ behavior: 'smooth' }) } }, h('em', {}, String(i + 1).padStart(2, '0')), h('strong', {}, c.name), h('small', {}, `${c.level}${c.weeks > 1 ? ` · ${c.weeks} weeks` : ''}`), h('span', {}, money(c.price, s.currency)))))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Pick a course', 'Make your pots', 'Collect them glazed'].map((x) => h('li', {}, x)))),
    h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Book a wheel'), form([field('Date', run), field('People', input('people', { type: 'number', min: 1, max: 10, value: 1 })), field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Book a wheel', async (v) => { const r = await api('/public/seats', 'POST', v); location.href = `/?seat=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'Studio sign-in'))))
}

async function seatPage(token, given) {
  const s = given ?? await api('/public/seat/' + token)
  const post = async (body) => seatPage(token, await api('/public/seat/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, s.studio), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, s.course), badge(s.state, s.state === 'booked' ? 'good' : 'bad')), h('p', {}, `${day(s.date)} at ${s.time} · ${s.people} person(s) · ${money(s.total, s.currency)} ${s.paid ? 'paid' : 'to pay on the day'}`), h('p', {}, 'Scratch this into the base of each pot:'), h('p', { class: 'mark' }, s.code), s.state === 'booked' && s.date > s.today && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel your booking?')) await post({ what: 'cancel' }) }) }, 'Cancel booking')),
    s.pots.map((p) => { const g = select('glaze', [['', 'Choose a glaze'], ...s.glazes.map((x) => [x, x])], p.glaze); g.setAttribute('aria-label', `Glaze for ${p.what}`); g.addEventListener('change', guard(() => post({ what: 'glaze', pot: p.id, glaze: g.value }))); return h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, p.what), badge(p.stage_name, p.stage === 3 ? 'good' : '')), h('div', { class: 'kiln' }, [0, 1, 2, 3].map((i) => h('i', { class: i <= p.stage ? 'on' : '' }))), p.stage < 2 ? g : h('small', {}, p.glaze)) }), !s.pots.length && h('p', { class: 'muted' }, 'Your pots will appear here after the class.')))
}

const admin = () => shell({ root, appName: 'Saltmarsh Pottery', screens: {
  classes: { label: 'Classes', async render(state) {
    const d = await api('/studio')
    return [head('Classes'), d.runs.map((r) => h('details', { class: 'card', open: state.open === r.id, ontoggle: (e) => { if (e.target.open) state.open = r.id } }, h('summary', {}, `${day(r.date)} ${r.time} · ${r.name} · ${r.wheels - r.left}/${r.wheels}`), r.seats.map((s) => h('div', { class: 'row between' }, h('span', {}, `${s.code} · ${s.name} × ${s.people}`), h('button', { onclick: guard(async () => { await api(`/seats/${s.id}`, 'POST', {}); await state.show() }) }, s.paid ? 'Paid ✓' : 'Mark paid'))), !r.seats.length && h('p', { class: 'muted' }, 'No one yet.'))), state.me.role === 'owner' && h('div', { class: 'card' }, h('h2', {}, 'Add a date'), form([field('Course', select('course', [...new Map(d.runs.map((r) => [r.course, r.name]))])), field('Date', input('date', { type: 'date', required: true })), field('Time', input('time', { type: 'time', value: '18:30' }))], 'Add date', async (v) => { await api('/runs', 'POST', v); await state.show() }))]
  } },
  shelf: { label: 'Kiln shelf', async render(state) {
    const d = await api('/studio')
    const picked = new Set()
    return [head('Kiln shelf', h('button', { class: 'primary', onclick: guard(async () => { await api('/fire', 'POST', { pots: [...picked] }); await state.show() }) }, 'Move to next stage')), d.stages.slice(0, 4).map((name, i) => h('div', { class: 'card' }, h('h2', {}, `${name} (${d.pots.filter((p) => p.stage === i).length})`), d.pots.filter((p) => p.stage === i).map((p) => h('label', { class: 'row' }, h('input', { type: 'checkbox', onchange: (e) => (e.target.checked ? picked.add(p.id) : picked.delete(p.id)) }), `${p.code} · ${p.name} · ${p.what}${p.glaze ? ` · ${p.glaze}` : ' · no glaze yet'}`)))), h('div', { class: 'card' }, h('h2', {}, 'Log a pot'), d.bench.length ? form([field('Maker', select('seat', d.bench.map((s) => [s.id, `${s.code} · ${s.name}`]))), field('What is it', input('what', { required: true })), field('Glaze', select('glaze', [['', 'Maker will choose'], ...d.glazes.map((g) => [g, g])]))], 'Log pot', async (v) => { await api('/pots', 'POST', v); await state.show() }) : h('p', { class: 'muted' }, 'Pots are logged against a booking.'))]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('seat')) guard(() => seatPage(q.get('seat')))()
else guard(site)()
