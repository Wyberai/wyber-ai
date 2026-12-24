import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const smile = () => { const d = h('div', { class: 'scan', 'aria-hidden': 'true' }); d.innerHTML = '<svg viewBox="0 0 300 180"><path class="arch" d="M20 40Q150 230 280 40"/>' + Array.from({ length: 11 }, (_, i) => { const t = (i + 0.5) / 11, x = 20 + 260 * t, y = 40 + 190 * 2 * t * (1 - t); return `<rect x="${x - 10}" y="${y - 17}" width="20" height="30" rx="8" style="--i:${i}" transform="rotate(${(0.5 - t) * 70} ${x} ${y})"/>` }).join('') + '</svg><b></b>'; return d }

async function site() {
  const s = await api('/public/studio')
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'rail', 'aria-label': 'Sections' }, h('strong', {}, s.studio), h('a', { href: '#what' }, 'Treatments'), h('a', { href: '#how' }, 'How'), h('a', { href: '#book' }, 'Consult')),
    h('main', {},
      h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'Straight answers about straighter teeth'), h('p', {}, 'A cosmetic dental studio that shows you the scan and names every price before you decide.'), h('a', { class: 'cta', href: '#book' }, 'Book a consult')), smile()),
      h('section', { id: 'what' }, h('h2', {}, 'Treatments'), h('div', { class: 'grid' }, s.wants.map((w) => h('a', { class: 'tile', href: '#book' }, w)))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Scan and chat', 'Written plan', 'Treatment at your pace'].map((x) => h('li', {}, x)))),
      h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Book a consult'), form([field('Thinking about', select('want', s.wants.map((w) => [w, w]))), field('Time', select('slot', s.slots.map((x) => [`${x.date}|${x.time}`, `${day(x.date)} at ${x.time}`]))), field('Your name', input('name', { required: true })), field('Date of birth', input('born', { type: 'date', required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Book', async (v) => { const [date, time] = v.slot.split('|'); const r = await api('/public/patients', 'POST', { ...v, date, time }); location.href = `/?plan=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Studio sign-in')))))
}

async function planPage(token, given) {
  const p = given ?? await api('/public/plan/' + token)
  const post = async (body) => planPage(token, await api('/public/plan/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, p.studio), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, p.name), badge({ consult: 'consultation', plan: 'your decision', treatment: 'in treatment', retain: 'finished', closed: 'closed' }[p.state], p.state === 'retain' ? 'good' : 'warn')), p.visit && h('p', {}, `Scan and chat ${day(p.visit)} at ${p.time}`), p.state === 'treatment' && h('p', {}, `Stage ${p.stage} of ${p.stages}${p.next ? ` · next ${day(p.next)}` : ''}`), p.state === 'treatment' && h('progress', { max: p.stages, value: p.stage, 'aria-label': 'Treatment progress' })),
    p.items.length > 0 && h('div', { class: 'card stack' }, h('h2', {}, 'Your written plan'), p.items.map((i) => h('div', { class: 'line' }, h('div', { class: 'row between' }, h('strong', {}, i.name), h('span', {}, money(i.price, p.currency))), h('p', { class: 'muted' }, i.why), i.optional ? h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!i.chosen, disabled: p.state !== 'plan', 'aria-label': `Include ${i.name}`, onchange: guard((e) => post({ what: 'choose', item: i.id, chosen: e.target.checked })) }), 'Optional: include it') : null)), h('p', { class: 'figure' }, money(p.total, p.currency)), p.months > 1 && h('p', {}, `or ${p.months} payments of ${money(p.monthly, p.currency)}, no interest`), p.paid > 0 && h('p', {}, `Paid ${money(p.paid, p.currency)}`),
      p.state === 'plan' && form([field('Type your name to agree to this plan', input('signature', { required: true }))], 'I agree', (v) => post({ what: 'agree', ...v }))), h('p', { class: 'muted' }, `Keep this address private. Ring ${p.phone}.`)))
}

function card(p, state, d) {
  const post = async (body) => { await api(`/patients/${p.id}`, 'POST', body); await state.show() }
  return h('details', { class: 'card', open: state.open === p.id, ontoggle: (e) => { if (e.target.open) state.open = p.id } }, h('summary', {}, `${p.name} · ${p.want} `, badge(p.state === 'treatment' ? `stage ${p.stage}/${p.stages}` : p.state, p.state === 'retain' ? 'good' : 'warn')), h('p', { class: 'muted' }, `${p.phone} · ${p.email} · born ${p.born}${p.visit ? ` · visit ${p.visit} ${p.time}` : ''}`), p.items.map((i) => h('div', { class: 'row between' }, `${i.name}${i.optional ? ' (optional)' : ''}${i.chosen ? '' : ' · not chosen'} · ${money(i.price, d.currency)}`, ['consult', 'plan'].includes(p.state) ? h('button', { class: 'ghost', 'aria-label': `Remove ${i.name}`, onclick: guard(() => post({ what: 'remove', item: i.id })) }, '×') : null)),
    ['consult', 'plan'].includes(p.state) && [form([h('div', { class: 'row' }, field('Treatment', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true }))), field('Why, in plain words', input('why', { required: true })), h('label', { class: 'row' }, input('optional', { type: 'checkbox' }), 'Optional extra')], 'Add to plan', (v) => post({ what: 'item', ...v, optional: !!v.optional, price: toCents(v.price) })), form([h('div', { class: 'row' }, field('Stages', input('stages', { type: 'number', min: 1, value: p.stages || 6 })), field('Months to pay', input('months', { type: 'number', min: 1, max: 24, value: p.months || 1 })))], 'Send plan', (v) => post({ what: 'send', ...v }))],
    p.agreed && h('p', {}, `Agreed ${p.agreed} · paid ${money(p.paid, d.currency)} of ${money(p.total, d.currency)}`), p.agreed && p.owing > 0 && form([field('Payment received', input('amount', { type: 'number', step: '0.01', required: true }))], 'Record payment', (v) => post({ what: 'payment', amount: toCents(v.amount) })),
    p.state === 'treatment' && form([field('Next visit', input('next', { type: 'date', min: d.today, value: d.today }))], `Stage ${p.stage + 1} done`, (v) => post({ what: 'stage', ...v })),
    h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Close this patient?')) await post({ what: 'close' }) }) }, 'Close'))
}

const admin = () => shell({ root, appName: 'Coral Street Dental Studio', screens: {
  patients: { label: 'Patients', async render(state) { const d = await api('/chair'); return [head('Patients'), d.patients.map((p) => card(p, state, d)), !d.patients.length && h('p', { class: 'muted' }, 'No patients yet.')] } },
  owing: { label: 'Owing', async render() { const d = await api('/chair'); const list = d.patients.filter((p) => p.agreed && p.owing > 0); return [head('Owing'), list.map((p) => h('div', { class: 'card row between' }, `${p.name} · ${p.months} monthly`, money(p.owing, d.currency))), !list.length && h('p', { class: 'muted' }, 'Nothing owing.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('plan')) guard(() => planPage(q.get('plan')))()
else guard(site)()
