import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const cabinets = () => h('div', { class: 'run', 'aria-hidden': 'true' }, Array.from({ length: 6 }, (_, i) => h('i', { style: `--i:${i}` })))
const tone = { visit: 'warn', quoted: '', booked: 'good', fitted: 'good' }
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })

async function site() {
  const w = await api('/public/workshop')
  const service = select('service', w.services.map((s) => [s.id, s.name]), w.services[0].id)
  const metres = input('metres', { type: 'range', min: 1, max: 12, step: 0.5, value: 4, 'aria-label': 'Wall run in metres' })
  const finish = select('finish', w.finishes.map((f) => [f, f]), w.finishes[0])
  const figure = h('p', { class: 'figure', 'aria-live': 'polite' }), length = h('span', {})
  const price = guard(async () => { length.textContent = `${metres.value} m of cabinets`; const e = await api(`/public/estimate?service=${service.value}&metres=${metres.value}&finish=${encodeURIComponent(finish.value)}`); figure.textContent = `${money(e.low, w.currency)} to ${money(e.high, w.currency)}` })
  for (const c of [service, metres, finish]) c.addEventListener('input', price)
  price()
  const when = select('when', w.visits.map((v) => [`${v.date}|${v.slot}`, `${day(v.date)} at ${v.slot}`]))
  const enquiry = form([field('What would you like?', service), field('Finish', finish), field('Wall run', metres), length, figure, field('Visit time', when), field('Tell us about the room', h('textarea', { name: 'room', rows: 3 })), field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { type: 'tel', required: true }))], 'Book a design visit', async (v) => { const [date, slot] = v.when.split('|'); const r = await api('/public/projects', 'POST', { ...v, date, slot }); location.href = `/?project=${r.token}` })
  swap(root, h('div', { class: 'site' },
    h('section', { class: 'hero' }, h('p', { class: 'eyebrow' }, w.workshop), h('h1', {}, 'Cabinets built around how you cook'), h('p', {}, 'A four person joinery shop making painted and oak kitchens, with drawings and a fixed price before any timber is cut.'), cabinets()),
    h('section', { id: 'work' }, h('h2', {}, 'What we make'), h('div', { class: 'tilts' }, w.services.map((s, i) => h('button', { class: 'tilt', style: `--i:${i}`, onclick: () => { service.value = s.id; price(); document.getElementById('book').scrollIntoView({ behavior: 'smooth' }) } }, h('small', {}, s.type), h('strong', {}, s.name), h('span', {}, `from ${money(s.from, w.currency)}`))))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Tell us about the room', 'We measure and draw', 'Fitted by our own team'].map((s) => h('li', {}, s)))),
    h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Book a design visit'), h('p', { class: 'muted' }, 'Move the slider for a rough range. The fixed price follows the visit.'), enquiry),
    h('footer', {}, h('a', { href: '/?admin' }, 'Workshop sign-in')),
    h('nav', { class: 'dock', 'aria-label': 'Sections' }, h('a', { href: '#work' }, 'Work'), h('a', { href: '#how' }, 'How'), h('a', { href: '#book' }, 'Visit'), h('a', { href: `tel:${w.phone}` }, 'Call'))))
}

async function projectPage(token, given) {
  const p = given ?? await api('/public/project/' + token)
  const week = p.weeks.length ? select('week', p.weeks.map((w) => [w, `Week of ${day(w)}`])) : null
  week?.setAttribute('aria-label', 'Fitting week')
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, p.workshop), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, p.service), badge(p.state, tone[p.state])), h('p', {}, p.finish), p.state === 'visit' && h('p', {}, `Design visit ${day(p.visit)} at ${p.slot}.`), p.total !== null && h('p', { class: 'figure' }, money(p.total, p.currency)), p.stages.map((s) => h('div', { class: 'row between' }, h('span', {}, `${s.label} · ${money(s.amount, p.currency)}`), badge(s.paid ? `paid ${s.paid}` : 'due later', s.paid ? 'good' : ''))), p.fitting && h('p', {}, `Fitting the week of ${day(p.fitting)}.`), p.state === 'quoted' && [week, h('button', { class: 'primary', onclick: guard(async () => { if (confirm(`Accept ${money(p.total, p.currency)}?`)) await projectPage(token, await api(`/public/project/${token}/accept`, 'POST', { week: week?.value })) }) }, 'Accept and book')]), p.updates.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'From the workshop'), p.updates.map((u) => h('p', {}, `${u.date}: ${u.note}`))), h('p', { class: 'muted' }, 'Keep this page address to follow your kitchen.')))
}

