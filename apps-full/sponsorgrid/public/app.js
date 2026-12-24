import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const STAGES = [['prospect', 'Prospect'], ['pitched', 'Pitched'], ['verbal', 'Verbal yes'], ['signed', 'Signed']]

async function open(state, id) {
  const s = await api('/sponsors/' + id)
  const again = async () => { d.close(); await state.show(); await open(state, id) }
  const patch = (body) => guard(async () => { try { await api('/sponsors/' + id, 'PATCH', body) } finally { await again() } })()
  const stage = select('stage', [...STAGES, ['lost', 'Lost']], s.stage), pack = select('packageId', [['', 'None'], ...state.data.packages.map((p) => [p.id, `${p.name} (${p.left} left)`])], s.package_id ?? '')
  stage.addEventListener('change', () => patch({ stage: stage.value }))
  pack.addEventListener('change', () => patch({ packageId: pack.value }))
  const boss = state.me.role === 'owner'
  const d = dialog(s.company, h('div', { class: 'stack' }, h('p', { class: 'muted' }, `${s.contact} · ${s.email}`), !!s.note && h('p', {}, s.note),
    h('div', { class: 'row' }, field('Stage', stage), field('Package', pack)),
    h('p', {}, `Worth ${cash(s.value)} · received ${cash(s.paid)}`),
    s.stage === 'signed' && h('a', { href: '/?sponsor=' + s.token, target: '_blank' }, 'Sponsor’s own page'),
    boss && s.stage === 'signed' && form([field('Payment received (negative for a refund)', input('amount', { type: 'number', step: '0.01', required: true }))], 'Record', async (v) => { await api(`/sponsors/${id}/payments`, 'POST', { amount: toCents(v.amount) }); await again() }),
    h('h3', {}, 'Deliverables'), table(['Done', 'What', 'Due', 'Who', 'Answer'], s.tasks.map((t) => tr([h('input', { type: 'checkbox', checked: t.done ? true : null, 'aria-label': t.title, onchange: guard(async (e) => { await api('/tasks/' + t.id, 'PATCH', { done: e.target.checked }); await state.show() }) }), t.title, t.due, t.theirs ? 'Sponsor' : 'Us', t.answer])), 'Created when they sign.'),
    s.stage === 'signed' && form([h('div', { class: 'row' }, field('Task', input('title', { required: true })), field('Due', input('due', { type: 'date', required: true })), field('Who', select('theirs', [['false', 'Us'], ['true', 'Sponsor']], 'false')))], 'Add task', async (v) => { await api(`/sponsors/${id}/tasks`, 'POST', v); await again() })))
}

