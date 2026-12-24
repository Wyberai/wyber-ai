import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const tone = { requested: 'warn', booked: '', done: 'good', cancelled: 'bad' }
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const circuit = () => { const d = h('div', { class: 'wires', 'aria-hidden': 'true' }); d.innerHTML = '<svg viewBox="0 0 1000 120" preserveAspectRatio="none"><path d="M0 60H180V20H360V90H560V40H760V100H880V60H1000"/><path class="spark" pathLength="1" d="M0 60H180V20H360V90H560V40H760V100H880V60H1000"/></svg>'; return d }

async function site() {
  const f = await api('/public/firm')
  const service = select('service', f.services.map((s) => [s.id, s.name]), f.services[0].id)
  const windows = select('when', f.windows.map((w) => [`${w.date}|${w.window}`, `${day(w.date)}, ${w.window}`]))
  const advice = h('div', { class: 'advice', role: 'alert' }), whenField = field('When suits you?', windows)
  const box = h('div', {})
  const warn = () => { const chosen = [...box.querySelectorAll('input[name=sign]:checked')].map((x) => x.value); const danger = chosen.some((s) => f.danger.includes(s)); advice.replaceChildren(...(chosen.length ? [danger && h('strong', {}, `This may be dangerous. Ring ${f.phone} now as well.`), ...chosen.map((s) => h('p', {}, f.signs[s]))].filter(Boolean) : [])); advice.classList.toggle('danger', danger); whenField.hidden = danger }
  box.append(form([field('What do you need?', service), h('fieldset', { onchange: warn }, h('legend', {}, 'Any of these?'), Object.keys(f.signs).map((s) => h('label', { class: 'tick' }, h('input', { type: 'checkbox', name: 'sign', value: s }), s))), advice, field('Describe it', h('textarea', { name: 'what', rows: 3, required: true })), whenField, field('Address', input('address', { required: true })), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Request a visit', async (v) => { const [date, window] = (v.when ?? '|').split('|'); const r = await api('/public/visits', 'POST', { ...v, date, window, signs: [...box.querySelectorAll('input[name=sign]:checked')].map((x) => x.value) }); location.href = `/?visit=${r.token}` }))
  swap(root, h('div', { class: 'site' },
    h('aside', {}, h('a', { href: '#work' }, 'Work'), h('a', { href: '#how' }, 'Process'), h('a', { href: '#ask' }, 'Visit'), h('a', { href: `tel:${f.phone}` }, 'Ring')),
    h('section', { class: 'giant' }, h('p', { class: 'eyebrow' }, f.firm), h('h1', {}, 'Safe wiring, explained first'), circuit(), h('div', { class: 'row between' }, h('p', {}, 'Registered electricians who turn up in the window we give and leave the certificate with you the same day.'), h('a', { class: 'cta', href: '#ask' }, 'Request a visit'))),
    h('section', { id: 'work' }, h('h2', {}, 'Jobs we do'), h('div', { class: 'grid' }, f.services.map((s) => h('button', { class: 'cell', onclick: () => { service.value = s.id; document.getElementById('ask').scrollIntoView({ behavior: 'smooth' }) } }, h('small', {}, s.type), h('strong', {}, s.name), h('span', {}, `from ${money(s.from, f.currency)}`))))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Describe the fault', 'We visit and quote', 'Certificate when done'].map((s) => h('li', {}, s)))),
    h('section', { id: 'ask', class: 'card' }, h('h2', {}, 'Request a visit'), box),
    h('footer', {}, h('a', { href: '/?admin' }, 'Engineer sign-in'))))
}

async function visitPage(token) {
  const v = await api('/public/visit/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, v.firm), v.urgent && v.state !== 'done' && h('div', { class: 'advice danger' }, h('strong', {}, `Ring ${v.phone} now.`), v.advice.map((a) => h('p', {}, a))), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, v.service), badge(v.state, tone[v.state])), h('p', {}, v.address), v.date && h('p', {}, v.window === 'now' ? 'Marked urgent' : `${day(v.date)}, ${v.window}`), v.quote !== null && [h('p', { class: 'figure' }, money(v.quote, v.currency)), h('p', {}, v.note)]), v.cert && h('div', { class: 'card cert' }, h('h2', {}, `Certificate ${v.cert.number}`), h('p', {}, `${v.cert.result} · ${v.cert.issued} · ${v.cert.by_}`), h('p', {}, v.cert.findings), v.cert.renew && h('p', {}, `Renew by ${v.cert.renew}`), h('button', { onclick: () => print() }, 'Print'))))
}

function card(v, state, d) {
  const post = (body) => guard(async () => { await api(`/visits/${v.id}`, 'POST', body); await state.show() })
  const date = input('date', { type: 'date', min: d.today, value: v.date ?? d.today, 'aria-label': 'Date' })
  const slot = select('window', d.windows.map((w) => [w, w]), d.windows.includes(v.window_) ? v.window_ : d.windows[0]); slot.setAttribute('aria-label', 'Window')
  return h('details', { class: 'card stack', open: state.open === v.id || !!v.urgent && v.state !== 'done', ontoggle: (e) => { if (e.target.open) state.open = v.id } }, h('summary', {}, `${v.service_name} · ${v.address} `, v.urgent && v.state !== 'done' ? badge('urgent', 'bad') : null, badge(v.state, tone[v.state])), h('p', {}, v.what), v.signs.length > 0 && h('p', { class: 'error' }, v.signs.join(' · ')), h('p', { class: 'muted' }, `${v.name} · ${v.phone} · ${v.date} ${v.window_}`),
    ['requested', 'booked'].includes(v.state) && [h('div', { class: 'row' }, date, slot, h('button', { class: 'primary', onclick: () => post({ what: 'book', date: date.value, window: slot.value })() }, v.state === 'booked' ? 'Move' : 'Book'), h('button', { class: 'ghost', onclick: () => { if (confirm('Cancel this visit?')) post({ what: 'cancel' })() } }, 'Cancel')), form([field('Quote', input('quote', { type: 'number', step: '0.01', required: true, value: v.quote ? v.quote / 100 : '' })), field('What it covers', input('note', { required: true, value: v.quote_note }))], 'Send quote', async (x) => post({ what: 'quote', quote: toCents(x.quote), note: x.note })())],
    v.state === 'booked' && form([field('Result', select('result', [['Satisfactory', 'Satisfactory'], ['Unsatisfactory', 'Unsatisfactory']])), field('Findings', h('textarea', { name: 'findings', rows: 3, required: true }))], 'Issue certificate', async (x) => post({ ...x, what: 'certify' })()), v.cert && h('p', {}, `Certificate ${v.cert.number} · ${v.cert.result}`))
}

const admin = () => shell({ root, appName: 'Halden Electrical', screens: {
  jobs: { label: 'Jobs', async render(state) { const d = await api('/board'); const open = d.visits.filter((v) => ['requested', 'booked'].includes(v.state)); return [head('Jobs'), open.map((v) => card(v, state, d)), !open.length && h('p', { class: 'muted' }, 'Nothing open.')] } },
  certs: { label: 'Certificates', async render(state) { const d = await api('/board'); return [head('Certificates'), h('div', { class: 'card' }, h('h2', {}, 'Due for renewal'), d.renewals.map((r) => h('p', {}, `${r.renew} · ${r.service} · ${r.address} · ${r.email}`)), !d.renewals.length && h('p', { class: 'muted' }, 'None in the next two months.')), d.visits.filter((v) => v.state === 'done').map((v) => card(v, state, d))] } },
  prices: { label: 'Services', async render(state) { const d = await api('/board'); return [head('Services'), d.services.map((s) => h('div', { class: 'card' }, h('strong', {}, `${s.name} · from ${money(s.from_, d.currency)}${s.renew_months ? ` · renews every ${s.renew_months} months` : ''}`), state.me.role === 'owner' && form([h('div', { class: 'row' }, field('From price', input('from', { type: 'number', value: s.from_ / 100 })), field('Renewal months', input('renew_months', { type: 'number', value: s.renew_months })))], 'Save', async (v) => { await api(`/services/${s.id}`, 'POST', { from: toCents(v.from), renew_months: v.renew_months }); await state.show() })))] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('visit')) guard(() => visitPage(q.get('visit')))()
else guard(site)()