function card(p, state, d) {
  const post = (path, body) => guard(async () => { await api(`/projects/${p.id}${path}`, 'POST', body); await state.show() })
  const next = p.stages.find((s) => !s.paid)
  return h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${p.name} · ${p.service_name}`), badge(p.state, tone[p.state])), h('p', { class: 'muted' }, `${p.metres} m · ${p.finish} · ${p.phone}`), h('p', {}, p.fitting ? `Fitting week of ${day(p.fitting)}` : `Visit ${day(p.visit)} at ${p.slot}`), p.room && h('p', {}, p.room), p.stages.map((s) => h('div', { class: 'row between' }, `${s.label} · ${money(s.amount, d.currency)}`, s.paid ? badge('paid', 'good') : s === next && p.state !== 'quoted' ? h('button', { onclick: post('', { what: 'paid', stage: s.id }) }, 'Mark paid') : null)),
    state.me.role === 'owner' && ['visit', 'quoted'].includes(p.state) && form([field('Fixed price', input('total', { type: 'number', step: '0.01', required: true, value: p.total ? p.total / 100 : '' }))], 'Send fixed price', async (v) => { await api(`/projects/${p.id}/quote`, 'POST', { total: toCents(v.total) }); await state.show() }),
    h('div', { class: 'row' }, h('button', { onclick: () => { const note = prompt('Update for the customer'); if (note) post('', { what: 'note', note })() } }, 'Add update'), p.state === 'booked' && h('button', { class: 'primary', onclick: post('', { what: 'fitted' }) }, 'Fitted'), h('button', { class: 'ghost', onclick: () => { if (confirm('Close this project?')) post('', { what: 'close' })() } }, 'Close')), p.updates.slice(0, 3).map((u) => h('p', { class: 'muted' }, `${u.date}: ${u.note}`)))
}

const admin = () => shell({ root, appName: 'Oakhurst Kitchens', screens: {
  visits: { label: 'Visits', async render(state) { const d = await api('/diary'); const list = d.projects.filter((p) => ['visit', 'quoted'].includes(p.state)); return [head('Visits and quotes'), list.map((p) => card(p, state, d)), !list.length && h('p', { class: 'muted' }, 'No open enquiries.')] } },
  bench: { label: 'Workshop', async render(state) { const d = await api('/diary'); const list = d.projects.filter((p) => ['booked', 'fitted'].includes(p.state)); return [head('Workshop diary'), list.map((p) => card(p, state, d)), !list.length && h('p', { class: 'muted' }, 'No fittings booked.')] } },
  prices: { label: 'Services', async render(state) {
    const d = await api('/diary'); const own = state.me.role === 'owner'
    return [head('Services'), h('div', { class: 'card' }, d.services.map((s) => h('div', { class: 'row between' }, `${s.name} · from ${money(s.from_, d.currency)} · ${money(s.per_metre, d.currency)} a metre · ${s.weeks} week(s)`, own && h('button', { class: 'ghost', 'aria-label': `Remove ${s.name}`, onclick: guard(async () => { if (confirm(`Remove ${s.name}?`)) { await api(`/services/${s.id}`, 'DELETE'); await state.show() } }) }, 'Remove')))), own && h('div', { class: 'card' }, form([field('Name', input('name', { required: true })), field('Type', select('type', [['Build', 'Build'], ['Refit', 'Refit'], ['Design', 'Design']], 'Build')), field('From price', input('from', { type: 'number', required: true })), field('Per extra metre', input('per_metre', { type: 'number', value: 0 })), field('Weeks to fit', input('weeks', { type: 'number', value: 1, min: 0, max: 6 }))], 'Save service', async (v) => { await api('/services', 'POST', { ...v, from: toCents(v.from), per_metre: toCents(v.per_metre), weeks: Number(v.weeks) }); await state.show() }))]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('project')) guard(() => projectPage(q.get('project')))()
else guard(site)()