const screens = {
  grid: { label: 'The grid', async render(state) {
    const [rows, r] = await Promise.all([api('/sponsors'), api('/report')])
    const pct = (n) => Math.min(100, r.goal ? n / r.goal * 100 : 0)
    return [head(state.data.event, h('a', { href: '/?prospectus', target: '_blank' }, 'Prospectus page')),
      h('div', { class: 'goal' }, h('i', { class: 'signed', style: `width:${pct(r.signed)}%` }), h('i', { class: 'verbal', style: `width:${pct(r.verbal)}%` }), h('span', {}, `${cash(r.signed)} signed of ${cash(r.goal)}`)),
      h('div', { class: 'slots' }, state.data.packages.map((p) => h('section', {}, h('h3', {}, p.name, h('small', {}, ' ' + cash(p.price))), h('div', { class: 'row' }, Array.from({ length: p.slots }, (_, i) => { const who = rows.filter((x) => x.packageId === p.id && x.stage === 'signed')[i]; return who ? h('button', { class: 'slot full', onclick: guard(() => open(state, who.id)) }, who.company) : h('span', { class: 'slot' }, 'Open') }))))),
      r.late.length > 0 && h('div', { class: 'stack' }, h('h2', {}, 'Late'), table(['Due', 'Sponsor', 'What', 'Waiting on'], r.late.map((t) => tr([t.due, t.company, t.title, t.theirs ? 'them' : 'us'], guard(() => open(state, t.sponsorId)))), ''))]
  } },
  pipeline: { label: 'Pipeline', async render(state) {
    const rows = await api('/sponsors')
    const add = () => { const d = dialog('New prospect', form([field('Company', input('company', { required: true })), field('Contact', input('contact', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Package', select('packageId', [['', 'Not sure yet'], ...state.data.packages.map((p) => [p.id, p.name])], '')), field('Note', input('note'))], 'Add', async (v) => { await api('/sponsors', 'POST', v); d.close(); await state.show() })) }
    return [head('Pipeline', h('button', { class: 'primary', onclick: add }, 'New prospect')), h('div', { class: 'lanes' }, [...STAGES, ['lost', 'Lost']].map(([k, label]) => { const here = rows.filter((x) => x.stage === k); return h('section', {}, h('h3', {}, `${label} · ${cash(here.reduce((n, x) => n + x.value, 0))}`), here.map((x) => h('button', { class: 'deal', onclick: guard(() => open(state, x.id)) }, h('b', {}, x.company), h('span', { class: 'muted' }, `${x.package ?? 'No package'} · ${cash(x.value)}`), x.stage === 'signed' && badge(x.paid >= x.value ? 'paid' : `${cash(x.value - x.paid)} due`, x.paid >= x.value ? 'good' : 'warn')))) }))]
  } },
  packages: { label: 'Packages', async render(state) {
    const boss = state.me.role === 'owner'
    const edit = (p) => { if (!boss) return; const d = dialog(p ? p.name : 'New package', form([field('Name', input('name', { required: true, value: p?.name })), field(`Price (${currency})`, input('price', { type: 'number', step: '0.01', required: true, value: p ? p.price / 100 : '' })), field('How many', input('slots', { type: 'number', min: 1, required: true, value: p?.slots ?? 1 })), field('What they get, one per line', h('textarea', { name: 'benefits', rows: 5, required: true }, p?.benefits ?? ''))], 'Save', async (v) => { await api('/packages' + (p ? '/' + p.id : ''), p ? 'PATCH' : 'POST', { ...v, price: toCents(v.price), slots: Number(v.slots) }); d.close(); await state.show() })) }
    return [head('Packages', boss && h('button', { class: 'primary', onclick: () => edit() }, 'New package')), table(['Package', 'Price', 'Sold', 'Left'], state.data.packages.map((p) => tr([p.name, cash(p.price), p.taken, p.left], () => edit(p))), 'No packages yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Event'), form([field('Name', input('event', { value: state.data.event, required: true })), field('Date', input('date', { type: 'date', value: state.data.date })), field('Goal, in cents', input('goal', { type: 'number', value: state.data.goal })), field('Currency code', input('currency', { value: currency, maxlength: 3 })), field('About', h('textarea', { name: 'about', rows: 3 }, state.data.about))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function prospectus() {
  const p = await api('/public/prospectus')
  currency = p.currency
  const ask = (pk) => { const d = dialog('Sponsor: ' + pk.name, form([field('Company', input('company', { required: true })), field('Your name', input('contact', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Anything we should know', h('textarea', { name: 'note', rows: 3 }))], 'Send enquiry', async (v) => { await api('/public/enquire', 'POST', { ...v, packageId: pk.id }); d.close(); toast('Thank you. We will be in touch.') })) }
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, p.date), h('h1', {}, p.event), h('p', {}, p.about), h('div', { class: 'split' }, p.packages.map((k) => h('article', { class: 'card stack' }, h('h2', {}, k.name), h('strong', {}, cash(k.price)), h('ul', {}, k.benefits.split('\n').map((b) => h('li', {}, b))), k.left > 0 ? h('button', { class: 'primary', onclick: () => ask(k) }, `Enquire · ${k.left} left`) : badge('sold out', 'bad'))))))
}
async function portal(token) {
  const s = await api('/public/sponsor/' + token)
  currency = s.currency
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, `${s.event} · ${s.date}`), h('h1', {}, s.company), h('p', {}, `${s.package} sponsor · ${cash(s.value - s.paid)} still to pay`), h('ul', {}, s.benefits.split('\n').map((b) => h('li', {}, b))), h('h2', {}, 'What we need from you'),
    s.tasks.map((t) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('b', {}, t.title), t.done ? badge('received', 'good') : badge('by ' + t.due, 'warn')), form([h('input', { name: 'answer', value: t.answer, required: true, placeholder: 'A link or your answer', 'aria-label': t.title })], t.done ? 'Update' : 'Send', async (v) => { await api(`/public/sponsor/${token}/tasks/${t.id}`, 'POST', v); toast('Thank you'); await portal(token) })))))
}

const q = new URLSearchParams(location.search)
const { show } = shell({ root, appName: 'Sponsorgrid', screens, load: async () => { const [s, packages] = await Promise.all([api('/settings'), api('/packages')]); currency = s.currency; return { title: s.event, ...s, packages } } })
guard(() => (q.has('sponsor') ? portal(q.get('sponsor')) : q.has('prospectus') ? prospectus() : show()))()
