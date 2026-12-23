import { $, h, api, toast, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', current = null
const cash = (c) => money(c, currency)
const tone = { qualifying: 'warn', writing: '', review: 'warn', submitted: '', won: 'good', lost: 'bad', declined: '' }

const screens = {
  bids: { label: 'Bids', async render(state) {
    if (current) return bidScreen(state)
    const d = await api('/bids')
    const add = () => { const x = dialog('New opportunity', form([field('Title', input('title', { required: true })), field('Buyer', input('buyer', { required: true })), field('Deadline', input('deadline', { type: 'date', required: true })), field('Estimated value', input('value', { type: 'number', required: true }))], 'Add', async (v) => { const r = await api('/bids', 'POST', { ...v, value: toCents(v.value) }); x.close(); current = r.id; await state.show() })) }
    return [head('Bids', state.me.role === 'owner' && h('button', { class: 'primary', onclick: add }, 'New opportunity')), h('div', { class: 'stats' }, stat('Win rate', d.record.rate == null ? '—' : d.record.rate + '%'), stat('Won', cash(d.record.value)), stat('Awaiting result', cash(d.record.pending))),
      h('div', { class: 'runway' }, d.bids.map((b) => h('button', { class: 'bid', onclick: guard(async () => { current = b.id; await state.show() }) }, h('span', { class: 'countdown' + (b.days <= 5 && ['writing', 'review', 'qualifying'].includes(b.stage) ? ' hot' : '') }, h('b', {}, ['writing', 'review', 'qualifying'].includes(b.stage) ? b.days : b.stage === 'won' ? '✓' : '–'), h('small', {}, ['writing', 'review', 'qualifying'].includes(b.stage) ? 'days' : 'closed')), h('span', { class: 'what' }, h('b', {}, b.title), h('small', {}, `${b.buyer} · ${cash(b.value)}`), h('span', { class: 'fill', style: `--p:${['submitted', 'won', 'lost'].includes(b.stage) ? 100 : b.ready}%` })), badge(b.stage, tone[b.stage])))), !d.bids.length && h('p', { class: 'muted' }, 'No opportunities yet.')]
  } },
  library: { label: 'Answer library', async render(state) {
    const rows = await api('/library')
    return [head('Answer library'), rows.map((r) => h('details', { class: 'card' }, h('summary', {}, `${r.title} · used ${r.used} times`), h('p', { class: 'pre' }, r.answer))), h('div', { class: 'card' }, form([field('Title', input('title', { required: true })), field('Answer', h('textarea', { name: 'answer', rows: 6, required: true }))], 'Save to library', async (v) => { await api('/library', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: state.data.company, required: true })), field('Fit needed to bid without a reason, %', input('threshold', { type: 'number', value: state.data.threshold })), field('Lowest margin that may be submitted, %', input('minMargin', { type: 'number', value: state.data.minMargin })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function bidScreen(state) {
  const [b, d, lib] = await Promise.all([api('/bids/' + current), api('/bids'), api('/library')])
  const boss = state.me.role === 'owner'
  const post = async (path, body, method = 'POST') => { await api(path, method, body); await state.show() }
  const writing = ['writing', 'review'].includes(b.stage)
  const parts = [head(b.title, h('button', { onclick: guard(async () => { current = null; await state.show() }) }, '‹ All bids')), h('div', { class: 'row' }, badge(b.stage, tone[b.stage]), h('span', {}, `${b.buyer} · due ${b.deadline} · fit ${b.fit}%`)), b.reason && h('p', { class: 'muted' }, b.reason)]
  if (b.stage === 'qualifying') parts.push(h('div', { class: 'card' }, h('h2', {}, 'Should we bid?'), form(d.criteria.map((c, i) => field(c + ' (0–5)', input('c' + i, { type: 'number', min: 0, max: 5, value: b.scores[c] ?? 3 }))), 'Save score', (v) => post(`/bids/${b.id}/score`, { scores: Object.fromEntries(d.criteria.map((c, i) => [c, Number(v['c' + i])])) }))), boss && b.fit > 0 && h('div', { class: 'card' }, form([field('Reason (needed if the fit is low or you decline)', input('reason'))], 'Bid for it', (v) => post(`/bids/${b.id}/decide`, { go: true, reason: v.reason })), form([field('Why not', input('reason', { required: true }))], 'Decline', (v) => post(`/bids/${b.id}/decide`, { go: false, reason: v.reason }))))
  if (b.items.length || writing) parts.push(h('h2', {}, `Questions · ${b.ready}% of the marks ready`), b.items.map((q) => h('details', { class: 'card q ' + q.status }, h('summary', {}, `${q.no}. ${q.question} `, badge(q.status, q.status === 'approved' ? 'good' : 'warn'), ` ${q.words}/${q.limit_words} words · ${q.weight}%${q.owner ? ' · ' + q.owner : ''}`), writing ? [form([field('Answer', h('textarea', { name: 'answer', rows: 8 }, q.answer))], 'Save draft', (v) => post('/questions/' + q.id, { answer: v.answer })), h('div', { class: 'row' }, h('button', { onclick: guard(() => post('/questions/' + q.id, { take: true })) }, 'I’ll write it'), boss && h('button', { class: 'primary', onclick: guard(() => post('/questions/' + q.id, { approve: true })) }, 'Approve'), lib.length > 0 && select('lib', [['', 'Use a library answer…'], ...lib.map((l) => [l.id, l.title])], ''))] : h('p', { class: 'pre' }, q.answer))))
  if (writing) {
    parts.push(h('div', { class: 'card' }, form([field('Question', input('question', { required: true })), h('div', { class: 'row' }, field('Word limit', input('limit', { type: 'number', value: 500 })), field('Weighting %', input('weight', { type: 'number', value: 20 })))], 'Add question', (v) => post(`/bids/${b.id}/questions`, { question: v.question, limit: Number(v.limit), weight: Number(v.weight) }))),
      h('h2', {}, `Price ${cash(b.pricing.total)} · margin ${b.pricing.margin}%`), table(['Item', 'Qty', 'Cost', 'Price', ''], b.pricing.lines.map((l) => tr([l.item, l.qty, cash(l.cost), cash(l.price), h('button', { onclick: guard(() => post('/lines/' + l.id, {}, 'DELETE')) }, 'Remove')])), 'No lines yet.'),
      h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Item', input('item', { required: true })), field('Qty', input('qty', { type: 'number', value: 1 })), field('Our cost each', input('cost', { type: 'number', step: '0.01' })), field('Price each', input('price', { type: 'number', step: '0.01' })))], 'Add line', (v) => post(`/bids/${b.id}/lines`, { item: v.item, qty: Number(v.qty), cost: toCents(v.cost || 0), price: toCents(v.price || 0) }))),
      b.problems.length ? h('div', { class: 'card' }, h('h3', {}, 'Before you can submit'), h('ul', {}, b.problems.map((p) => h('li', {}, p)))) : boss && h('button', { class: 'primary', onclick: guard(() => post(`/bids/${b.id}/submit`, {})) }, 'Mark submitted'))
    setTimeout(() => document.querySelectorAll('select[name=lib]').forEach((el, i) => el.addEventListener('change', guard(async () => { if (el.value) { const open = el.closest('details'); const q = b.items[[...document.querySelectorAll('details.q')].indexOf(open)]; await post(`/questions/${q.id}/use`, { libraryId: el.value }); toast('Copied in: check it fits this buyer') } }))))
  }
  if (b.stage === 'submitted' && boss) parts.push(h('div', { class: 'card' }, form([field('Result', select('outcome', [['won', 'Won'], ['lost', 'Lost']], 'won')), field('What the buyer said', input('reason', { required: true }))], 'Record result', (v) => post(`/bids/${b.id}/outcome`, v))))
  return parts
}

const app = shell({ root, appName: 'Tenderflow', nav: 'side', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.company, ...s } } })
guard(() => app.show())()
