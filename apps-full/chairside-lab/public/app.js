import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, bars, money, toCents, downloadCsv, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', month = null
const cash = (c) => money(c, currency)
const STAGES = ['received', 'design', 'milling', 'finishing', 'shipped']

const rx = (d, send, practices) => {
  const x = dialog('Prescription', form([practices && field('Practice', select('practice', practices.map((p) => [p.id, p.name]), practices[0]?.id)), h('div', { class: 'row' }, field('Patient initials or number', input('patient', { required: true })), field('Teeth', input('teeth', { required: true, placeholder: 'e.g. 14, 15' })), field('Shade', input('shade'))), h('div', { class: 'row' }, field('Product', select('product', d.products.map((p) => [p.name, `${p.name} (${p.days} days)`]), d.products[0].name)), field('Fit date (blank = earliest)', input('due', { type: 'date' })), field('Remake of case (optional)', input('remakeOf'))), field('Why a remake', input('reason')), field('Instructions', h('textarea', { name: 'instructions', rows: 3 })), practices && h('label', {}, input('rush', { type: 'checkbox' }), ' Rush: accept a shorter date')], 'Send', async (v) => { await send({ ...v, rush: !!v.rush }); x.close() }))
}
// Each case is a tray with a stripe for how far it has come.
const tray = (c, extra) => h('article', { class: `tray${c.late ? ' late' : ''}${c.held ? ' held' : ''}` }, h('div', { class: 'row' }, h('b', {}, c.ref), c.remake && badge('remake of ' + c.remake, 'bad'), c.late && badge('late', 'bad'), c.held && badge('question', 'warn')), h('span', {}, `${c.product} · ${c.teeth}${c.shade ? ' · ' + c.shade : ''}`), h('small', {}, `${c.practiceName ? c.practiceName + ' · ' : ''}${c.patient} · fit ${c.due}`), h('div', { class: 'pips' }, STAGES.map((s, i) => h('i', { class: i <= STAGES.indexOf(c.stage) ? 'on' : '', title: s }))), extra)

const screens = {
  bench: { label: 'Bench', async render(state) {
    const d = await api('/bench')
    currency = d.currency
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const controls = (c) => c.stage !== 'shipped' && h('div', { class: 'row' }, c.question && h('small', {}, `Q: ${c.question}${c.answer ? ' → ' + c.answer : ''}`), h('button', { class: 'primary', disabled: c.held ? true : null, onclick: guard(() => post(`/cases/${c.id}/advance`)) }, `→ ${STAGES[STAGES.indexOf(c.stage) + 1]}`), h('button', { onclick: guard(async () => { const question = prompt('Ask the practice'); if (question) await post(`/cases/${c.id}/ask`, { question }) }) }, 'Ask'))
    return [head('Bench', h('button', { class: 'primary', onclick: () => { if (!d.practices.length) return toast('Add a practice first', 'bad'); rx(d, async (v) => { await api('/cases', 'POST', v); await state.show() }, d.practices) } }, 'New case')), h('div', { class: 'bench' }, STAGES.map((s) => h('section', {}, h('h2', {}, s), d.cases.filter((c) => c.stage === s).map((c) => tray(c, controls(c))))))]
  } },
  practices: { label: 'Practices', async render(state) {
    const d = await api('/bench')
    const boss = state.me.role === 'owner'
    return [head('Practices'), table(['Practice', 'Email', ''], d.practices.map((p) => tr([p.name, p.email, h('a', { href: '/?practice=' + p.token, target: '_blank' }, 'Their page')])), 'No practices yet.'), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Practice name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Add practice', async (v) => { await api('/practices', 'POST', v); await state.show() })), h('h2', {}, 'Price list'), table(['Product', 'Price', 'Days'], d.products.map((p) => tr([p.name, cash(p.price), p.days])), ''), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Product', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Days needed', input('days', { type: 'number', required: true })))], 'Add or update', async (v) => { await api('/products', 'POST', { name: v.name, price: toCents(v.price), days: Number(v.days) }); await state.show() }))]
  } },
  reports: { label: 'Reports', async render(state) {
    const q = await api('/quality')
    const d = await api('/bench')
    month ??= d.today.slice(0, 7)
    const lines = state.me.role === 'owner' ? await api('/billing?month=' + month) : []
    return [head('Reports'), h('div', { class: 'stats' }, stat('Sent, 90 days', q.sent), stat('On time', q.onTime == null ? '—' : q.onTime + '%'), stat('Remakes', q.remakeRate + '%')), bars('Remakes by product', q.byProduct), state.me.role === 'owner' && [h('div', { class: 'row' }, h('h2', {}, 'Billing'), input('month', { type: 'month', value: month, onchange: guard(async (e) => { month = e.target.value; await state.show() }) }), h('button', { onclick: () => downloadCsv(`billing-${month}.csv`, [['practice', 'case', 'product', 'sent', 'amount'], ...lines.map((l) => [l.practice, l.ref, l.product, l.shipped, (l.price / 100).toFixed(2)])]) }, 'CSV'), h('b', {}, cash(lines.reduce((a, l) => a + l.price, 0)))), table(['Practice', 'Case', 'Product', 'Sent', 'Amount'], lines.map((l) => tr([l.practice, l.ref, l.product, l.shipped, l.remake ? 'remake, no charge' : cash(l.price)])), 'Nothing sent that month.')]]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Laboratory'), form([field('Name', input('lab', { value: state.data.lab, required: true })), field('Currency code', input('currency', { value: state.data.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function practicePage(token, given) {
  const p = given ?? await api('/public/practice/' + token)
  const send = async (body) => { await practicePage(token, await api('/public/practice/' + token, 'POST', body)); toast('Sent') }
  swap(root, h('div', { class: 'page stack' }, h('p', {}, p.lab), h('h1', {}, p.name), h('button', { class: 'primary', onclick: () => rx(p, send) }, 'Send a prescription'), p.cases.map((c) => tray({ ...c, held: c.question && !c.answer }, h('div', { class: 'stack' }, h('small', {}, c.shipped ? 'sent ' + c.shipped : c.stage), c.question && !c.answer && form([field(c.question, input('answer', { required: true }))], 'Answer', (v) => send({ id: c.id, answer: v.answer }))))), !p.cases.length && h('p', {}, 'No cases yet.')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Chairside Lab', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.lab, ...s } } })
guard(() => (q.has('practice') ? practicePage(q.get('practice')) : app.show()))()
