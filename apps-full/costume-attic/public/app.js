import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { hanging: 'good', hired: 'warn', cleaning: 'warn', incomplete: 'bad' }
const hanger = (i) => h('div', { class: 'hanger', style: `--i:${i}` }, h('i'))
const curtains = () => h('div', { class: 'curtains' }, h('i'), h('i'))

async function looksPage() {
  const d = await api('/public/looks')
  const book = (l) => () => { const x = dialog(l.name, form([h('div', { class: 'row' }, field('Collect', input('collect', { type: 'date', min: d.today, required: true })), field('Bring back', input('back', { type: 'date', min: d.today, required: true }))), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))), field('Height, chest, waist', input('measures', { required: true }))], 'Reserve', async (v) => { const r = await api('/public/book', 'POST', { ...v, look: l.id }); x.close(); location.search = '?hire=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, curtains(), h('h1', {}, d.shop), h('p', {}, 'Borrow the whole look. Every piece counted.'), h('div', { class: 'rail' }, d.looks.map((l, i) => h('article', { class: 'card stack' }, hanger(i), h('small', {}, `${l.era} · size ${l.size}`), h('h2', {}, l.name), h('p', {}, l.about), h('ul', {}, l.pieces.map((p) => h('li', {}, p))), h('b', {}, `${money(l.fee, d.currency)} hire + ${money(l.deposit, d.currency)} deposit`), l.taken.map((t) => h('small', {}, `out ${t.collect} to ${t.back}`)), badge(l.stage, tone[l.stage]), l.stage !== 'incomplete' && h('button', { class: 'primary', onclick: book(l) }, 'Reserve'))))))
}
async function hirePage(token, given) {
  const d = given ?? await api('/public/hire/' + token)
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, d.shop), h('h1', {}, d.ref), h('h2', {}, d.look), badge(d.state, d.state === 'cancelled' ? 'bad' : 'good'), h('p', {}, `Collect ${d.collect}, back by ${d.back}`), h('p', {}, `Hire ${money(d.fee, d.currency)}, deposit ${money(d.deposit, d.currency)}`), h('ul', {}, d.pieces.map((p) => h('li', {}, p))), d.withheld !== null && h('b', {}, `Deposit back: ${money(d.deposit - d.withheld, d.currency)}`), d.notes && h('small', {}, d.notes), d.state === 'booked' && h('button', { onclick: guard(async () => { if (confirm('Cancel the reservation?')) await hirePage(token, await api(`/public/hire/${token}/cancel`, 'POST', {})) }) }, 'Cancel')))
}

const screens = {
  desk: { label: 'Desk', async render(state) {
    const d = await api('/rail')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const check = (hire) => () => { const pieces = d.looks.find((l) => l.id === hire.look).pieces.filter((p) => p.state === 'here'); const boxes = pieces.map((p) => [p, h('input', { type: 'checkbox', checked: true })]); const x = dialog(`${hire.ref}: count it back`, form([h('div', { class: 'stack' }, boxes.map(([p, box]) => h('label', { class: 'row' }, box, p.name))), h('div', { class: 'row' }, field('Damage charge', input('damage', { type: 'number', step: '0.01', value: 0 })), field('Note', input('notes')))], 'Returned', async (v) => { await api(`/hires/${hire.id}/back`, 'POST', { pieces: boxes.filter(([, b]) => b.checked).map(([p]) => p.id), damage: toCents(v.damage), notes: v.notes }); x.close(); await state.show() })) }
    return [head('Desk', h('a', { href: '/?looks', target: '_blank' }, 'Public rail')), table(['Ref', 'Look', 'Who', 'Collect', 'Back', 'State', 'Deposit', ''], d.hires.map((x) => tr([x.ref, x.look_name, `${x.name} (${x.measures})`, x.collect, x.back, badge(x.overdue ? 'overdue' : x.state, x.overdue ? 'bad' : tone[x.state]), x.withheld === null ? money(x.deposit, d.currency) : `${money(x.deposit - x.withheld, d.currency)} back`, x.state === 'booked' ? h('button', { class: 'primary', onclick: guard(() => post(`/hires/${x.id}/out`)) }, 'Collected') : x.state === 'out' ? h('button', { class: 'primary', onclick: check(x) }, 'Check back') : x.state === 'cleaning' ? h('button', { onclick: guard(() => post(`/hires/${x.id}/clean`)) }, 'Cleaned') : ''])), 'No hires yet.')]
  } },
  rail: { label: 'Rail', async render(state) {
    const d = await api('/rail')
    const piece = (l) => () => { const x = dialog(`Add a piece to ${l.name}`, form([field('Piece', input('name', { required: true })), field('Replacement cost', input('replace_cost', { type: 'number', step: '0.01', required: true }))], 'Add', async (v) => { await api(`/looks/${l.id}/pieces`, 'POST', { name: v.name, replace_cost: toCents(v.replace_cost) }); x.close(); await state.show() })) }
    const setState = (p) => { const s = select('state', ['here', 'mending', 'missing'].map((v) => [v, v]), p.state); s.addEventListener('change', guard(async () => { await api(`/pieces/${p.id}/state`, 'POST', { state: s.value }); await state.show() })); return s }
    return [head('Rail'), h('div', { class: 'rail' }, d.looks.map((l, i) => h('article', { class: 'card stack' }, hanger(i), h('b', {}, `${l.name} (${l.size})`), badge(l.stage, tone[l.stage]), l.pieces.map((p) => h('div', { class: 'row' }, h('span', {}, p.name), setState(p))), h('button', { onclick: piece(l) }, 'Add piece')))), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Look', input('name', { required: true })), field('Era or theme', input('era', { required: true })), field('Size', input('size', { required: true }))), h('div', { class: 'row' }, field('Hire fee', input('fee', { type: 'number', step: '0.01', value: 25 })), field('Deposit', input('deposit', { type: 'number', step: '0.01', value: 50 }))), field('About', input('about', { required: true }))], 'Add or update look', async (v) => { await api('/looks', 'POST', { ...v, fee: toCents(v.fee), deposit: toCents(v.deposit) }); toast('Saved'); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Cleaning days between hires', input('turnaround', { type: 'number', value: s.turnaround })), field('Late fee a day, cents', input('lateDay', { type: 'number', value: s.lateDay })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Costume Attic', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('looks') ? looksPage() : q.has('hire') ? hirePage(q.get('hire')) : app.show()))()
