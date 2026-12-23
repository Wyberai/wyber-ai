import { $, h, api, toast, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, stat, bars, money, toCents, when, downloadCsv, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const tone = { submitted: 'warn', approved: 'good', paid: 'good', rejected: 'bad' }
const today = () => new Date().toLocaleDateString('en-CA')

// Phone photos are shrunk in the browser before they are sent.
const shrink = (file) => new Promise((done, fail) => {
  const img = new Image(), url = URL.createObjectURL(file)
  img.onload = () => {
    const s = Math.min(1, 900 / Math.max(img.width, img.height))
    const c = h('canvas', { width: Math.round(img.width * s), height: Math.round(img.height * s) })
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
    URL.revokeObjectURL(url)
    for (const q of [.7, .5, .35]) { const data = c.toDataURL('image/jpeg', q); if (data.length <= 180000) return done(data) }
    fail(new Error('That picture is too large'))
  }
  img.onerror = () => fail(new Error('That file is not a picture'))
  img.src = url
})

function newClaim(state) {
  let receipt = ''
  const cat = select('categoryId', state.data.categories.map((c) => [c.id, c.name]), 'travel')
  const amount = field(`Amount (${currency})`, input('amount', { type: 'number', step: '0.01', min: 0 }))
  const distance = field(`Distance (${cash(Number(state.data.mileage))} each)`, input('distance', { type: 'number', step: '0.1', min: 0 }))
  const sync = () => { amount.hidden = cat.value === 'mileage'; distance.hidden = !amount.hidden }
  cat.addEventListener('change', sync); sync()
  const file = h('input', { type: 'file', accept: 'image/*', onchange: guard(async (e) => { receipt = e.target.files[0] ? await shrink(e.target.files[0]) : '' }) })
  const d = dialog('New claim', form([field('Category', cat), field('Date', input('date', { type: 'date', required: true, value: today(), max: today() })), field('Paid to', input('merchant', { required: true })), amount, distance, field('Receipt photo', file), field('Note', input('note'))], 'Submit claim', async (v) => {
    await api('/claims', 'POST', { ...v, amount: v.categoryId === 'mileage' ? undefined : toCents(v.amount), distance: Number(v.distance), receipt })
    d.close(); await state.show(); toast('Submitted')
  }))
}

async function openClaim(state, c) {
  const { receipt } = c.hasReceipt ? await api(`/claims/${c.number}/receipt`) : {}
  const done = async () => { d.close(); await state.show() }
  const boss = state.me.role === 'owner' && c.status === 'submitted' && c.userId !== state.me.id
  const why = h('input', { placeholder: c.flags.length ? 'Why approve despite the flags? Or why reject?' : 'Reason (needed to reject)', 'aria-label': 'Reason' })
  const decide = (approve) => guard(async () => { await api(`/claims/${c.number}/decide`, 'POST', { approve, reason: why.value }); await done() })
  const d = dialog(`Claim ${c.number} · ${c.merchant}`, h('div', { class: 'stack' },
    h('div', { class: 'big' }, cash(c.amount)),
    h('p', {}, `${c.name} · ${c.category} · ${c.date}`, c.distance ? ` · ${c.distance} driven` : ''),
    h('div', { class: 'row' }, badge(c.status, tone[c.status]), c.flags.map((f) => badge(f, 'bad'))),
    !!c.note && h('p', {}, c.note),
    !!c.reason && h('p', { class: 'muted' }, `${c.decidedBy ?? ''}: ${c.reason}`),
    receipt && h('img', { src: receipt, alt: 'Receipt', class: 'receipt' }),
    boss && why, boss && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: decide(true) }, 'Approve'), h('button', { onclick: decide(false) }, 'Reject')),
    c.userId === !!state.me.id && ['submitted', 'rejected'].includes(c.status) && h('button', { class: 'ghost', onclick: guard(async () => { await api('/claims/' + c.number, 'DELETE'); await done() }) }, 'Withdraw')))
}

const list = (state, rows, empty) => table(['#', 'Date', 'Who', 'Paid to', 'Category', 'Amount', 'Status'], rows.map((c) => tr([c.number, c.date, c.name, c.merchant, c.category, cash(c.amount), h('span', { class: 'row' }, badge(c.status, tone[c.status]), c.flags.length > 0 && c.status === 'submitted' && badge('check', 'bad'))], guard(() => openClaim(state, c)))), empty)

