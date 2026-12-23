import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const tone = { call: 'warn', quoted: '', signed: 'warn', drafted: '', approved: 'good', done: 'good' }
const stageName = { call: 'first call', quoted: 'quote sent', signed: 'in hand', drafted: 'draft to read', approved: 'approved', done: 'complete', closed: 'closed' }
const call = (c) => new Date(c.replace(' ', 'T')).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const area = (name, rows, value = '', label = name) => { const t = h('textarea', { name, rows, 'aria-label': label }); t.value = value; return t }

async function site() {
  const f = await api('/public/firm')
  const service = select('service', f.services.map((s) => [s.id, s.name]), f.services[0].id)
  const rows = h('div', { class: 'answers' })
  const show = (a) => rows.replaceChildren(...f.services.filter((s) => s.area === a).map((s) => h('button', { class: 'answer', onclick: () => { service.value = s.id; document.getElementById('call').scrollIntoView({ behavior: 'smooth' }) } }, h('span', {}, h('strong', {}, s.name), h('small', {}, s.includes)), h('b', {}, `from ${money(s.fee, f.currency)}`))))
  show('Wills')
  swap(root, h('div', { class: 'site' },
    h('aside', {}, h('strong', {}, 'M & F'), h('a', { href: '#fees' }, 'Fees'), h('a', { href: '#how' }, 'Steps'), h('a', { href: '#call' }, 'Call us')),
    h('main', {},
      h('section', { class: 'mosaic' }, h('div', { class: 'tile wide' }, h('p', { class: 'eyebrow' }, f.firm), h('h1', {}, 'Plain answers about your will')), h('div', { class: 'tile seal', 'aria-hidden': 'true' }, h('span', {}, '§')), h('div', { class: 'tile' }, h('p', {}, 'A two solicitor practice that quotes a fixed fee in writing and explains each page before you sign it.')), h('a', { class: 'tile go', href: '#call' }, 'Arrange a call →'), h('div', { class: 'tile small' }, h('p', {}, `Or ring ${f.phone}`))),
      h('section', { id: 'fees' }, h('h2', {}, 'Fixed fees'), h('div', { class: 'row' }, ['Wills', 'Property', 'Family'].map((a) => h('button', { onclick: () => show(a) }, a))), rows),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['A free first call', 'A written quote', 'We draft and you sign'].map((s) => h('li', {}, s)))),
      h('section', { id: 'call', class: 'card' }, h('h2', {}, 'Arrange a call'), form([field('About', service), field('Call time', select('call', f.calls.map((c) => [c, call(c)]))), field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Other people involved (buyer, seller, former partner)', input('others')), field('Anything we should know', area('about', 3, '', 'Anything we should know'))], 'Arrange a call', async (v) => { const r = await api('/public/matters', 'POST', v); location.href = `/?matter=${r.token}` }), h('p', { class: 'muted' }, 'We check the names against our files before we can act for you.')),
      h('footer', {}, h('a', { href: '/?admin' }, 'Solicitor sign-in')))))
}

async function matterPage(token, given) {
  const m = given ?? await api('/public/matter/' + token)
  const post = async (body) => matterPage(token, await api('/public/matter/' + token, 'POST', body))
  const change = area('comment', 3, '', 'What should change')
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, m.firm), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, m.service), badge(stageName[m.state], tone[m.state])), m.state === 'call' && h('p', {}, `We will ring ${call(m.call)}.`), m.fee !== null && [h('p', { class: 'figure' }, money(m.fee, m.currency)), h('p', {}, m.terms)], m.state === 'quoted' && form([field('Type your full name to accept these terms', input('signature', { required: true }))], 'Sign', (v) => post({ what: 'sign', signature: v.signature })), m.signed && h('p', { class: 'muted' }, `Signed by ${m.signed} on ${m.signed_on.slice(0, 10)}`)),
    m.papers.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Papers we need'), m.papers.map((p) => h('div', { class: 'row between' }, p.label, badge(p.received ? 'received' : 'needed', p.received ? 'good' : 'warn')))),
    m.draft && ['drafted', 'approved', 'done'].includes(m.state) && h('div', { class: 'card stack' }, h('h2', {}, 'Your draft'), h('pre', {}, m.draft), m.state === 'drafted' && [h('button', { class: 'primary', onclick: guard(() => post({ what: 'approve' })) }, 'Approve this draft'), change, h('button', { onclick: guard(() => post({ what: 'change', comment: change.value })) }, 'Ask for changes')]),
    h('p', { class: 'muted' }, `Keep this page address private. Questions: ${m.phone}.`)))
}

