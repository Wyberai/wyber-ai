import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const month = (m) => new Date(2027, m - 1, 1).toLocaleDateString(undefined, { month: 'long' })
const area = (name, rows, label, value = '') => { const t = h('textarea', { name, rows, 'aria-label': label, required: true }); t.value = value; return t }
const fronds = () => h('div', { class: 'fronds', 'aria-hidden': 'true' }, Array.from({ length: 5 }, (_, i) => h('div', { class: 'frond', style: `--i:${i}` }, Array.from({ length: 9 }, (_, k) => h('i', { style: `--k:${k}` })))))
const STATE = { visit: 'visit booked', survey: 'surveyed', design: 'design sent', changes: 'changes asked', building: 'building', planted: 'planted' }

async function site() {
  const f = await api('/public/firm')
  const jobs = ['Planting design', 'Patio laying', 'Fencing', 'Decking', 'Lawn renewal', 'Drainage', 'Tree work', 'Monthly care']
  const card = (j, hidden) => h('a', { class: 'slab', href: '#visit', 'aria-hidden': String(!!hidden), tabindex: hidden ? '-1' : '0' }, j)
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, f.firm), h('a', { href: '#jobs' }, 'Work'), h('a', { href: '#how' }, 'Process'), h('a', { href: '#visit' }, 'Visit')),
    h('section', { class: 'flip-hero' }, fronds(), h('div', {}, h('h1', {}, 'Gardens that survive a real week'), h('p', {}, 'Designers who also dig, planning for your soil, your shade and how much time you really have.'), h('a', { class: 'cta', href: '#visit' }, 'Book a garden visit'))),
    h('section', { id: 'jobs' }, h('h2', {}, 'Work we do'), h('div', { class: 'marquee' }, h('div', {}, jobs.map((j) => card(j)), jobs.map((j) => card(j, true))))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['We walk the garden', 'Drawing and price', 'Built and planted'].map((x) => h('li', {}, x)))),
    h('section', { id: 'visit', class: 'card' }, h('h2', {}, 'Book a garden visit'), form([field('Day', select('visit', f.visits.map((d) => [d, day(d)]))), field('What do you want from the garden?', area('want', 3, 'What do you want from the garden?')), field('Hours a week you will really give it', input('hours', { type: 'number', min: 0, max: 40, value: 1 })), field('Address', input('address', { required: true })), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Book the visit', async (v) => { const r = await api('/public/gardens', 'POST', v); location.href = `/?garden=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'Team sign-in'), h('span', {}, f.phone))))
}

async function gardenPage(token, given) {
  const g = given ?? await api('/public/garden/' + token)
  const post = async (body) => gardenPage(token, await api('/public/garden/' + token, 'POST', { ...body, version: g.version }))
  const total = g.stages.reduce((n, s) => n + s.price, 0)
  const comment = area('comment', 3, 'What should change')
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, g.firm), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, g.address), badge(STATE[g.state] ?? g.state, g.state === 'planted' ? 'good' : 'warn')), h('p', {}, g.state === 'visit' ? `We visit on ${day(g.visit)}.` : `${g.soil} soil · ${g.shade.toLowerCase()} · ${g.size} m²`)),
    g.design && h('div', { class: 'card stack' }, h('h2', {}, `Design, version ${g.version}`), h('p', { class: 'design' }, g.design), g.stages.map((s) => h('div', { class: 'row between' }, h('span', {}, s.name), h('span', { class: 'row' }, money(s.price, g.currency), s.paid ? badge('paid', 'good') : s.done ? badge('due now', 'warn') : null))), h('div', { class: 'row between' }, h('strong', {}, 'Total'), h('strong', {}, money(total, g.currency))), g.state === 'design' && [h('button', { class: 'primary', onclick: guard(async () => { if (confirm('Accept this design and price?')) await post({ accept: true }) }) }, 'Accept design'), comment, h('button', { onclick: guard(() => post({ accept: false, comment: comment.value })) }, 'Ask for changes')], g.state === 'changes' && h('p', { class: 'muted' }, `You asked: ${g.comment}`)),
    g.plants.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Your planting'), h('p', {}, g.plants.map((p) => `${p.count} × ${p.name}`).join(', ')), g.care.map((c) => h('div', {}, h('strong', {}, month(c.month)), c.jobs.map((j) => h('p', {}, `${j.plant}: ${j.what}`)), !c.jobs.length && h('p', { class: 'muted' }, 'Nothing to do.')))), h('p', { class: 'muted' }, `Questions: ${g.call}.`)))
}