const screens = {
  claims: { label: 'Claims', async render(state) {
    const rows = await api('/claims')
    const boss = state.me.role === 'owner'
    const waiting = rows.filter((c) => c.status === 'submitted' && c.userId !== state.me.id)
    return [head('Claims', h('button', { onclick: () => downloadCsv('claims.csv', [['number', 'date', 'who', 'paid to', 'category', 'amount', 'status'], ...rows.map((c) => [c.number, c.date, c.name, c.merchant, c.category, c.amount / 100, c.status])]) }, 'Export CSV'), h('button', { class: 'primary', onclick: () => newClaim(state) }, 'New claim')),
      boss && waiting.length > 0 && h('section', { class: 'stack' }, h('h2', {}, `To approve · ${waiting.length}`), list(state, waiting, '')),
      h('h2', {}, boss ? 'All claims' : 'Your claims'), list(state, rows, 'No claims yet.')]
  } },
  pay: { label: 'Payment runs', owner: true, async render(state) {
    const [runs, rows] = await Promise.all([api('/payruns'), api('/claims')])
    const due = rows.filter((c) => c.status === 'approved')
    const csv = (run) => downloadCsv(`payrun-${run.number}.csv`, [['person', 'email', 'amount'], ...Object.values(Object.groupBy(rows.filter((c) => c.batchId === run.id), (c) => c.email)).map((l) => [l[0].name, l[0].email, l.reduce((s, c) => s + c.amount, 0) / 100])])
    return [head('Payment runs', due.length > 0 && h('button', { class: 'primary', onclick: guard(async () => { const r = await api('/payruns', 'POST', {}); toast(`Run ${r.number}: ${cash(r.total)}`); await state.show() }) }, `Pay ${due.length} approved`)),
      h('p', { class: 'muted' }, 'A run marks claims paid and gives you a file per person for your bank.'),
      table(['Run', 'When', 'By', 'Claims', 'Total', ''], runs.map((r) => tr([r.number, when(r.at), r.who, r.count, cash(r.total), h('button', { onclick: () => csv(r) }, 'Bank file')])), 'No payments yet.')]
  } },
  budgets: { label: 'Budgets', owner: true, async render(state) {
    const month = state.month ?? today().slice(0, 7)
    const r = await api('/report?month=' + month)
    const pick = h('input', { type: 'month', value: month, 'aria-label': 'Month', style: 'width:auto', onchange: (e) => { state.month = e.target.value; state.show() } })
    const edit = (c) => { const d = dialog(c ? c.name : 'New category', form([field('Name', input('name', { required: true, value: c?.name })), field('Monthly budget', input('budget', { type: 'number', step: '0.01', value: (c?.budget ?? 0) / 100 })), field('Most per claim (0 = none)', input('maxClaim', { type: 'number', step: '0.01', value: (c?.maxClaim ?? 0) / 100 })), field('Receipt needed over (0 = never)', input('receiptOver', { type: 'number', step: '0.01', value: (c?.receiptOver ?? 2500) / 100 }))], 'Save', async (v) => { await api('/categories' + (c ? '/' + c.id : ''), c ? 'PATCH' : 'POST', { name: v.name, budget: toCents(v.budget), maxClaim: toCents(v.maxClaim), receiptOver: toCents(v.receiptOver) }); d.close(); await state.show() })) }
    return [head('Budgets', pick, h('button', { onclick: () => edit() }, 'New category')),
      h('div', { class: 'stats' }, stat('Waiting for approval', cash(r.waiting)), stat('Approved, not paid', cash(r.toPay)), stat('Spent this month', cash(r.categories.reduce((s, c) => s + c.spent, 0)))),
      h('div', { class: 'jars' }, r.categories.map((c) => { const full = c.budget ? Math.min(100, Math.round(c.spent / c.budget * 100)) : 0; return h('button', { class: 'jar' + (c.budget && c.spent > c.budget ? ' over' : ''), onclick: () => edit(state.data.categories.find((x) => x.id === c.id)) }, h('i', { style: `height:${full}%` }), h('b', {}, c.name), h('span', {}, `${cash(c.spent)} of ${cash(c.budget)}`)) })),
      bars('By person', r.byPerson, cash)]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: state.data.company, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 })), field('Mileage rate, in cents per unit', input('mileage', { type: 'number', value: state.data.mileage }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const { show } = shell({ root, appName: 'Ledgerleaf', screens, load: async () => { const [s, categories] = await Promise.all([api('/settings'), api('/categories')]); currency = s.currency; return { title: s.company, ...s, categories } } })
guard(show)()
