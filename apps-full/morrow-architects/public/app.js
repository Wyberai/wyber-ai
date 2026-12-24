import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const area = (name, label) => h('textarea', { name, rows: 3, 'aria-label': label, required: true })
const house = () => { const d = h('div', { class: 'house', 'aria-hidden': 'true' }); d.innerHTML = '<svg viewBox="0 0 220 170"><path class="line" d="M20 160V80L90 30l70 50v80zM160 110h45v50h-45"/><path class="light" d="M55 160v-55h40v55M115 95h28v28h-28M170 122h25v26h-25"/></svg>'; return d }
const STATE = { enquiry: 'site chat booked', sketching: 'sketching', choosing: 'your choice', drawing: 'drawing', planning: 'with the council', approved: 'approved' }

async function site() {
  const s = await api('/public/studio')
  const jobs = ['Feasibility study', 'Rear extension', 'Loft conversion', 'Planning drawings', 'Building regulations', 'Barn conversion', 'Interior layout', 'Site visits']
  swap(root, h('div', { class: 'site' },
    h('section', { class: 'split' }, h('div', {}, h('p', { class: 'eyebrow' }, s.studio), h('h1', {}, 'Extensions that bring the light in'), h('p', {}, 'A two person studio that sketches three honest options, including the cheapest one that works.'), h('a', { class: 'cta', href: '#chat' }, 'Book a site chat')), house()),
    h('section', { id: 'work' }, h('h2', {}, 'What we do'), h('div', { class: 'tilts' }, jobs.map((j) => h('a', { class: 'tilt', href: '#chat' }, j)))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Site conversation', 'Sketch options', 'Drawings for planning and build'].map((x) => h('li', {}, x)))),
    h('section', { id: 'chat', class: 'card' }, h('h2', {}, 'Book a site chat'), form([field('When', select('slot', s.chats.map((c) => [`${c.date}|${c.time}`, `${day(c.date)} at ${c.time}`]))), field('What do you have in mind?', area('want', 'What do you have in mind?')), h('div', { class: 'row' }, field('Stage', select('stage', s.stages.map((x) => [x, x]))), field('Build budget', input('budget', { type: 'number', min: 0, step: 1000, value: 40000 }))), field('Address', input('address', { required: true })), field('Your name', input('client', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Book the chat', async (v) => { const [chat, time] = v.slot.split('|'); const r = await api('/public/projects', 'POST', { ...v, chat, time, budget: toCents(v.budget) }); location.href = `/?project=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'Studio sign-in')),
    h('nav', { class: 'dock', 'aria-label': 'Sections' }, h('a', { href: '#work' }, 'Work'), h('a', { href: '#how' }, 'How'), h('a', { href: '#chat' }, 'Chat'))))
}

async function projectPage(token, given) {
  const p = given ?? await api('/public/project/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, p.studio), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, p.address), badge(STATE[p.state] ?? p.state, p.state === 'approved' ? 'good' : 'warn')), p.state === 'enquiry' && h('p', {}, `We visit ${day(p.chat)} at ${p.time}.`), p.due && !p.decision && h('p', {}, `Lodged ${day(p.submitted)}. Decision usually by ${day(p.due)}.`), p.decision === 'Refused' && h('p', { class: 'error' }, 'The council refused. We are revising the drawings.')),
    p.options.map((o) => h('div', { class: `card stack ${p.chosen === o.id ? 'chosen' : ''}` }, h('h2', {}, o.title), h('p', {}, o.words), h('p', { class: 'figure' }, `about ${money(o.build, p.currency)} to build`), o.build > p.budget && h('p', { class: 'muted' }, `Over your budget of ${money(p.budget, p.currency)}.`), p.state === 'choosing' && h('button', { class: 'primary', onclick: guard(async () => { if (confirm(`Go ahead with ${o.title}?`)) await projectPage(token, await api('/public/project/' + token, 'POST', { what: 'choose', option: o.id })) }) }, 'Choose this'), p.chosen === o.id && badge('your choice', 'good'))),
    p.fees.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Fees'), p.fees.map((f) => h('div', { class: 'row between' }, f.name, h('span', { class: 'row' }, money(f.amount, p.currency), badge(f.paid ? 'paid' : f.done ? 'due now' : 'not yet due', f.paid ? 'good' : f.done ? 'warn' : ''))))), h('p', { class: 'muted' }, 'This address is your project page.')))
}

function card(p, state, d) {
  const post = async (body) => { await api(`/projects/${p.id}`, 'POST', body); await state.show() }
  return h('details', { class: 'card', open: state.open === p.id, ontoggle: (e) => { if (e.target.open) state.open = p.id } }, h('summary', {}, `${p.address} · ${p.client} `, badge(STATE[p.state] ?? p.state, p.overdue ? 'bad' : 'warn'), p.overdue ? badge('decision late', 'bad') : null), h('p', {}, p.want), h('p', { class: 'muted' }, `${p.stage} · budget ${money(p.budget, d.currency)} · ${p.email} · chat ${p.chat} ${p.time}`), p.options.map((o) => h('p', {}, `${o.title}: ${money(o.build, d.currency)}${p.chosen === o.id ? ' (chosen)' : ''}`)),
    ['enquiry', 'sketching'].includes(p.state) && (p.options.length < 3 ? form([field('Option title', input('title', { required: true })), field('What it is', area('words', 'What it is')), field('Build cost', input('build', { type: 'number', required: true }))], 'Add option', (v) => post({ what: 'option', title: v.title, words: v.words, build: toCents(v.build) })) : h('button', { class: 'primary', onclick: guard(() => post({ what: 'send' })) }, 'Send all three')),
    p.state === 'drawing' && form([field('Date lodged', input('date', { type: 'date', value: d.today, max: d.today }))], 'Lodged with council', (v) => post({ what: 'submit', date: v.date })),
    p.state === 'planning' && h('div', { class: 'row' }, h('span', {}, `Due ${day(p.due)}`), h('button', { onclick: guard(() => post({ what: 'decision', decision: 'Approved' })) }, 'Approved'), h('button', { onclick: guard(() => post({ what: 'decision', decision: 'Refused' })) }, 'Refused')),
    h('h3', {}, 'Fees'), p.fees.map((f) => h('div', { class: 'row between' }, `${f.name} · ${money(f.amount, d.currency)}`, f.paid ? badge('paid', 'good') : h('button', { onclick: guard(() => post({ what: f.done ? 'paid' : 'done', fee: f.id })) }, f.done ? 'Mark paid' : 'Stage finished'))), form([h('div', { class: 'row' }, field('Fee stage', input('name', { required: true })), field('Fee', input('amount', { type: 'number', required: true })))], 'Add fee', (v) => post({ what: 'fee', name: v.name, amount: toCents(v.amount) })),
    h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Close this project?')) await post({ what: 'close' }) }) }, 'Close'))
}

const admin = () => shell({ root, appName: 'Morrow Architects', screens: {
  projects: { label: 'Projects', async render(state) { const d = await api('/office'); return [head('Projects'), d.projects.map((p) => card(p, state, d)), !d.projects.length && h('p', { class: 'muted' }, 'No projects yet.')] } },
  money: { label: 'Fees', async render() { const d = await api('/office'); const due = d.projects.flatMap((p) => p.fees.filter((f) => f.done && !f.paid).map((f) => ({ ...f, address: p.address }))); return [head('Fees due'), due.map((f) => h('div', { class: 'card row between' }, `${f.address} · ${f.name}`, money(f.amount, d.currency))), h('p', {}, `Total owing: ${money(due.reduce((n, f) => n + f.amount, 0), d.currency)}`)] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('project')) guard(() => projectPage(q.get('project')))()
else guard(site)()