function card(g, state, d) {
  const post = async (body) => { await api(`/gardens/${g.id}`, 'POST', body); await state.show() }
  const early = ['visit', 'survey', 'design', 'changes'].includes(g.state)
  return h('details', { class: 'card stack', open: state.open === g.id, ontoggle: (e) => { if (e.target.open) state.open = g.id } }, h('summary', {}, `${day(g.visit)} · ${g.address} · ${g.name} `, badge(STATE[g.state] ?? g.state, g.state === 'changes' ? 'bad' : 'good')), h('p', {}, g.want), h('p', { class: 'muted' }, `${g.hours} h a week · ${g.phone} · ${g.email}`), g.comment && h('p', { class: 'error' }, `Client asked: ${g.comment}`),
    early && form([h('div', { class: 'row' }, field('Soil', select('soil', d.soils.map((s) => [s, s]), g.soil || 'Loam')), field('Light', select('shade', d.shades.map((s) => [s, s]), g.shade || 'Full sun')), field('Square metres', input('size', { type: 'number', value: g.size || 40 })))], 'Save survey', (v) => post({ ...v, what: 'survey' })),
    g.soil && [h('h3', {}, 'Planting'), g.plants.map((p) => h('div', { class: 'row between' }, `${p.count} × ${p.name}`, h('button', { class: 'ghost', 'aria-label': `Remove ${p.name}`, onclick: guard(() => post({ what: 'unplant', plant: p.id })) }, '×'))), form([h('div', { class: 'row' }, field('Plant', select('name', d.plants.map((n) => [n, n]))), field('How many', input('count', { type: 'number', min: 1, value: 3 })))], 'Add plant', (v) => post({ ...v, what: 'plant' }))],
    g.soil && early && form([field('The design', area('design', 4, 'The design', g.design)), field('Stages, price last', area('stages', 4, 'Stages, price last', g.stages.map((s) => `${s.name} ${s.price / 100}`).join('\n')))], g.version ? 'Send new version' : 'Send design', (v) => post({ ...v, what: 'design' })),
    g.state === 'building' && g.stages.map((s) => h('div', { class: 'row between' }, `${s.name} · ${money(s.price, d.currency)}`, s.paid ? badge('paid', 'good') : h('button', { onclick: guard(() => post({ what: s.done ? 'paid' : 'stage', stage: s.id })) }, s.done ? 'Mark paid' : 'Finished'))),
    h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Close this garden?')) await post({ what: 'close' }) }) }, 'Close'))
}

const admin = () => shell({ root, appName: 'Fernhill Landscaping', screens: {
  leads: { label: 'Designing', async render(state) { const d = await api('/yard'); const list = d.gardens.filter((g) => !['building', 'planted'].includes(g.state)); return [head('Designing'), list.map((g) => card(g, state, d)), !list.length && h('p', { class: 'muted' }, 'Nothing waiting.')] } },
  build: { label: 'Building', async render(state) { const d = await api('/yard'); const list = d.gardens.filter((g) => ['building', 'planted'].includes(g.state)); return [head('Building'), list.map((g) => card(g, state, d)), !list.length && h('p', { class: 'muted' }, 'No jobs on site.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('garden')) guard(() => gardenPage(q.get('garden')))()
else guard(site)()
