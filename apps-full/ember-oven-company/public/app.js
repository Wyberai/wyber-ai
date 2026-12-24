import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
// An oven drawn to the size of its floor.
const dome = (floor) => { const d = h('div', { class: 'dome' }); const w = 40 + floor; d.innerHTML = `<svg viewBox="0 0 200 130" aria-hidden="true"><path class="shell" d="M${100 - w / 2} 118V100C${100 - w / 2} ${100 - w * .75} ${100 + w / 2} ${100 - w * .75} ${100 + w / 2} 100V118Z"/><path class="mouth" d="M78 118V104C78 82 122 82 122 104V118Z"/><path class="flame" d="M100 92c12 12 14 20 0 26-14-6-12-14 0-26z"/><path class="base" d="M10 122H190"/></svg>`; return d }

async function site() {
  const s = await api('/public/company')
  const found = h('div', { class: 'found', 'aria-live': 'polite' })
  const take = (f, v) => swap(found, h('div', { class: 'card stack' }, h('h3', {}, `${f.model}, about £${f.price}`), form([field('Your name', input('name', { required: true })), field('Postcode', input('postcode', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Ask for site advice', async (x) => { const r = await api('/public/projects', 'POST', { ...v, ...x, model: f.model }); location.href = `/?oven=${r.token}` })))
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'side', 'aria-label': 'Sections' }, h('strong', {}, s.company), h('a', { href: '#ovens' }, 'Ovens'), h('a', { href: '#how' }, 'How'), h('a', { href: '#plan' }, 'Plan')),
    h('main', {},
      h('section', { class: 'hero' }, h('div', {}, h('h1', {}, 'Wood fired ovens built to stay'), h('p', {}, 'Ovens made from refractory brick, with a firing lesson included so the first pizza is not the worst.'), h('a', { class: 'cta', href: '#plan' }, 'Plan your oven')), h('div', { class: 'mosaic' }, s.models.map((m) => dome(m.floor)))),
      h('section', { id: 'ovens' }, h('h2', {}, 'Ovens'), h('div', { class: 'grid' }, s.models.map((m) => h('article', { class: 'card' }, dome(m.floor), h('h3', {}, m.name), h('p', {}, `${m.floor} cm floor · ${m.pizzas} pizza${m.pizzas > 1 ? 's' : ''} at once · ${m.how}`), h('strong', {}, `from £${m.price}`))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Choose a size', 'Site advice', 'Delivered or built'].map((x) => h('li', {}, x)))),
      h('section', { id: 'plan', class: 'card' }, h('h2', {}, 'Plan your oven'), form([h('div', { class: 'row' }, field('Pizzas at once', input('pizzas', { type: 'number', min: 1, max: 5, value: 2 })), field('Space width, cm', input('width', { type: 'number', min: 40, value: 150 })), field('Clear space around, cm', input('clear', { type: 'number', min: 0, value: 100 }))), field('Standing on', select('surface', s.surfaces.map((x) => [x, x]))), h('label', { class: 'row' }, input('mobile', { type: 'checkbox' }), 'I want to take it to events')], 'What fits?', async (v) => { const q = { ...v, mobile: !!v.mobile }; const r = await api('/public/plan', 'POST', q); swap(found, r.warnings.map((w) => h('p', { class: 'warn' }, w)), r.fits.length ? r.fits.map((f) => h('button', { class: 'choice', onclick: () => take(f, q) }, `${f.model} · £${f.price}`)) : h('p', {}, 'Nothing fits that. Try fewer pizzas or a wider space, or ring us.')) }), found),
      h('footer', {}, h('a', { href: '/?admin' }, 'Yard sign-in')))))
}

async function ovenPage(token) {
  const p = await api('/public/oven/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, p.company), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, p.model), badge({ planned: 'awaiting advice', advised: 'advice sent', ordered: 'ordered', building: p.how === 'built' ? 'being built' : 'out for delivery', done: 'finished', dropped: 'closed' }[p.state], 'good')), h('p', { class: 'figure' }, money(p.price, p.currency)), p.paid > 0 && h('p', {}, `Paid ${money(p.paid, p.currency)}`), p.state === 'advised' && h('p', {}, 'Thirty percent orders your oven.'), p.build && h('p', {}, `${p.how === 'built' ? 'Build' : 'Delivery'}: ${day(p.build)}`), p.lesson && h('p', {}, `Firing lesson: ${day(p.lesson)}`)),
    (p.advice || p.warnings.length > 0) && h('div', { class: 'card' }, h('h2', {}, 'Your site'), p.advice && h('p', {}, p.advice), p.warnings.map((w) => h('p', { class: 'warn' }, w))),
    p.cure.length > 0 && h('div', { class: 'card stack' }, h('h2', {}, 'Curing fires'), h('p', {}, 'One a day, small and slow. Let it cool between.'), p.cure.map((t, i) => h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: localStorage.getItem(`cure${token}${i}`) === '1', onchange: (e) => localStorage.setItem(`cure${token}${i}`, e.target.checked ? '1' : '') }), `Fire ${i + 1}: up to ${t}°C`))), h('p', { class: 'muted' }, `Questions: ${p.phone}`)))
}

function card(p, state, d) {
  const post = async (body) => { await api(`/projects/${p.id}`, 'POST', body); await state.show() }
  return h('details', { class: 'card', open: state.open === p.id, ontoggle: (e) => { if (e.target.open) state.open = p.id } }, h('summary', {}, `${p.name} · ${p.model} · ${p.postcode} `, badge(p.state, p.state === 'done' ? 'good' : 'warn')), h('p', { class: 'muted' }, `${p.phone} · ${p.email} · ${p.width} cm space, ${p.clear} cm clear, ${p.surface} · ${money(p.price, d.currency)}, paid ${money(p.paid, d.currency)}${p.build ? ` · ${day(p.build)}` : ''}`), p.warnings.map((w) => h('p', { class: 'warn' }, w)),
    ['planned', 'advised'].includes(p.state) && form([field('Site advice', h('textarea', { name: 'advice', rows: 3, required: true }, p.advice)), field('Price', input('price', { type: 'number', step: '0.01', value: p.price / 100 }))], 'Send advice', (v) => post({ what: 'advise', advice: v.advice, price: toCents(v.price) })),
    p.state !== 'planned' && p.paid < p.price && form([field('Payment received', input('amount', { type: 'number', step: '0.01', required: true }))], 'Record payment', (v) => post({ what: 'payment', amount: toCents(v.amount) })),
    p.state === 'ordered' && form([field(p.how === 'built' ? 'Build date' : 'Delivery date', input('date', { type: 'date', min: d.today, required: true }))], 'Book the team', (v) => post({ what: 'date', ...v })),
    p.state === 'building' && p.build <= d.today && form([field('Firing lesson (a week or more away)', input('lesson', { type: 'date', required: true }))], 'Finish', (v) => post({ what: 'done', ...v })),
    !p.paid && p.state !== 'done' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Drop this enquiry?')) await post({ what: 'drop' }) }) }, 'Drop'))
}

const admin = () => shell({ root, appName: 'Ember Oven Company', screens: {
  ovens: { label: 'Ovens', async render(state) { const d = await api('/yard'); return [head('Ovens'), d.projects.map((p) => card(p, state, d)), !d.projects.length && h('p', { class: 'muted' }, 'No ovens planned yet.')] } },
  diary: { label: 'Diary', async render() { const d = await api('/yard'); const list = d.projects.flatMap((p) => [p.build && p.state === 'building' && [p.build, `${p.how === 'built' ? 'Build' : 'Deliver'} ${p.model}, ${p.name}`], p.lesson && p.lesson >= d.today && [p.lesson, `Lesson, ${p.name}`]].filter(Boolean)).sort(); return [head('Diary'), list.map(([date, what]) => h('div', { class: 'card row between' }, what, badge(day(date)))), !list.length && h('p', { class: 'muted' }, 'Nothing booked.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('oven')) guard(() => ovenPage(q.get('oven')))()
else guard(site)()
