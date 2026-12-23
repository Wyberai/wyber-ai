import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { bench: 'warn', tested: 'good', reserved: 'warn', sold: '' }
const needle = () => h('div', { class: 'meter' }, h('i'), h('span', {}, 'VU'))
const reel = (i) => h('div', { class: 'reel', style: `--i:${i}` })

async function shopPage() {
  const d = await api('/public/units')
  const hold = (u) => () => { const x = dialog(`Hold the ${u.maker} ${u.model}`, form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Hold it', async (v) => { const r = await api('/public/reserve', 'POST', { ...v, unit: u.id }); x.close(); location.search = '?mine=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, needle(), h('h1', {}, d.shop), h('p', {}, `Old hi-fi, serviced, tested and warranted for ${d.warranty} days. One of each.`), h('div', { class: 'shelf' }, d.units.map((u, i) => h('article', { class: 'card stack unit' }, h('div', { class: 'row' }, reel(i), reel(i + 1)), h('small', {}, `${u.kind} · ${u.year} · grade ${u.grade}`), h('h2', {}, `${u.maker} ${u.model}`), u.story && h('p', {}, u.story), h('ul', {}, u.work.map((w) => h('li', {}, w))), h('div', { class: 'row' }, h('b', {}, money(u.price, d.currency)), badge(u.state === 'tested' ? `tested ${u.tested}` : u.state, tone[u.state])), u.state === 'tested' && h('button', { class: 'primary', onclick: hold(u) }, 'Hold'))), !d.units.length && h('p', {}, 'Everything is on the bench. Come back soon.'))))
}
async function minePage(token, given) {
  const d = given ?? await api('/public/sale/' + token)
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, d.shop), h('h1', {}, `${d.maker} ${d.model}`), h('small', {}, `Serial ${d.serial} · ${money(d.price, d.currency)}`), badge(d.state === 'held' ? `held until ${d.held_until}` : d.state === 'sold' ? `warranty to ${d.warranty_until}` : d.state, d.state === 'lapsed' ? 'bad' : 'good'), h('h2', {}, 'Service record'), h('ul', {}, d.work.map((w) => h('li', {}, w))), d.faults.map((f) => h('div', { class: 'card' }, h('b', {}, f.what), h('p', {}, f.fixed ? `Fixed ${f.fixed}: ${f.answer}` : `Reported ${f.at}`))), d.state === 'sold' && form([field('Something wrong?', input('what', { required: true }))], 'Report a fault', async (v) => { await minePage(token, await api(`/public/sale/${token}/fault`, 'POST', v)); toast('Reported') })))
}

const screens = {
  bench: { label: 'Bench', async render(state) {
    const d = await api('/bench')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const work = (u) => () => { const x = dialog(`Work on ${u.serial}`, form([field('What was done', input('done', { required: true })), h('div', { class: 'row' }, field('Parts cost', input('part_cost', { type: 'number', step: '0.01', value: 0 })), field('Minutes', input('minutes', { type: 'number', value: 30 })))], 'Record', async (v) => { await post(`/units/${u.id}/work`, { done: v.done, part_cost: toCents(v.part_cost), minutes: Number(v.minutes) }); x.close() })) }
    const pass = (u) => () => { const boxes = d.checks.map((c) => [c, h('input', { type: 'checkbox' })]); const x = dialog(`Test ${u.serial}`, form([h('div', { class: 'stack' }, boxes.map(([c, b]) => h('label', { class: 'row' }, b, c))), field('Sale price', input('price', { type: 'number', step: '0.01', value: u.price ? u.price / 100 : '', required: true }))], 'Passed', async (v) => { await post(`/units/${u.id}/pass`, { checks: boxes.filter(([, b]) => b.checked).map(([c]) => c), price: toCents(v.price) }); x.close() })) }
    const open = d.units.filter((u) => u.state !== 'sold')
    return [head('Bench', h('a', { href: '/?shop', target: '_blank' }, 'Shop page')), h('div', { class: 'shelf' }, open.map((u) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('b', {}, `${u.maker} ${u.model}`), badge(u.state, tone[u.state])), h('small', {}, `${u.serial} · in ${u.bought}`), u.work.map((w) => h('small', {}, `${w.at} ${w.done} (${w.minutes} min)`)), h('small', {}, `Spent ${money(u.spent, d.currency)}${u.margin !== null ? `, margin ${money(u.margin, d.currency)}` : ''}`), u.state !== 'reserved' && h('div', { class: 'row' }, h('button', { onclick: work(u) }, 'Add work'), u.state === 'bench' && h('button', { class: 'primary', onclick: pass(u) }, 'Test'))))), h('h2', {}, 'Book in'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Serial', input('serial', { required: true })), field('Maker', input('maker', { required: true })), field('Model', input('model', { required: true }))), h('div', { class: 'row' }, field('Type', input('kind', { value: 'Turntable' })), field('Year', input('year', { type: 'number', value: 1978 })), field('Grade', select('grade', ['A', 'B', 'C'].map((g) => [g, g]), 'B')), field('Paid', input('cost', { type: 'number', step: '0.01', required: true }))), field('Story for the shop page', input('story'))], 'Book in', async (v) => { await post('/units', { ...v, year: Number(v.year), cost: toCents(v.cost) }) }))]
  } },
  sales: { label: 'Sales', async render(state) {
    const d = await api('/bench')
    const fix = (f) => () => { const x = dialog(`${f.serial}: ${f.what}`, form([field('What was done', input('answer', { required: true }))], 'Close', async (v) => { await api(`/faults/${f.id}/fixed`, 'POST', v); x.close(); await state.show() })) }
    return [head('Sales'), h('h2', {}, 'Held'), table(['Unit', 'For', 'Price', 'Until', ''], d.holds.map((s) => tr([`${s.maker} ${s.model} (${s.serial})`, `${s.name}, ${s.email}`, money(s.price, d.currency), s.held_until, h('button', { class: 'primary', onclick: guard(async () => { await api(`/sales/${s.id}/sold`, 'POST', {}); await state.show() }) }, 'Paid')])), 'Nothing held.'), h('h2', {}, 'Faults'), table(['Serial', 'Fault', 'From', 'Cover', ''], d.faults.map((f) => tr([f.serial, f.what, f.name, badge(f.in_warranty ? 'in warranty' : 'out of warranty', f.in_warranty ? 'good' : 'warn'), f.fixed ? f.answer : h('button', { onclick: fix(f) }, 'Close')])), 'No faults.'), h('h2', {}, 'Sold'), table(['Unit', 'Serial', 'Margin'], d.units.filter((u) => u.state === 'sold').map((u) => tr([`${u.maker} ${u.model}`, u.serial, money(u.margin, d.currency)])), 'Nothing sold yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Warranty, days', input('warranty', { type: 'number', value: s.warranty })), field('Hold, days', input('hold', { type: 'number', value: s.hold })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Vintage Volt', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('shop') ? shopPage() : q.has('mine') ? minePage(q.get('mine')) : app.show()))()
