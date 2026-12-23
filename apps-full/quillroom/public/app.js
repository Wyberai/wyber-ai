import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, when, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', current = null
const cash = (c) => money(c, currency)
const tone = { draft: '', 'internal review': 'warn', sent: 'warn', accepted: 'good', declined: 'bad', expired: 'bad' }

// Lines are typed one per row: name | quantity | price | optional
const toLines = (items) => items.map((i) => [i.name, i.qty, i.price / 100, i.optional ? 'optional' : ''].join(' | ').replace(/ \| $/, '')).join('\n')
const fromLines = (s) => s.split('\n').filter((l) => l.trim()).map((l) => { const [name, qty, price, opt] = l.split('|').map((x) => x.trim()); return { name, qty: Number(qty || 1), price: toCents(price || 0), optional: /^opt/i.test(opt ?? '') } })
const toText = (sections) => sections.map((s) => `# ${s.title}\n${s.body}`).join('\n\n')
const fromText = (s) => s.split(/^# /m).map((x) => x.trim()).filter(Boolean).map((x) => { const [title, ...rest] = x.split('\n'); return { title: title.trim(), body: rest.join('\n').trim() } })

function editor(blocks, p, onSave) {
  const body = h('textarea', { name: 'text', rows: 12, required: true }, p ? toText(p.sections) : toText(blocks))
  return form([h('div', { class: 'row' }, field('Title', input('title', { required: true, value: p?.title ?? '' })), field('Client', input('client', { required: true, value: p?.client ?? '' })), field('Client email', input('email', { type: 'email', required: true, value: p?.email ?? '' })), field('Days valid', input('valid', { type: 'number', value: p?.valid ?? 30 }))), field('Sections (start each with # Title)', body), blocks.length > 0 && h('div', { class: 'row' }, h('small', {}, 'Insert:'), blocks.map((b) => h('button', { type: 'button', onclick: () => { body.value += `\n\n# ${b.title}\n${b.body}` } }, b.title))), field('Price lines: name | quantity | price | optional', h('textarea', { name: 'lines', rows: 6, required: true }, p ? toLines(p.items) : 'Discovery | 1 | 1200'))], p ? 'Save' : 'Create draft', (v) => onSave({ title: v.title, client: v.client, email: v.email, valid: Number(v.valid), sections: fromText(v.text), items: fromLines(v.lines) }))
}

async function proposalScreen(state, blocks) {
  const p = await api('/proposals/' + current)
  const post = async (what, body = {}) => { await api(`/proposals/${p.id}/${what}`, 'POST', body); await state.show() }
  return [head(`${p.n} · ${p.title}`, h('button', { onclick: guard(async () => { current = null; await state.show() }) }, '‹ Proposals')), h('div', { class: 'row' }, badge(p.expired ? 'expired' : p.stage, tone[p.expired ? 'expired' : p.stage]), h('span', {}, `${cash(p.total)}${p.optional && !p.accepted ? ` + up to ${cash(p.optional)} of options` : ''}`), p.views > 0 && h('span', {}, `viewed ${p.views}×, last ${when(p.lastViewed)}`), p.accepted && h('b', {}, `accepted by ${p.accepted.name} on ${p.accepted.date}`)), p.note && h('p', { class: 'card' }, 'Note: ' + p.note),
    h('div', { class: 'row' }, p.stage === 'draft' && h('button', { class: 'primary', onclick: guard(() => post('submit')) }, 'Ask for review'), p.stage === 'internal review' && h('button', { class: 'primary', onclick: guard(() => post('review', { ok: true })) }, 'Approve and send'), p.stage === 'internal review' && h('button', { onclick: guard(async () => { const note = prompt('What needs changing?'); if (note) await post('review', { ok: false, note }) }) }, 'Send back'), p.stage === 'sent' && h('button', { onclick: guard(() => post('recall')) }, 'Recall to edit'), ['sent', 'accepted', 'declined'].includes(p.stage) && h('a', { href: '/?p=' + p.token, target: '_blank' }, 'Client’s page')),
    ['draft', 'internal review'].includes(p.stage) ? h('div', { class: 'card' }, editor(blocks, p, (v) => post('edit', v))) : h('article', { class: 'sheet' }, p.sections.map((s) => [h('h2', {}, s.title), h('p', {}, s.body)]))]
}

const screens = {
  proposals: { label: 'Proposals', async render(state) {
    const d = await api('/proposals')
    if (current) return proposalScreen(state, d.blocks)
    const add = () => { const x = dialog('New proposal', editor(d.blocks, null, async (v) => { const r = await api('/proposals', 'POST', v); x.close(); current = r.id; await state.show() })) }
    return [head('Proposals', h('button', { class: 'primary', onclick: add }, 'New proposal')), h('div', { class: 'stats' }, stat('Waiting on clients', cash(d.pipeline.waiting)), stat('Won', cash(d.pipeline.won)), stat('Win rate', d.pipeline.winRate == null ? '—' : d.pipeline.winRate + '%')), h('div', { class: 'desk' }, d.proposals.map((p) => h('button', { class: 'leaf', onclick: guard(async () => { current = p.id; await state.show() }) }, h('small', {}, `No. ${p.n}`), h('b', {}, p.title), h('span', {}, p.client), h('span', { class: 'sum' }, cash(p.total)), badge(p.expired ? 'expired' : p.stage, tone[p.expired ? 'expired' : p.stage]), p.views > 0 && h('small', {}, `seen ${p.views}×`)))), !d.proposals.length && h('p', { class: 'muted' }, 'Write your first proposal.')]
  } },
  library: { label: 'Library', async render(state) {
    const d = await api('/proposals')
    return [head('Library'), d.blocks.map((b) => h('div', { class: 'card' }, h('b', {}, b.title), h('p', {}, b.body))), h('div', { class: 'card' }, form([field('Title (an existing title replaces it)', input('title', { required: true })), field('Text', h('textarea', { name: 'body', rows: 5, required: true }))], 'Save section', async (v) => { await api('/blocks', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: state.data.company, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function clientPage(token, given) {
  const p = given ?? await api('/public/p/' + token)
  currency = p.currency
  const chosen = new Set(p.accepted?.options ?? [])
  const total = h('b', { class: 'sum' })
  const sum = () => { total.textContent = cash(p.items.reduce((a, i, n) => a + (!i.optional || chosen.has(n) ? i.qty * i.price : 0), 0)) }
  sum()
  const answer = async (body) => clientPage(token, await api('/public/p/' + token, 'POST', body))
  const open = p.stage === 'sent' && !p.expired
  swap(root, h('div', { class: 'page sheet' }, h('p', { class: 'muted' }, `${p.company} · proposal ${p.number} for ${p.client}`), h('h1', {}, p.title), p.sections.map((s) => [h('h2', {}, s.title), h('p', {}, s.body)]), h('h2', {}, 'Investment'), p.items.map((i, n) => h('label', { class: 'line' }, i.optional ? h('input', { type: 'checkbox', checked: chosen.has(n) ? true : null, disabled: open ? null : true, onchange: (e) => { e.target.checked ? chosen.add(n) : chosen.delete(n); sum() } }) : h('span', {}, '✓'), h('span', {}, `${i.name}${i.qty > 1 ? ` × ${i.qty}` : ''}${i.optional ? ' (optional)' : ''}`), h('span', {}, cash(i.qty * i.price)))), h('div', { class: 'line total' }, h('span', {}), h('span', {}, 'Total'), total),
    open ? h('div', { class: 'stack' }, h('small', {}, 'Offer open until ' + p.expires), form([field('Type your name to accept', input('name', { required: true }))], 'Accept proposal', (v) => answer({ name: v.name, options: [...chosen] })), h('button', { onclick: guard(async () => { const why = prompt('What stopped you?'); if (why) await answer({ decline: why }) }) }, 'Decline')) : p.stage === 'accepted' ? h('p', { class: 'stamp' }, `Accepted by ${p.accepted.name}, ${p.accepted.date}`) : h('p', {}, p.expired ? 'This offer has expired.' : 'This proposal was declined.')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Quillroom', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.company, ...s } } })
guard(() => (q.has('p') ? clientPage(q.get('p')) : app.show()))()
