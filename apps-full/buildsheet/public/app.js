import { $, h, api, toast, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, downloadCsv, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', current = null
const cash = (c) => money(c, currency)
const tone = { proposed: 'warn', approved: 'good', released: 'good', obsolete: 'bad' }

async function partScreen(state) {
  const p = await api('/parts/' + current)
  const boss = state.me.role === 'owner'
  const post = async (what, body = {}) => { const r = await api(`/parts/${p.number}/${what}`, 'POST', body); await state.show(); return r }
  const open = (n) => guard(async () => { current = n; await state.show() })
  return [head(`${p.number} · ${p.name}`, h('button', { onclick: guard(async () => { current = null; await state.show() }) }, '‹ Parts')), h('div', { class: 'row' }, badge(p.stage, tone[p.stage]), h('span', {}, `${p.kind} · ${p.kind === 'assembly' ? 'rolled-up cost' : 'cost'} ${cash(p.rollup)}`), p.supplier && h('span', {}, p.supplier), p.stage === 'proposed' && h('button', { class: 'primary', onclick: guard(() => post('approve')) }, 'Approve'), boss && p.stage !== 'obsolete' && h('button', { onclick: guard(async () => { if (!confirm(`Mark ${p.number} obsolete?`)) return; const r = await post('obsolete'); if (r.usedIn.length) toast('Still used in ' + r.usedIn.join(', '), 'bad') }) }, 'Obsolete')),
    p.usedIn.length > 0 && h('p', {}, 'Used in: ', p.usedIn.map((n) => h('button', { onclick: open(n) }, n))),
    p.kind === 'part' && boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Cost', input('cost', { type: 'number', step: '0.01', value: (p.cost / 100).toFixed(2) })), field('Supplier', input('supplier', { value: p.supplier })))], 'Save', (v) => post('cost', { cost: toCents(v.cost), supplier: v.supplier }))),
    p.kind === 'assembly' && [
      p.drift.length > 0 && h('div', { class: 'card drift' }, h('b', {}, `Changed since rev ${p.releases[0].rev}`), p.drift.map((d) => h('div', {}, `${d.number}: ${d.change} ${d.change === 'cost' ? `${cash(d.from)} → ${cash(d.to)}` : `${d.from} → ${d.to}`}`))),
      h('ul', { class: 'tree' }, p.tree.map((r) => h('li', { style: `--depth:${r.depth}`, class: r.kind }, h('button', { onclick: open(r.number) }, r.number), h('span', {}, r.name), h('b', {}, `× ${r.qty}`), h('small', {}, r.ref), badge(r.stage, tone[r.stage]))), !p.tree.length && h('li', {}, 'Empty bill.')),
      h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Add or change part', input('child', { required: true })), field('Quantity (0 removes)', input('qty', { type: 'number', value: 1 })), field('Reference', input('ref')))], 'Save line', (v) => post('line', { ...v, qty: Number(v.qty) }))),
      h('div', { class: 'row' }, h('button', { onclick: () => downloadCsv(`${p.number}-bom.csv`, [['number', 'name', 'qty', 'unit cost', 'supplier'], ...p.flat.map((r) => [r.number, r.name, r.qty, (r.cost / 100).toFixed(2), r.supplier])]) }, 'Purchasing CSV'), boss && h('button', { class: 'primary', onclick: guard(async () => { const note = prompt('What changed in this release?'); if (note) { const r = await post('release', { note }); toast('Released rev ' + r.rev) } }) }, 'Release')),
      p.releases.map((r) => h('details', { class: 'card' }, h('summary', {}, `Rev ${r.rev} · ${r.date} · ${r.who} · ${cash(r.cost)} · ${r.note}`), table(['Part', 'Qty', 'Unit cost'], r.rows.map((x) => tr([x.number, x.qty, cash(x.cost)])), '')))]]
}

const screens = {
  parts: { label: 'Parts', async render(state) {
    if (current) return partScreen(state)
    const d = await api('/parts')
    currency = d.currency
    const add = () => { const x = dialog('Propose a part', form([h('div', { class: 'row' }, field('Number', input('number', { required: true })), field('Name', input('name', { required: true })), field('Kind', select('kind', [['part', 'Bought part'], ['assembly', 'Assembly']], 'part'))), h('div', { class: 'row' }, field('Unit cost', input('cost', { type: 'number', step: '0.01', value: 0 })), field('Supplier', input('supplier')))], 'Propose', async (v) => { await api('/parts', 'POST', { ...v, cost: toCents(v.cost || 0) }); x.close(); await state.show() })) }
    const open = (p) => guard(async () => { current = p.number; await state.show() })
    const list = (kind) => d.parts.filter((p) => p.kind === kind)
    return [head('Parts', h('button', { class: 'primary', onclick: add }, 'New part')), h('div', { class: 'drawers' }, list('assembly').map((p) => h('button', { class: 'drawer', onclick: open(p) }, h('b', {}, p.number), h('span', {}, p.name), h('small', {}, p.rev ? `rev ${p.rev}` : 'unreleased')))), table(['Number', 'Name', 'Cost', 'Supplier', 'Status'], list('part').map((p) => tr([p.number, p.name, cash(p.cost), p.supplier, badge(p.stage, tone[p.stage])], open(p))), 'No parts yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: state.data.company, required: true })), field('Currency code', input('currency', { value: state.data.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const app = shell({ root, appName: 'Buildsheet', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.company, ...s } } })
guard(() => app.show())()
