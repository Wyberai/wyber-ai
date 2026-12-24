import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })

async function site() {
  const s = await api('/public/space')
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'side', 'aria-label': 'Sections' }, h('strong', {}, s.space), h('a', { href: '#kit' }, 'Machines'), h('a', { href: '#plans' }, 'Ways in'), h('a', { href: '#join' }, 'Induction')),
    h('main', {},
      h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'Borrow a workshop'), h('p', {}, 'Shared benches, a laser cutter and members who will show you the thing you are stuck on.'), h('a', { class: 'cta', href: '#join' }, 'Book an induction')), h('div', { class: 'gear', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'))),
      h('section', { id: 'kit' }, h('h2', {}, 'On the benches'), h('div', { class: 'tilt' }, s.machines.map((m) => h('article', { class: 'card' }, h('h3', {}, m.name), h('p', {}, `${m.shop} shop`), m.out && badge('being looked at', 'bad'))))),
      h('section', { id: 'plans' }, h('h2', {}, 'Ways in'), h('div', { class: 'tilt' }, s.plans.map((p) => h('article', { class: 'card' }, h('h3', {}, p.name), h('p', { class: 'figure' }, `£${p.pounds}`), h('p', {}, `${p.hours[0]}:00 to ${p.hours[1]}:00${p.name === 'Day pass' ? '' : ', monthly'}`))))),
      h('section', {}, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Tour the space', 'Machine induction', 'Build when you like'].map((x) => h('li', {}, x)))),
      h('section', { id: 'join', class: 'card' }, h('h2', {}, 'Book an induction'), form([field('Way in', select('plan', s.plans.map((p) => [p.name, p.name]), 'Full member')), field('First machine', select('machine', s.machines.map((m) => [m.id, m.name]))), field('Day', input('date', { type: 'date', min: s.today, required: true })), field('What do you want to make?', input('interest')), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Ask for it', async (v) => { const r = await api('/public/members', 'POST', v); location.href = `/?bench=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Volunteer sign-in')))))
}

async function benchPage(token, given) {
  const m = given ?? await api('/public/bench/' + token)
  const post = async (body) => benchPage(token, await api('/public/bench/' + token, 'POST', body))
  const usable = m.machines.filter((x) => x.passed && !x.fault)
  const hours = h('div', { class: 'row' })
  const picker = m.active && usable.length > 0 && form([field('Machine', select('machine', usable.map((x) => [x.id, x.name]))), field('Day', input('date', { type: 'date', min: m.today, max: m.last, value: m.today, required: true }))], 'Show free hours', async (q) => { const free = await api(`/public/bench/${token}/free?` + new URLSearchParams(q)); swap(hours, free.length ? free.map((x) => h('button', { onclick: guard(() => post({ what: 'book', ...q, hour: x })) }, `${x}:00`)) : h('p', {}, 'Nothing free that day.')) })
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, m.space), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, m.name), badge(m.active ? `active to ${day(m.until)}` : 'not active', m.active ? 'good' : 'warn')), h('p', {}, `${m.plan} · £${m.pounds} · ${m.hours[0]}:00 to ${m.hours[1]}:00`)),
    m.slots.length > 0 && h('div', { class: 'card stack' }, h('h2', {}, 'Your hours'), m.slots.map((s) => h('div', { class: 'row between' }, `${day(s.date)} ${s.hour}:00 · ${s.machine}`, h('button', { class: 'ghost', 'aria-label': `Cancel ${s.machine} ${s.hour}:00`, onclick: guard(() => post({ what: 'cancel', slot: s.id })) }, 'Cancel')))),
    picker && h('div', { class: 'card stack' }, h('h2', {}, 'Book a machine'), picker, hours),
    h('div', { class: 'card stack' }, h('h2', {}, 'Inductions'), m.machines.map((x) => h('div', { class: 'row between' }, x.name, x.passed ? h('span', { class: 'row' }, badge('inducted', 'good'), !x.fault && h('button', { class: 'ghost', 'aria-label': `Report ${x.name}`, onclick: guard(async () => { const problem = prompt(`What is wrong with the ${x.name}?`); if (problem) await post({ what: 'fault', machine: x.id, problem }) }) }, 'Report a fault'), x.fault && badge('out of use', 'bad')) : x.induction ? badge(day(x.induction), 'warn') : form([input('date', { type: 'date', min: m.today, required: true, 'aria-label': `${x.name} induction day` })], `Ask for ${x.name}`, (v) => post({ what: 'induction', machine: x.id, ...v }))))), h('p', { class: 'muted' }, `Ring ${m.phone}`)))
}

const admin = () => shell({ root, appName: 'Brickyard Makerspace', screens: {
  floor: { label: 'Floor', async render(state) {
    const d = await api('/floor')
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    return [head('Floor'), d.machines.filter((m) => m.fault).map((m) => h('div', { class: 'card row between' }, `${m.name}: ${m.fault}`, h('button', { onclick: guard(() => post(`/machines/${m.id}/fixed`, {})) }, `${m.name} fixed`))),
      h('h2', {}, 'Inductions waiting'), d.inductions.map((i) => h('div', { class: 'card row between' }, `${day(i.date)} · ${i.name} · ${i.machine}`, h('span', { class: 'row' }, i.date <= d.today && h('button', { onclick: guard(() => post(`/inductions/${i.id}`, { passed: true })) }, `Passed: ${i.name}`), h('button', { class: 'ghost', onclick: guard(() => post(`/inductions/${i.id}`, { passed: false })) }, 'Decline')))), !d.inductions.length && h('p', { class: 'muted' }, 'None waiting.'),
      h('h2', {}, 'Booked hours'), d.slots.map((s) => h('div', { class: 'card' }, `${day(s.date)} ${s.hour}:00 · ${s.machine} · ${s.name}`)), !d.slots.length && h('p', { class: 'muted' }, 'Nothing booked.')]
  } },
  members: { label: 'Members', async render(state) { const d = await api('/floor'); return [head('Members'), d.members.map((m) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${m.name} · ${m.plan}`), badge(m.until && m.until >= d.today ? `to ${day(m.until)}` : 'not paid', m.until && m.until >= d.today ? 'good' : 'warn')), h('p', { class: 'muted' }, `${m.email} · ${m.phone}${m.interest ? ` · ${m.interest}` : ''}`), h('div', { class: 'row' }, h('button', { onclick: guard(async () => { await api(`/members/${m.id}`, 'POST', { what: 'paid' }); await state.show() }) }, `Paid: ${m.name}`), m.until && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`End ${m.name}'s membership?`)) { await api(`/members/${m.id}`, 'POST', { what: 'end' }); await state.show() } }) }, 'End')))), !d.members.length && h('p', { class: 'muted' }, 'No members yet.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('bench')) guard(() => benchPage(q.get('bench')))()
else guard(site)()