function card(m, state, d) {
  const post = (path, body) => guard(async () => { await api(`/matters/${m.id}${path}`, 'POST', body); await state.show() })
  const own = state.me.role === 'owner'
  const terms = area('terms', 3, m.terms || d.services.find((s) => s.id === m.service).includes, 'What is included'), draft = area('draft', 6, m.draft, 'Draft')
  return h('details', { class: 'card stack', open: state.open === m.id, ontoggle: (e) => { if (e.target.open) state.open = m.id } }, h('summary', {}, `${m.name} · ${m.service_name} `, badge(stageName[m.state], tone[m.state]), m.conflicts.length ? badge('conflict', 'bad') : null), h('p', { class: 'muted' }, `${m.state === 'call' ? `Call ${call(m.call)} · ` : ''}${m.phone} · ${m.email}`), m.about && h('p', {}, m.about), m.others && h('p', {}, `Others: ${m.others}`), m.conflicts.map((c) => h('p', { class: 'error' }, c)), m.comment && h('p', { class: 'error' }, `Client asked: ${m.comment}`),
    own && ['call', 'quoted'].includes(m.state) && form([field('Fixed fee', input('fee', { type: 'number', step: '0.01', required: true, value: (m.fee ?? d.services.find((s) => s.id === m.service).fee) / 100 })), field('What is included', terms), m.conflicts.length > 0 && h('label', { class: 'row' }, input('cleared', { type: 'checkbox' }), 'I have checked the conflict and we can act')], 'Send written quote', async (v) => { await api(`/matters/${m.id}/quote`, 'POST', { fee: toCents(v.fee), terms: v.terms, cleared: !!v.cleared }); await state.show() }),
    m.papers.map((p) => h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!p.received, onchange: post('', { what: 'paper', paper: p.id }) }), p.label)),
    m.state !== 'call' && h('button', { onclick: () => { const label = prompt('What else is needed?'); if (label) post('', { what: 'ask', label })() } }, 'Ask for a paper'),
    ['signed', 'drafted'].includes(m.state) && [draft, h('button', { class: 'primary', onclick: () => post('', { what: 'draft', draft: draft.value })() }, 'Send draft')],
    h('div', { class: 'row' }, m.state === 'approved' && h('button', { class: 'primary', onclick: post('', { what: 'complete' }) }, 'Mark complete'), h('button', { class: 'ghost', onclick: () => { if (confirm('Close this matter?')) post('', { what: 'close' })() } }, 'Close')))
}

const admin = () => shell({ root, appName: 'Marlowe and Finch', screens: {
  calls: { label: 'Calls', async render(state) { const d = await api('/desk'); const list = d.matters.filter((m) => ['call', 'quoted'].includes(m.state)); return [head('Calls and quotes'), list.map((m) => card(m, state, d)), !list.length && h('p', { class: 'muted' }, 'No calls waiting.')] } },
  work: { label: 'In hand', async render(state) { const d = await api('/desk'); const list = d.matters.filter((m) => !['call', 'quoted'].includes(m.state)); return [head('In hand'), list.map((m) => card(m, state, d)), !list.length && h('p', { class: 'muted' }, 'Nothing in hand.')] } },
  fees: { label: 'Fees', owner: true, async render(state) { const d = await api('/desk'); return [head('Fees'), d.services.map((s) => h('details', { class: 'card' }, h('summary', {}, `${s.name} · ${money(s.fee, d.currency)}`), form([field('Fee', input('fee', { type: 'number', step: '0.01', value: s.fee / 100 })), field('What is included', input('includes', { value: s.includes })), field('Papers, one a line', area('papers', 4, s.papers, 'Papers'))], 'Save', async (v) => { await api(`/services/${s.id}`, 'POST', { ...v, fee: toCents(v.fee) }); await state.show() })))] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('matter')) guard(() => matterPage(q.get('matter')))()
else guard(site)()
