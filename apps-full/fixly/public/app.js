import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { new: 'warn', quoted: '', accepted: 'warn', booked: 'good', done: 'good', declined: 'bad', cancelled: 'bad' }
const COLUMNS = [['new', 'To quote'], ['quoted', 'Waiting'], ['accepted', 'To book'], ['booked', 'In the diary'], ['done', 'Done']]

async function askPage() {
  const f = await api('/public/firm')
  swap(root, h('div', { class: 'page card stack' }, h('div', { class: 'tape' }), h('h1', {}, f.firm), h('p', {}, 'Tell us what is wrong. You get a written price before anyone lifts a tool.'), form([field('Kind of work', select('trade', f.trades.map((t) => [t, t]), f.trades[0])), field('What needs doing', h('textarea', { name: 'what', rows: 4, required: true })), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Phone', input('phone', { required: true })), field('Email', input('email', { type: 'email', required: true }))), field('Address', input('address', { required: true }))], 'Ask for a quote', async (v) => { const r = await api('/public/request', 'POST', v); location.search = '?job=' + r.token })))
}
async function jobPage(token, given) {
  const j = given ?? await api('/public/job/' + token)
  const answer = (accept) => guard(async () => jobPage(token, await api('/public/job/' + token, 'POST', { accept })))
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, j.firm), h('h1', {}, j.ref), h('p', {}, j.what), badge(j.expired ? 'quote expired' : j.state, j.expired ? 'bad' : tone[j.state]), j.quote && h('div', { class: 'quote' }, h('b', {}, money(j.quote, j.currency)), h('p', {}, j.note), j.state === 'quoted' && !j.expired && h('div', { class: 'row' }, h('small', {}, `Valid until ${j.until}`), h('button', { class: 'primary', onclick: answer(true) }, 'Accept'), h('button', { onclick: answer(false) }, 'No thanks'))), j.date && h('p', {}, `${j.who} on ${j.date}, ${j.half}`), j.state === 'done' && h('p', {}, `Invoice: ${money(j.total, j.currency)}${j.parts ? ` (parts ${money(j.parts, j.currency)})` : ''} · ${j.paid ? 'paid' : 'to pay'}`)))
}

const screens = {
  board: { label: 'Jobs', async render(state) {
    const d = await api('/jobs')
    const open = (j) => () => {
      const post = async (what, body = {}) => { await api(`/jobs/${j.id}/${what}`, 'POST', body); x.close(); await state.show() }
      const able = d.hands.filter((w) => w.trades.split(',').map((t) => t.trim()).includes(j.trade))
      const x = dialog(`${j.ref} · ${j.trade}`, h('div', { class: 'stack' }, h('p', {}, j.what), h('p', {}, `${j.name}, ${j.phone} · ${j.address}`), j.quote && h('p', {}, `Quoted ${money(j.quote, d.currency)}: ${j.quote_note}`),
        ['new', 'quoted', 'declined'].includes(j.state) && form([h('div', { class: 'row' }, field('Price', input('amount', { type: 'number', step: '0.01', required: true })), field('Covers', input('note', { required: true })))], 'Send quote', (v) => post('quote', { amount: toCents(v.amount), note: v.note })),
        ['accepted', 'booked'].includes(j.state) && (able.length ? form([h('div', { class: 'row' }, field('Who', select('hand', able.map((w) => [w.id, w.name]), j.hand ?? able[0].id)), field('Day', input('date', { type: 'date', value: j.date ?? d.today, min: d.today })), field('When', select('half', [['morning', 'Morning'], ['afternoon', 'Afternoon']], j.half ?? 'morning')))], 'Book', (v) => post('book', v)) : h('p', {}, `Nobody does ${j.trade} yet.`)),
        j.state === 'booked' && j.date <= d.today && form([h('div', { class: 'row' }, field('Hours', input('hours', { type: 'number', step: '0.25', required: true })), field('Parts', input('parts', { type: 'number', step: '0.01', value: 0 })), field('Note', input('note')))], 'Finished', (v) => post('done', { hours: Number(v.hours), parts: toCents(v.parts), note: v.note })),
        j.state === 'done' && h('p', {}, `${j.hours} h · invoice ${money(j.total, d.currency)} ${j.paid ? 'paid ' + j.paid : ''}`), j.state === 'done' && !j.paid && state.me.role === 'owner' && h('button', { class: 'primary', onclick: guard(() => post('paid')) }, 'Payment received'), j.state !== 'done' && h('button', { onclick: guard(async () => { if (confirm(`Cancel ${j.ref}?`)) await post('cancel') }) }, 'Cancel job')))
    }
    return [head('Jobs', h('a', { href: '/?ask', target: '_blank' }, 'Request page')), h('div', { class: 'bench' }, COLUMNS.map(([key, label]) => h('section', {}, h('h2', {}, label), d.jobs.filter((j) => j.state === key).map((j) => h('button', { class: 'tag', onclick: open(j) }, h('b', {}, j.ref), h('span', {}, j.what.slice(0, 70)), h('small', {}, j.date ? `${j.handName} · ${j.date} ${j.half}` : `${j.name} · ${j.trade}`), j.expired && badge('expired', 'bad'), key === 'done' && !j.paid && badge('unpaid', 'warn'))))))]
  } },
  numbers: { label: 'Numbers', owner: true, async render(state) {
    const [n, d] = [await api('/numbers'), await api('/jobs')]
    return [head('Last 90 days'), h('div', { class: 'stats' }, stat('Quoted', n.quoted), stat('Won', n.quoted ? `${Math.round((n.won / n.quoted) * 100)}%` : 'none yet'), stat('Owed to you', money(n.owed, d.currency))), table(['Person', 'Jobs', 'Hours', 'Labour per hour'], n.hands.map((w) => tr([w.name, w.jobs, w.hours, money(Math.round(w.labour / w.hours), d.currency)])), 'No finished jobs yet.'), h('h2', {}, 'Team'), table(['Name', 'Trades'], d.hands.map((w) => tr([w.name, w.trades])), ''), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Trades, separated by commas', input('trades', { required: true })))], 'Add or update', async (v) => { await api('/hands', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Firm'), form([field('Name', input('firm', { value: s.firm, required: true })), field('Kinds of work', input('trades', { value: s.trades })), h('div', { class: 'row' }, field('Quotes valid, days', input('quoteDays', { type: 'number', value: s.quoteDays })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Fixly', screens, load: async () => { const s = await api('/settings'); return { title: s.firm, ...s } } })
guard(() => (q.has('ask') ? askPage() : q.has('job') ? jobPage(q.get('job')) : app.show()))()
