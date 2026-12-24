import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, when, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const STAGES = ['notified', 'assessing', 'approved', 'settled']
const tone = { notified: 'warn', assessing: '', approved: 'good', settled: 'good', declined: 'bad' }
const today = () => new Date().toLocaleDateString('en-CA')
const docLink = (l) => h('a', { href: l, target: '_blank', rel: 'noopener noreferrer' }, 'open')

async function open(state, n) {
  const c = await api('/claims/' + n)
  const boss = state.me.role === 'owner'
  const again = async () => { d.close(); await state.show(); await open(state, n) }
  const send = async (what, body) => { await api(`/claims/${n}/${what}`, 'POST', body); await again() }
  const missing = c.evidence.filter((e) => !e.received).length
  const d = dialog(`Claim ${c.n} · ${c.holder}`, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(c.stage, tone[c.stage]), h('span', {}, `${c.policy} · ${c.type} · happened ${c.happened}`)), h('p', {}, c.incident), h('p', { class: 'muted' }, `Cover left ${cash(c.coverLeft)} · excess ${cash(c.excess)} · reserve ${cash(c.reserve)}${c.settlement != null ? ' · settlement ' + cash(c.settlement) : ''}`), c.reason && h('blockquote', {}, c.reason),
    h('h3', {}, 'Documents'), h('ul', { class: 'docs' }, c.evidence.map((e) => h('li', { class: e.received ? 'in' : '' }, h('span', {}, e.name), e.received ? h('small', {}, `received ${e.received} `, !!e.link && docLink(e.link)) : !['settled', 'declined'].includes(c.stage) && h('button', { onclick: guard(async () => { await api('/evidence/' + e.id, 'POST', {}); await again() }) }, 'Mark received')))),
    c.stage === 'notified' && form([field('Reserve', input('reserve', { type: 'number', step: '0.01', required: true })), missing > 0 && boss && h('label', { class: 'row' }, h('input', { type: 'checkbox', name: 'waive' }), `Go ahead without ${missing} document(s)`)].filter(Boolean), 'Start assessment', (v) => send('assess', { reserve: toCents(v.reserve), waive: !!v.waive && v.waive !== 'false' })),
    c.stage === 'assessing' && form([field('Assessed loss', input('loss', { type: 'number', step: '0.01', required: true })), field('Reasoning', h('textarea', { name: 'reason', rows: 3, required: true }))], 'Recommend settlement', (v) => send('recommend', { loss: toCents(v.loss), reason: v.reason })),
    h('div', { class: 'row' }, c.stage === 'assessing' && c.settlement != null && h('button', { class: 'primary', onclick: guard(() => send('approve', {})) }, `Approve ${cash(c.settlement)}`), boss && c.stage === 'approved' && h('button', { class: 'primary', onclick: guard(async () => { const reference = prompt('Payment reference'); if (reference) await send('settle', { reference }) }) }, 'Record payment'), boss && ['notified', 'assessing'].includes(c.stage) && h('button', { class: 'ghost', onclick: guard(async () => { const reason = prompt('Why is it declined?'); if (reason) await send('decline', { reason }) }) }, 'Decline')),
    h('a', { href: '/?claim=' + c.token, target: '_blank' }, 'Policyholder’s page'), h('h3', {}, 'Trail'), h('ul', {}, c.notes.map((x) => h('li', {}, x.note, h('small', { class: 'muted' }, ` — ${x.who}, ${when(x.at)}`)))), form([field('Note', input('note', { required: true }))], 'Add note', (v) => send('note', v))))
}

