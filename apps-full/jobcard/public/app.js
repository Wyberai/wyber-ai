import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', date = new Date().toLocaleDateString('en-CA')
const cash = (c) => money(c, currency)
const tone = { booked: '', 'on site': 'warn', done: 'good', cancelled: 'bad' }
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

function pad() {
  const c = h('canvas', { width: 420, height: 150, class: 'pad', 'aria-label': 'Customer signature' })
  const g = c.getContext('2d'); g.lineWidth = 2.5; g.lineCap = 'round'; g.strokeStyle = '#111'
  let down = false, drawn = false
  const at = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height] }
  c.addEventListener('pointerdown', (e) => { down = true; c.setPointerCapture(e.pointerId); g.beginPath(); g.moveTo(...at(e)) })
  c.addEventListener('pointermove', (e) => { if (down) { g.lineTo(...at(e)); g.stroke(); drawn = true } })
  c.addEventListener('pointerup', () => { down = false })
  return { el: c, value: () => (drawn ? c.toDataURL('image/png') : ''), clear: () => { g.clearRect(0, 0, c.width, c.height); drawn = false } }
}

function editJob(state, j) {
  const d = dialog(j ? 'Job ' + j.n : 'Book a job', form([field('Customer', input('customer', { required: true, value: j?.customer })), field('Phone', input('phone', { value: j?.phone })), field('Address', input('address', { required: true, value: j?.address })), field('What is wrong', h('textarea', { name: 'task', rows: 2, required: true }, j?.task ?? '')), h('div', { class: 'row' }, field('Date', input('date', { type: 'date', required: true, value: j?.date ?? date })), field('Time', input('time', { type: 'time', required: true, value: j?.time ?? '09:00' })), field('Minutes', input('minutes', { type: 'number', value: j?.minutes ?? 60 }))), field('Technician', select('techId', [['', 'Not assigned'], ...state.data.people.map((p) => [p.id, p.name])], j?.tech_id ?? ''))], 'Save', async (v) => { await api('/jobs' + (j ? '/' + j.n : ''), j ? 'PATCH' : 'POST', { ...v, minutes: Number(v.minutes) }); date = v.date; d.close(); await state.show() }))
}

async function open(state, n) {
  const [j, parts] = await Promise.all([api('/jobs/' + n), api('/parts')])
  const boss = state.me.role === 'owner', mine = boss || j.tech_id === state.me.id
  const again = async () => { d.close(); await state.show(); await open(state, n) }
  const step = async (body) => { await api(`/jobs/${n}/step`, 'POST', body); await again() }
  const sign = pad()
  const d = dialog(`Job ${j.n} · ${j.customer}`, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(j.status, tone[j.status]), h('span', {}, `${j.date} ${j.time} · ${j.tech ?? 'unassigned'}`)),
    h('p', {}, h('a', { href: 'https://www.openstreetmap.org/search?query=' + encodeURIComponent(j.address), target: '_blank', rel: 'noopener noreferrer' }, j.address), !!j.phone && [' · ', h('a', { href: 'tel:' + j.phone.replace(/[^+\d]/g, '') }, j.phone)]), h('p', {}, j.task),
    boss && j.status === 'booked' && h('div', { class: 'row' }, h('button', { onclick: () => { d.close(); editJob(state, j) } }, 'Change'), h('button', { class: 'ghost', onclick: guard(() => step({ action: 'cancel' })) }, 'Cancel job')),
    mine && j.status === 'booked' && h('button', { class: 'primary big-button', onclick: guard(() => step({ action: 'arrive' })) }, 'I have arrived'),
    j.used.length > 0 && table(['Part', 'Qty', 'Amount'], j.used.map((p) => tr([p.name, p.qty, cash(p.qty * p.price)])), ''),
    mine && j.status === 'on site' && [form([h('div', { class: 'row' }, field('Part', select('partId', parts.map((p) => [p.id, `${p.name} (${p.stock})`]), parts[0]?.id)), field('Qty', input('qty', { type: 'number', value: 1, min: 1 })))], 'Add part', (v) => step({ action: 'part', partId: v.partId, qty: Number(v.qty) })),
      h('div', { class: 'card stack' }, form([field('What you found and did', h('textarea', { name: 'findings', rows: 3, required: true })), field('Signed by', input('signedBy', { required: true })), h('div', { class: 'stack' }, sign.el, h('button', { type: 'button', class: 'ghost', onclick: sign.clear }, 'Clear signature'))], 'Finish the job', (v) => step({ action: 'finish', ...v, signature: sign.value() })))],
    j.status === 'done' && h('div', { class: 'stack' }, h('p', {}, j.findings), h('p', {}, `${j.billedMinutes} min · call-out ${cash(j.callOut)} + labour ${cash(j.labour)} + parts ${cash(j.parts)} = `, h('b', {}, cash(j.total))), h('img', { src: j.signature, alt: 'Signature of ' + j.signed_by, class: 'signed' }),
      boss && !j.invoice && h('button', { class: 'primary', onclick: guard(async () => { await api(`/jobs/${n}/invoice`, 'POST', {}); await again() }) }, 'Raise invoice'), !!j.invoice && h('div', { class: 'row' }, h('a', { href: '/?invoice=' + j.token, target: '_blank' }, j.invoice), j.paid ? badge('paid', 'good') : boss && h('button', { onclick: guard(async () => { await api(`/jobs/${n}/paid`, 'POST', {}); await again() }) }, 'Mark paid')))))
}

