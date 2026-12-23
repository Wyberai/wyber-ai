import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
const tone = { waiting: 'warn', offered: '', enrolled: 'good', declined: 'bad', left: 'bad', space: 'good', few: 'warn', full: 'bad' }
const tree = () => { const d = h('div', { class: 'tree', 'aria-hidden': 'true' }); d.innerHTML = '<svg viewBox="0 0 220 220"><path class="trunk" d="M98 205c6-30 6-55 2-78h20c-4 23-4 48 2 78z"/><g class="leaves"><circle cx="110" cy="80" r="56"/><circle cx="68" cy="106" r="38"/><circle cx="152" cy="106" r="38"/></g><g class="acorns"><ellipse cx="80" cy="92" rx="7" ry="10"/><ellipse cx="140" cy="78" rx="7" ry="10"/><ellipse cx="112" cy="122" rx="7" ry="10"/></g></svg>'; return d }

async function site() {
  const n = await api('/public/nursery')
  const box = h('div', {})
  box.append(form([field('Your name', input('parent', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Child’s name', input('name', { required: true })), h('div', { class: 'row two' }, field('Date of birth', input('born', { type: 'date', max: n.today, required: true })), field('Start date', input('start', { type: 'date', min: n.today, required: true }))), h('fieldset', {}, h('legend', {}, 'Days'), WEEK.map((w) => h('label', { class: 'tick' }, h('input', { type: 'checkbox', name: 'day', value: w }), w))), field('Visit us', select('visit', [['', 'Ring me to arrange'], ...n.visits.map((v) => [v, v])])), field('Allergies or anything we should know', input('care'))], 'Arrange a visit', async (v) => { const r = await api('/public/children', 'POST', { ...v, days: [...box.querySelectorAll('input[name=day]:checked')].map((x) => x.value) }); location.href = `/?child=${r.token}` }))
  swap(root, h('div', { class: 'site' },
    h('header', { class: 'top' }, h('strong', {}, n.nursery), h('a', { href: '#rooms' }, 'Rooms'), h('a', { href: '#how' }, 'Settling in'), h('a', { href: '#visit' }, 'Visit')),
    h('section', { class: 'hero' }, tree(), h('div', {}, h('h1', {}, 'Muddy knees and calm afternoons'), h('p', {}, 'A nursery with a real garden, a cook on site and the same key person for your child all year.'), h('a', { class: 'cta', href: '#visit' }, 'Arrange a visit'))),
    h('section', { id: 'rooms' }, h('h2', {}, 'Rooms and spaces'), h('div', { class: 'tilts' }, n.rooms.map((r) => h('div', { class: 'tilt' }, h('h3', {}, r.name), h('p', {}, `${r.from} to ${r.to} months · ${money(r.per_day, n.currency)} a day`), h('div', { class: 'days' }, r.days.map((d) => h('span', { class: d.space }, h('b', {}, d.day), d.space))))))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Visit us', 'Settle in slowly', 'Daily notes home'].map((s) => h('li', {}, s)))),
    h('section', { id: 'visit', class: 'card' }, h('h2', {}, 'Arrange a visit'), box),
    h('footer', {}, h('a', { href: '/?admin' }, 'Staff sign-in'))))
}

async function childPage(token, given) {
  const c = given ?? await api('/public/child/' + token)
  const answer = (accept) => guard(async () => { if (!confirm(accept ? 'Accept this place?' : 'Turn the place down?')) return; await childPage(token, await api('/public/child/' + token, 'POST', { accept })) })
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, c.nursery), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, c.name), badge(c.state, tone[c.state])), h('p', {}, `${c.room} · ${c.days.join(', ')} · from ${c.start}`), c.visit && c.state === 'waiting' && h('p', {}, `Your visit: ${c.visit}`), c.monthly !== null && h('p', {}, `${money(c.monthly, c.currency)} a month`), c.state === 'offered' && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: answer(true) }, 'Accept the place'), h('button', { onclick: answer(false) }, 'Turn it down'))), c.diary.map((d) => h('div', { class: 'card' }, h('h3', {}, d.date), d.ate && h('p', {}, `Ate: ${d.ate}`), d.slept && h('p', {}, `Slept: ${d.slept}`), h('p', {}, d.note), h('small', { class: 'muted' }, d.who))), h('p', { class: 'muted' }, `This address is private to your family. Questions: ${c.phone}.`)))
}

const admin = () => shell({ root, appName: 'Little Acorns Nursery', screens: {
  rooms: { label: 'Rooms', async render(state) {
    const d = await api('/nursery')
    const own = state.me.role === 'owner'
    return [head('Rooms'), d.rooms.map((r) => h('div', { class: 'card stack' }, h('h2', {}, r.name), h('div', { class: 'days' }, r.free.map((f) => h('span', { class: f.n > 2 ? 'space' : f.n > 0 ? 'few' : 'full' }, h('b', {}, f.day), `${f.n} free`))), d.children.filter((c) => c.room === r.id && c.state === 'enrolled').map((c) => h('details', { open: state.open === c.id, ontoggle: (e) => { if (e.target.open) state.open = c.id } }, h('summary', {}, `${c.name} · ${c.days.join(' ')}${c.care ? ' · ⚠ ' + c.care : ''}`), form([field('Ate', input('ate')), field('Slept', input('slept')), field('Note home', input('note', { required: true }))], 'Save today’s note', async (v) => { await api(`/children/${c.id}`, 'POST', { ...v, what: 'note' }); await state.show() }), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`${c.name} is leaving?`)) { await api(`/children/${c.id}`, 'POST', { what: 'leave' }); await state.show() } }) }, 'Leaving'))), own && form([h('div', { class: 'row' }, field('Places', input('places', { type: 'number', value: r.places })), field('Day fee', input('per_day', { type: 'number', step: '0.01', value: r.per_day / 100 })))], 'Save room', async (v) => { await api(`/rooms/${r.id}`, 'POST', { places: v.places, per_day: toCents(v.per_day) }); await state.show() })))]
  } },
  list: { label: 'Waiting', async render(state) {
    const d = await api('/nursery')
    const list = d.children.filter((c) => c.state !== 'enrolled')
    return [head('Waiting list'), list.map((c) => h('div', { class: 'card row between' }, h('span', {}, `${c.name} · ${c.age} months · ${c.room_name} · ${c.days.join(' ')} from ${c.start} · ${c.parent}, ${c.email}${c.visit ? ` · visit ${c.visit}` : ''}`), h('span', { class: 'row' }, badge(c.state, tone[c.state]), c.state === 'waiting' && badge(c.fits ? 'fits now' : 'no space yet', c.fits ? 'good' : 'bad'), c.fits && h('button', { class: 'primary', onclick: guard(async () => { await api(`/children/${c.id}`, 'POST', { what: 'offer' }); await state.show() }) }, 'Offer place')))), !list.length && h('p', { class: 'muted' }, 'No one waiting.')]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('child')) guard(() => childPage(q.get('child')))()
else guard(site)()