const screens = {
  queue: { label: 'Claims', async render(state) {
    const [rows, policies] = await Promise.all([api('/claims'), api('/policies')])
    const add = () => { const d = dialog('Notify a claim', form([field('Policy', select('policy', policies.map((p) => [p.number, `${p.number} · ${p.holder} (${p.type})`]), policies[0]?.number)), field('Date it happened', input('happened', { type: 'date', max: today(), value: today() })), field('What happened', h('textarea', { name: 'incident', rows: 4, required: true }))], 'Open claim', async (v) => { const r = await api('/claims', 'POST', v); d.close(); await state.show(); await open(state, r.number) })) }
    return [head('Claims', h('a', { href: '/?notify', target: '_blank' }, 'Public claim form'), h('button', { class: 'primary', onclick: add }, 'New claim')), h('div', { class: 'flow' }, STAGES.map((s) => h('section', {}, h('h3', {}, s, h('em', {}, rows.filter((c) => c.stage === s).length)), rows.filter((c) => c.stage === s).map((c) => h('button', { class: 'file', onclick: guard(() => open(state, c.n)) }, h('small', {}, `#${c.n} · ${c.type} · ${c.age}d`), h('b', {}, c.holder), h('span', {}, c.incident.slice(0, 60)), c.missing > 0 && s === 'notified' && badge(c.missing + ' docs missing', 'warn'), c.needsAck && badge('overdue', 'bad'), c.settlement != null && badge(cash(c.settlement), 'good')))))),
      rows.some((c) => c.stage === 'declined') && [h('h2', {}, 'Declined'), table(['#', 'Holder', 'Incident'], rows.filter((c) => c.stage === 'declined').map((c) => tr([c.n, c.holder, c.incident], guard(() => open(state, c.n)))), '')]]
  } },
  policies: { label: 'Policies', async render(state) {
    const rows = await api('/policies')
    return [head('Policies'), table(['Number', 'Holder', 'Type', 'In force', 'Cover', 'Excess'], rows.map((p) => tr([p.number, p.holder, p.type, `${p.starts} to ${p.ends}`, cash(p.cover), cash(p.excess)])), 'No policies.'), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Number', input('number', { required: true })), field('Holder', input('holder', { required: true })), field('Email', input('email', { type: 'email', required: true }))), h('div', { class: 'row' }, field('Type', select('type', ['home', 'motor', 'travel'].map((x) => [x, x]), 'home')), field('Starts', input('starts', { type: 'date', required: true })), field('Ends', input('ends', { type: 'date', required: true })), field('Cover', input('cover', { type: 'number', required: true })), field('Excess', input('excess', { type: 'number', required: true })))], 'Add policy', async (v) => { await api('/policies', 'POST', { ...v, cover: toCents(v.cover), excess: toCents(v.excess) }); await state.show() }))]
  } },
  report: { label: 'Exposure', owner: true, async render() {
    const r = await api('/report')
    return [head('Exposure'), h('div', { class: 'stats' }, stat('Held in reserve', cash(r.reserves)), stat('Paid out', cash(r.paid))), table(['Type', 'Claims', 'Declined', 'Paid', 'Reserve'], r.byType.map((t) => tr([t.type, t.claims, t.declined, cash(t.paid), cash(t.reserve)])), 'No claims yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Firm'), form([field('Name', input('firm', { value: state.data.firm, required: true })), field('Handler authority limit, in cents', input('authority', { type: 'number', value: state.data.authority })), field('Days to act on a new claim', input('ack', { type: 'number', value: state.data.ack })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function notifyPage() {
  const info = await api('/public/info')
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, 'Make a claim'), h('p', {}, info.firm), h('div', { class: 'card' }, form([field('Policy number', input('policy', { required: true })), field('Email on the policy', input('email', { type: 'email', required: true })), field('Date it happened', input('happened', { type: 'date', max: today(), required: true })), field('What happened', h('textarea', { name: 'incident', rows: 5, required: true }))], 'Send claim', async (v) => { const r = await api('/public/notify', 'POST', v); swap(root, h('div', { class: 'page' }, h('h1', {}, `Claim ${r.number} received`), h('p', {}, 'We sent you a link for your documents.'))) }))))
}
async function holderPage(token) {
  const c = await api('/public/claim/' + token)
  currency = c.currency
  const at = STAGES.indexOf(c.stage)
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, c.firm), h('h1', {}, `Claim ${c.number}`), h('p', {}, `${c.happened} · ${c.incident}`), c.stage === 'declined' ? [badge('declined', 'bad'), h('p', {}, c.reason)] : h('ol', { class: 'track' }, STAGES.map((s, i) => h('li', { class: i <= at ? 'done' : '' }, s))), c.settlement != null && h('p', {}, h('b', {}, `Settlement ${cash(c.settlement)}`)),
    h('h3', {}, 'Documents we need'), c.evidence.map((e) => e.received ? h('p', {}, '✓ ' + e.name) : ['notified', 'assessing'].includes(c.stage) ? form([field(e.name + ' (link)', input('link', { type: 'url', required: true }))], 'Send', async (v) => { await api('/public/claim/' + token, 'POST', { evidence: e.id, link: v.link }); toast('Received'); await holderPage(token) }) : h('p', {}, e.name))))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Claimdesk', nav: 'side', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.firm, ...s } } })
guard(() => (q.has('claim') ? holderPage(q.get('claim')) : q.has('notify') ? notifyPage() : app.show()))()
