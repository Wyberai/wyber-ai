import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const FLOW = ['proofing', 'plated', 'printing', 'finishing', 'ready', 'collected']
const NEXT = { proofing: 'Make plates', plated: 'On press', printing: 'To finishing', finishing: 'Ready', ready: 'Collected' }
const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')

async function order(state) {
  const stocks = await api('/stocks')
  const price = h('p', { class: 'quote', role: 'status' })
  const f = form([field('Customer', input('customer', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Job', input('title', { required: true })), field('Stock', select('stockId', stocks.map((s) => [s.id, s.name]), stocks[0]?.id)), h('div', { class: 'row' }, field('Quantity', input('qty', { type: 'number', value: 500, min: 1 })), field('Pieces per sheet', input('perSheet', { type: 'number', value: 8, min: 1 }))), field('Finishing', input('finishing')), field('Due', input('due', { type: 'date', value: day(7), min: day(0), required: true })), price], 'Take the order', async (v) => { await api('/jobs', 'POST', { ...v, qty: Number(v.qty), perSheet: Number(v.perSheet) }); d.close(); await state.show() })
  const quote = guard(async () => { const g = (n) => f.querySelector(`[name=${n}]`).value; if (!g('qty') || !g('perSheet')) return; const r = await api('/price', 'POST', { stockId: g('stockId'), qty: Number(g('qty')), perSheet: Number(g('perSheet')) }); price.textContent = `${cash(r.price)} · ${r.sheets} sheets` })
  f.addEventListener('input', quote)
  const d = dialog('New order', f)
  await quote()
}

async function open(state, n) {
  const j = await api('/jobs/' + n)
  const boss = state.me.role === 'owner'
  const again = async () => { d.close(); await state.show(); await open(state, n) }
  const post = (what, body) => guard(async () => { await api(`/jobs/${n}/${what}`, 'POST', body ?? {}); await again() })
  const d = dialog(`Job ${j.n} · ${j.title}`, h('div', { class: 'stack' }, h('p', {}, `${j.customer} · ${j.qty} on ${j.stock} · ${j.sheets} sheets · ${j.finishing || 'no finishing'}`), h('p', {}, `${cash(j.price)} · due ${j.due}${j.reprint_of ? ' · reprint of job ' + j.reprint_of : ''}`),
    h('ol', { class: 'rail' }, FLOW.map((s) => h('li', { class: FLOW.indexOf(s) <= FLOW.indexOf(j.stage) ? 'done' : '' }, s))),
    h('p', {}, 'Proof: ', j.proof ? [h('a', { href: j.proof_link, target: '_blank', rel: 'noopener noreferrer' }, 'v' + j.proof), ' ', badge(j.proof_state, j.proof_state === 'approved' ? 'good' : j.proof_state === 'changes' ? 'bad' : 'warn'), !!j.proof_note && ` “${j.proof_note}”`] : 'not sent', ' · ', h('a', { href: '/?proof=' + j.token, target: '_blank' }, 'customer page')),
    j.stage === 'proofing' && form([field('Link to the new proof', input('link', { type: 'url', required: true }))], 'Send proof', async (v) => { await api(`/jobs/${n}/proof`, 'POST', v); await again() }),
    ['proofing', 'plated'].includes(j.stage) && form([field('Press day', input('date', { type: 'date', value: j.press_day ?? '', min: day(0), max: j.due }))], 'Put on press', async (v) => { await api(`/jobs/${n}/schedule`, 'POST', v); await again() }),
    h('div', { class: 'row' }, NEXT[j.stage] && h('button', { class: 'primary', onclick: post('advance') }, NEXT[j.stage]), boss && j.stage === 'proofing' && h('button', { class: 'ghost', onclick: post('cancel') }, 'Cancel job')),
    ['ready', 'collected'].includes(j.stage) && form([h('div', { class: 'row' }, field('New due date', input('due', { type: 'date', value: day(7), required: true })), boss && h('label', { class: 'row' }, h('input', { type: 'checkbox', name: 'ourFault' }), 'Our mistake (free)'))], 'Reprint', async (v) => { const r = await api(`/jobs/${n}/reprint`, 'POST', { due: v.due, ourFault: !!v.ourFault && v.ourFault !== 'false' }); toast('Job ' + r.number); await again() })))
}

const screens = {
  floor: { label: 'Shop floor', async render(state) {
    const jobs = await api('/jobs')
    return [head('Shop floor', h('button', { class: 'primary', onclick: guard(() => order(state)) }, 'New order')), h('div', { class: 'floor' }, FLOW.slice(0, 5).map((stage) => h('section', {}, h('h3', {}, stage), jobs.filter((j) => j.stage === stage).map((j) => h('button', { class: 'ticket' + (j.late ? ' late' : ''), onclick: guard(() => open(state, j.n)) }, h('small', {}, `#${j.n} · due ${j.due.slice(5)}`), h('b', {}, j.title), h('span', {}, `${j.customer} · ${j.qty}`), stage === 'proofing' && badge(j.proof_state === 'none' ? 'proof not sent' : j.proof_state, j.proof_state === 'approved' ? 'good' : 'warn'), !!j.late && badge('late', 'bad'))))))]
  } },
  press: { label: 'Press', async render(state) {
    const [days, jobs] = await Promise.all([api('/load'), api('/jobs')])
    return [head('Press schedule'), h('div', { class: 'press' }, days.map((d) => h('div', { class: 'day' }, h('b', {}, d.date.slice(5)), h('div', { class: 'meter' }, h('i', { style: `height:${Math.min(100, d.sheets / d.capacity * 100)}%` })), h('small', {}, `${d.sheets} / ${d.capacity}`), jobs.filter((j) => j.press_day === d.date && j.stage !== 'cancelled').map((j) => h('button', { onclick: guard(() => open(state, j.n)) }, '#' + j.n)))))]
  } },
  paper: { label: 'Paper', async render(state) {
    const rows = await api('/stocks')
    return [head('Paper'), table(['Stock', 'Price a sheet', 'Sheets', ''], rows.map((s) => tr([s.name, cash(s.sheet_price), s.sheets < 2000 ? badge(s.sheets, 'bad') : s.sheets, h('button', { onclick: guard(async () => { const n = prompt('Sheets delivered'); if (!n) return; await api('/stocks/' + s.id, 'PATCH', { add: Number(n) }); await state.show() }) }, 'Delivery')])), ''), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Price a sheet', input('sheetPrice', { type: 'number', step: '0.01', required: true })), field('Sheets', input('sheets', { type: 'number', required: true })))], 'Add stock', async (v) => { await api('/stocks', 'POST', { name: v.name, sheetPrice: toCents(v.sheetPrice), sheets: Number(v.sheets) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: state.data.shop, required: true })), field('Setup charge, in cents', input('setup', { type: 'number', value: state.data.setup })), field('Markup %', input('markup', { type: 'number', value: state.data.markup })), field('Press sheets a day', input('capacity', { type: 'number', value: state.data.capacity })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function proofPage(token) {
  const p = await api('/public/proof/' + token)
  currency = p.currency
  const send = (body) => guard(async () => { await api('/public/proof/' + token, 'POST', { ...body, proof: p.proof }); await proofPage(token) })
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, p.shop), h('h1', {}, p.title), h('p', {}, `Job ${p.number} · ${p.qty} on ${p.stock} · ${cash(p.price)} · due ${p.due}`), badge(p.stage, ''),
    p.proofState === 'sent' && p.stage === 'proofing' ? [h('a', { href: p.link, target: '_blank', rel: 'noopener noreferrer' }, `Open proof ${p.proof}`), h('p', { class: 'muted' }, 'Check spelling, numbers and colours. We print exactly what you approve.'), h('button', { class: 'primary', onclick: send({ approve: true }) }, 'Approve for print'), form([field('Or tell us what to change', h('textarea', { name: 'note', rows: 3, required: true }))], 'Ask for changes', async (v) => { await api('/public/proof/' + token, 'POST', { approve: false, note: v.note, proof: p.proof }); await proofPage(token) })] : h('p', {}, p.proofState === 'approved' ? 'Approved. It is in our hands now.' : p.proofState === 'changes' ? 'We are working on your changes.' : 'Your proof is not ready yet.')))
}

const q = new URLSearchParams(location.search)
const { show } = shell({ root, appName: 'Printqueue', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.shop, ...s } } })
guard(() => (q.has('proof') ? proofPage(q.get('proof')) : show()))()