const card = (state, j) => h('button', { class: 'jobcard ' + j.status.replace(' ', '-'), onclick: guard(() => open(state, j.n)) }, h('b', { class: 'when' }, `${hhmm(j.start)}–${hhmm(j.start + j.minutes)}`), h('b', {}, j.customer), h('span', {}, j.task), h('small', { class: 'muted' }, j.address), badge(j.status, tone[j.status]))

const screens = {
  day: { label: 'The day', async render(state) {
    const boss = state.me.role === 'owner'
    const jobs = await api('/jobs?date=' + date + (boss ? '' : '&mine=' + state.me.id))
    const pick = h('input', { type: 'date', value: date, style: 'width:auto', 'aria-label': 'Day', onchange: (e) => { date = e.target.value; state.show() } })
    const lanes = boss ? [...state.data.people.map((p) => [p.id, p.name]), [null, 'Unassigned']] : [[state.me.id, 'Your jobs']]
    return [head('The day', pick, boss && h('button', { class: 'primary', onclick: () => editJob(state) }, 'Book a job')), h('div', { class: 'techs' }, lanes.map(([tid, name]) => h('section', {}, h('h3', {}, name), jobs.filter((j) => j.tech_id === tid && j.status !== 'cancelled').sort((a, b) => a.start - b.start).map((j) => card(state, j)))))]
  } },
  all: { label: 'All jobs', async render(state) {
    const jobs = await api('/jobs')
    return [head('All jobs'), table(['Job', 'Date', 'Customer', 'Status', 'Total', 'Invoice'], jobs.map((j) => tr([j.n, j.date, j.customer, badge(j.status, tone[j.status]), j.total ? cash(j.total) : '—', j.invoice ? j.invoice + (j.paid ? ' ✓' : '') : j.status === 'done' ? badge('not invoiced', 'warn') : ''], () => open(state, j.n))), 'No jobs yet.')]
  } },
  parts: { label: 'Parts', async render(state) {
    const parts = await api('/parts')
    const boss = state.me.role === 'owner'
    return [head('Parts'), table(['Part', 'Price', 'In stock', ''], parts.map((p) => tr([p.name, cash(p.price), p.stock < 5 ? badge(p.stock, 'bad') : p.stock, boss && h('button', { onclick: guard(async () => { const n = prompt('How many arrived?'); if (!n) return; await api('/parts/' + p.id, 'PATCH', { add: Number(n) }); await state.show() }) }, 'Add stock')])), ''), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('In stock', input('stock', { type: 'number', required: true })))], 'Add part', async (v) => { await api('/parts', 'POST', { name: v.name, price: toCents(v.price), stock: Number(v.stock) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: state.data.company, required: true })), field('Call-out charge, in cents', input('callOut', { type: 'number', value: state.data.callOut })), field('Hourly rate, in cents', input('rate', { type: 'number', value: state.data.rate })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function invoice(token) {
  const j = await api('/public/invoice/' + token)
  currency = j.currency
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, j.company), h('h1', {}, j.invoice), h('p', {}, `${j.customer}, ${j.address}`), h('p', { class: 'muted' }, `Visit ${j.date} by ${j.tech ?? ''}. ${j.findings}`),
    table(['Item', 'Amount'], [tr(['Call-out', cash(j.callOut)]), tr([`Labour, ${j.billedMinutes} minutes`, cash(j.labour)]), ...j.used.map((p) => tr([`${p.qty} × ${p.name}`, cash(p.qty * p.price)]))], ''), h('h2', {}, 'Total ' + cash(j.total)), j.paid ? badge('paid', 'good') : badge('to pay', 'warn'), h('img', { src: j.signature, alt: 'Signature', class: 'signed' }), h('button', { onclick: () => print() }, 'Print')))
}

const q = new URLSearchParams(location.search)
const { show } = shell({ root, appName: 'Jobcard', screens, load: async () => { const [s, people] = await Promise.all([api('/settings'), api('/people')]); currency = s.currency; return { title: s.company, ...s, people } } })
guard(() => (q.has('invoice') ? invoice(q.get('invoice')) : show()))()
