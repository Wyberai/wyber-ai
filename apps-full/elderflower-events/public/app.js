import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const STATE = { asked: 'planning', planned: 'plan ready', booked: 'booked', done: 'done', cancelled: 'cancelled' }
const bunting = () => h('div', { class: 'bunting', 'aria-hidden': 'true' }, Array.from({ length: 14 }, (_, i) => h('i', { style: `--i:${i}` })))

async function site() {
  const s = await api('/public/firm')
  swap(root, h('div', { class: 'site' },
    h('main', {},
      h('section', { class: 'giant' }, bunting(), h('h1', {}, 'Parties that run themselves'), h('p', {}, 'Two planners with a van of trestles and lights, who handle the toilets so you do not have to.'), h('a', { class: 'cta', href: '#start' }, 'Start planning')),
      h('section', { id: 'what' }, h('h2', {}, 'What we run'), h('div', { class: 'marquee' }, h('div', {}, s.occasions.concat(s.occasions).map((o, i) => h('span', { 'aria-hidden': String(i >= s.occasions.length) }, o))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Tell us the occasion', 'A costed plan', 'We run the day'].map((x) => h('li', {}, x)))),
      h('section', { id: 'start', class: 'card' }, h('h2', {}, 'Tell us the occasion'), form([field('Occasion', select('occasion', s.occasions.map((o) => [o, o]))), h('div', { class: 'row' }, field('Date', input('date', { type: 'date', min: s.earliest, required: true })), field('Guests', input('guests', { type: 'number', min: 5, value: 40 })), field('Budget', input('budget', { type: 'number', min: 300, value: 2000 }))), field('Where', input('venue', { required: true })), field('What would make it', input('wishes')), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Ask for a plan', async (v) => { const r = await api('/public/events', 'POST', { ...v, budget: toCents(v.budget) }); location.href = `/?party=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Planner sign-in'))),
    h('aside', {}, h('strong', {}, s.firm), h('a', { href: '#what' }, 'We run'), h('a', { href: '#how' }, 'How'), h('a', { href: '#start' }, 'Plan'))))
}

async function partyPage(token, given) {
  const e = given ?? await api('/public/party/' + token)
  const post = async (body) => partyPage(token, await api('/public/party/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, e.firm), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, e.occasion), badge(STATE[e.state], e.state === 'cancelled' ? 'bad' : 'good')), h('p', {}, `${day(e.date)} · ${e.guests} guests · ${e.venue}`)),
    e.lines.length > 0 && h('div', { class: 'card stack' }, h('h2', {}, 'The costed plan'), e.lines.map((l) => h('div', { class: 'row between' }, l.label, h('span', { class: 'row' }, money(l.cost, e.currency), l.confirmed ? badge('confirmed', 'good') : null))), h('div', { class: 'row between' }, 'Planning fee', money(e.fee, e.currency)), h('p', { class: 'figure' }, money(e.total, e.currency)), h('p', {}, e.total > e.budget ? `${money(e.total - e.budget, e.currency)} over your budget` : `Within your budget of ${money(e.budget, e.currency)}`), e.paid > 0 && h('p', {}, `Paid ${money(e.paid, e.currency)}`), e.state === 'planned' && h('button', { class: 'primary', onclick: guard(async () => { if (confirm('Go ahead with this plan?')) await post({ what: 'agree' }) }) }, `Book it, deposit ${money(e.deposit, e.currency)}`)),
    ['planned', 'booked'].includes(e.state) && h('div', { class: 'card' }, form([field('Guest numbers', input('guests', { type: 'number', min: 5, value: e.guests }))], 'Update numbers', (v) => post({ what: 'guests', ...v }))),
    e.run.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'On the day'), e.run.map((r) => h('p', {}, h('strong', {}, r.time), ` ${r.what}`)))))
}

function card(e, state, d) {
  const post = async (body) => { await api(`/events/${e.id}`, 'POST', body); await state.show() }
  const late = e.tasks.filter((t) => !t.done && t.due < d.today).length
  return h('details', { class: 'card', open: state.open === e.id, ontoggle: (x) => { if (x.target.open) state.open = e.id } }, h('summary', {}, `${day(e.date)} · ${e.name} · ${e.occasion} `, badge(STATE[e.state], e.state === 'booked' ? 'good' : 'warn'), late ? badge(`${late} late`, 'bad') : null), h('p', { class: 'muted' }, `${e.phone} · ${e.email} · ${e.guests} guests at ${e.venue} · budget ${money(e.budget, d.currency)}${e.wishes ? ` · ${e.wishes}` : ''}`),
    e.lines.map((l) => h('div', { class: 'row between' }, `${l.label} · ${l.supplier} · ${money(l.cost, d.currency)}`, e.state === 'booked' ? (l.confirmed ? badge('confirmed', 'good') : h('button', { onclick: guard(() => post({ what: 'confirm', line: l.id })) }, `Confirm ${l.label}`)) : h('button', { class: 'ghost', 'aria-label': `Remove ${l.label}`, onclick: guard(() => post({ what: 'unline', line: l.id })) }, '×'))), h('p', {}, `Total ${money(e.total, d.currency)} · paid ${money(e.paid, d.currency)}`),
    e.state !== 'booked' && form([h('div', { class: 'row' }, field('Item', input('label', { required: true })), field('Cost', input('cost', { type: 'number', step: '0.01', required: true })), field('Supplier', input('supplier', { required: true })))], 'Add line', (v) => post({ what: 'line', ...v, cost: toCents(v.cost) })),
    e.state === 'asked' && h('button', { class: 'primary', onclick: guard(() => post({ what: 'send' })) }, 'Send the plan'),
    ['planned', 'booked'].includes(e.state) && e.paid < e.total && form([field('Payment received', input('amount', { type: 'number', step: '0.01', required: true }))], 'Record payment', (v) => post({ what: 'payment', amount: toCents(v.amount) })),
    e.tasks.map((t) => h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!t.done, disabled: !!t.done, onchange: guard(() => post({ what: 'task', task: t.id })) }), `${t.label} · by ${day(t.due)}`)),
    e.state === 'booked' && [e.run.map((r) => h('p', {}, `${r.time} ${r.what}`)), form([h('div', { class: 'row' }, field('Time', input('time', { type: 'time', required: true })), field('What happens', input('entry', { required: true })))], 'Add to run sheet', (v) => post({ what: 'run', ...v })), h('div', { class: 'row' }, h('button', { onclick: guard(() => post({ what: 'complete' })) }, 'Day done'), h('button', { onclick: guard(() => post({ what: 'reopen' })) }, 'Reopen plan'))],
    h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this booking?')) await post({ what: 'cancel' }) }) }, 'Cancel'))
}

const admin = () => shell({ root, appName: 'Elderflower Events', screens: {
  events: { label: 'Events', async render(state) { const d = await api('/office'); return [head('Events'), d.events.map((e) => card(e, state, d)), !d.events.length && h('p', { class: 'muted' }, 'Nothing coming up.')] } },
  todo: { label: 'To do', async render() { const d = await api('/office'); const list = d.events.flatMap((e) => e.tasks.filter((t) => !t.done).map((t) => ({ ...t, for_: `${e.name}, ${e.occasion}` }))).sort((a, b) => a.due.localeCompare(b.due)); return [head('To do'), list.map((t) => h('div', { class: 'card row between' }, `${t.label} · ${t.for_}`, badge(day(t.due), t.due < d.today ? 'bad' : ''))), !list.length && h('p', { class: 'muted' }, 'All clear.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('party')) guard(() => partyPage(q.get('party')))()
else guard(site)()
