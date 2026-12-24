import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const area = (name, label, value = '') => { const t = h('textarea', { name, rows: 3, 'aria-label': label, required: true }); t.value = value; return t }
const door = () => h('div', { class: 'door', 'aria-hidden': 'true' }, h('i'), h('u'), h('b'))

async function site() {
  const s = await api('/public/agency')
  swap(root, h('div', { class: 'site' },
    h('section', { class: 'split' }, h('div', {}, h('p', { class: 'eyebrow' }, s.agency), h('h1', {}, 'The same friendly face at the door'), h('p', {}, 'A local care provider with small rotas, so people see two or three carers and not twenty.'), h('a', { class: 'cta', href: '#ask' }, 'Ask about care')), door()),
    h('section', { id: 'help' }, h('h2', {}, 'How we help'), h('div', { class: 'marquee' }, h('div', {}, s.needs.concat(s.needs).map((n, i) => h('span', { 'aria-hidden': String(i >= s.needs.length) }, n))))),
    h('section', { id: 'how' }, h('h2', {}, 'How it starts'), h('ol', { class: 'steps' }, ['A home visit to listen', 'A matched carer', 'Family updates'].map((x) => h('li', {}, x)))),
    h('section', { id: 'ask', class: 'card' }, h('h2', {}, 'Ask about care'), form([field('What would help most?', select('need', s.needs.map((n) => [n, n]))), field('Who is it for?', input('person', { required: true })), field('Their address', input('home', { required: true })), field('Your name', input('contact', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Ask us', async (v) => { const r = await api('/public/clients', 'POST', v); location.href = `/?family=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'Team sign-in'), h('span', {}, s.phone)),
    h('nav', { class: 'dock', 'aria-label': 'Sections' }, h('a', { href: '#help' }, 'Help'), h('a', { href: '#how' }, 'Start'), h('a', { href: '#ask' }, 'Ask'))))
}

async function familyPage(token) {
  const f = await api('/public/family/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, f.agency), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, f.person), badge(f.state === 'care' ? 'care in place' : f.state === 'ended' ? 'ended' : 'we will ring you', f.state === 'care' ? 'good' : 'warn')), f.carers.length > 0 && h('p', {}, `Carers: ${f.carers.join(', ')}`)),
    f.visits.map((v) => h('div', { class: 'card' }, h('div', { class: 'row between' }, h('strong', {}, `${day(v.date)} ${v.time} · ${v.kind}`), badge(v.left_ ? 'done' : v.arrived ? 'here now' : 'planned', v.left_ ? 'good' : v.arrived ? 'warn' : '')), h('p', {}, `${v.carer} · ${v.minutes} minutes`), v.note && h('p', {}, v.note))), h('p', { class: 'muted' }, `Ring ${f.phone}. Keep this address to the family.`)))
}

function card(c, state, d) {
  const post = async (body) => { await api(`/clients/${c.id}`, 'POST', body); await state.show() }
  return h('details', { class: 'card', open: state.open === c.id, ontoggle: (e) => { if (e.target.open) state.open = c.id } }, h('summary', {}, `${c.person} · ${c.need} `, badge(c.state, c.state === 'care' ? 'good' : 'warn')), h('p', { class: 'muted' }, `${c.home} · ${c.contact} ${c.phone}`), h('p', {}, h('a', { href: `/?family=${c.token}`, target: '_blank', rel: 'noopener' }, 'Family page')),
    c.state !== 'care' && form([field('Care notes for carers', area('care', 'Care notes for carers', c.care))], 'Start care', (v) => post({ what: 'start', care: v.care })),
    c.state === 'care' && [h('p', {}, c.care), h('h3', {}, `Team (${c.team.length} of 3)`), c.team.map((k) => h('div', { class: 'row between' }, k.name, h('button', { class: 'ghost', 'aria-label': `Remove ${k.name}`, onclick: guard(() => post({ what: 'remove', carer: k.id })) }, '×'))), c.team.length < 3 && d.carers.length > 0 && form([field('Add carer', select('carer', d.carers.map((k) => [k.id, k.name])))], 'Add', (v) => post({ what: 'add', carer: v.carer })),
      c.team.length > 0 && form([h('div', { class: 'row' }, field('Carer', select('carer', c.team.map((k) => [k.id, k.name]))), field('Visit', select('kind', d.needs.map((n) => [n, n]), c.need))), h('div', { class: 'row' }, field('Date', input('date', { type: 'date', min: d.today, value: d.today })), field('Time', input('time', { type: 'time', value: '09:00' })), field('Minutes', input('minutes', { type: 'number', value: 45 })), field('Weeks', input('weeks', { type: 'number', min: 1, max: 8, value: 1 })))], 'Roster', (v) => post({ what: 'roster', ...v })),
      c.upcoming.map((v) => h('div', { class: 'row between' }, `${day(v.date)} ${v.time} · ${v.carer} · ${v.kind}`, h('button', { class: 'ghost', 'aria-label': 'Remove visit', onclick: guard(() => post({ what: 'unroster', visit: v.id })) }, '×')))],
    h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`End care for ${c.person}?`)) await post({ what: 'end' }) }) }, 'End'))
}

const admin = () => shell({ root, appName: 'Silverbirch Care at Home', screens: {
  today: { label: 'Today', async render(state) {
    const d = await api('/rota')
    const post = async (v, body) => { await api(`/visits/${v.id}`, 'POST', body); await state.show() }
    return [head('Today'), d.todays.map((v) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${v.time} · ${v.person} · ${v.carer}`), badge(v.left_ ? 'done' : v.arrived ? 'in the home' : 'due', v.concern ? 'bad' : v.left_ ? 'good' : 'warn')), h('p', { class: 'muted' }, `${v.home} · ${v.kind} · ${v.minutes} min`), h('p', {}, v.care), v.note && h('p', {}, `Note: ${v.note}`), !v.arrived && h('button', { onclick: guard(() => post(v, { what: 'arrive' })) }, 'Clock in'), v.arrived && !v.left_ && form([field('What happened', area('note', 'What happened')), h('label', { class: 'row' }, input('concern', { type: 'checkbox' }), 'Something worries me')], 'Clock out', (x) => post(v, { what: 'leave', note: x.note, concern: !!x.concern })))), !d.todays.length && h('p', { class: 'muted' }, 'No visits today.')]
  } },
  people: { label: 'People', async render(state) { const d = await api('/rota'); return [head('People'), d.clients.map((c) => card(c, state, d)), !d.clients.length && h('p', { class: 'muted' }, 'No enquiries yet.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { const d = await api('/rota'); return [head('Admin'), h('div', { class: 'card' }, h('h2', {}, 'Carers'), d.carers.map((k) => h('p', {}, `${k.name} · check valid to ${k.checked}`)), form([field('Name', input('name', { required: true })), field('Background check valid until', input('checked', { type: 'date', required: true }))], 'Save carer', async (v) => { await api('/carers', 'POST', v); await state.show() })), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('family')) guard(() => familyPage(q.get('family')))()
else guard(site)()
