import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const tone = { reserved: '', out: 'good', 'due soon': 'warn', overdue: 'bad' }

const screens = {
  shelf: { label: 'Shelf', async render(state) {
    const [d, members] = await Promise.all([api('/shelf'), api('/members')])
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const lendTo = (it) => () => { if (!members.length) return toast('Add a member first', 'bad'); const x = dialog(it.name, form([field('Member', select('member', members.map((m) => [m.id, m.name]), members[0].id)), field('From', input('start', { type: 'date', value: d.today, min: d.today }))], 'Reserve', async (v) => { const r = await api('/loans', 'POST', { item: it.id, ...v }); toast('Due back ' + r.due); x.close(); await state.show() })) }
    const back = (l) => () => { const x = dialog('Return: ' + l.itemName, form([field('Damaged?', input('damaged', { type: 'checkbox' })), field('If so, what', input('note'))], 'Take it back', async (v) => { const r = await api(`/loans/${l.id}/return`, 'POST', { damaged: v.damaged === true || v.damaged === 'on', note: v.note }); if (r.fine) toast(`Late: ${cash(r.fine)} owing`); x.close(); await state.show() })) }
    const addItem = () => { const x = dialog('New item', form([field('Name', input('name', { required: true })), field('Kind', input('kind', { value: 'Tools' })), h('div', { class: 'row' }, field('Copies', input('copies', { type: 'number', value: 1 })), field('Loan days', input('days', { type: 'number', value: 7 })), field('Fine a day late', input('fine', { type: 'number', step: '0.01', value: 1 })))], 'Add', async (v) => { await api('/items', 'POST', { ...v, copies: Number(v.copies), days: Number(v.days), fine: toCents(v.fine || 0) }); x.close(); await state.show() })) }
    return [head('Shelf', h('a', { href: '/?shelf', target: '_blank' }, 'Public list'), state.me.role === 'owner' && h('button', { class: 'primary', onclick: addItem }, 'New item')), h('div', { class: 'shelves' }, d.items.map((it) => h('div', { class: 'thing' + (it.available ? '' : ' gone') }, h('small', {}, it.kind), h('b', {}, it.name), h('span', { class: 'pegs', 'aria-label': `${it.available} of ${it.copies} free` }, Array.from({ length: it.copies }, (_, i) => h('i', { class: i < it.available ? 'on' : '' }))), it.care && h('small', {}, 'In repair: ' + it.care), h('div', { class: 'row' }, h('button', { onclick: lendTo(it) }, 'Reserve'), it.care && h('button', { onclick: guard(() => post(`/items/${it.id}/repaired`)) }, 'Repaired'))))),
      h('h2', {}, 'Out and reserved'), table(['Item', 'Member', 'From', 'Due', 'Status', ''], d.live.map((l) => tr([l.itemName, l.memberName, l.start, l.due, badge(l.status, tone[l.status]), h('div', { class: 'row' }, l.stage === 'reserved' && h('button', { onclick: guard(() => post(`/loans/${l.id}/lend`)) }, 'Hand over'), l.stage === 'reserved' && h('button', { onclick: guard(() => post(`/loans/${l.id}/cancel`)) }, 'Cancel'), l.stage === 'out' && h('button', { onclick: back(l) }, 'Return'), l.stage === 'out' && l.status !== 'overdue' && h('button', { onclick: guard(() => post(`/loans/${l.id}/renew`)) }, 'Renew'))])), 'Everything is on the shelf.')]
  } },
  members: { label: 'Members', async render(state) {
    const rows = await api('/members')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    return [head('Members'), table(['Name', 'Email', 'Owes', '', ''], rows.map((m) => tr([m.name, m.email, cash(m.owes), h('a', { href: '/?me=' + m.token, target: '_blank' }, 'Their page'), h('div', { class: 'row' }, m.owes > 0 && h('button', { onclick: guard(() => post(`/members/${m.id}/paid`)) }, 'Fine paid'), m.blocked ? badge('paused', 'bad') : null, state.me.role === 'owner' && h('button', { onclick: guard(() => post(`/members/${m.id}/block`, { blocked: !m.blocked })) }, m.blocked ? 'Restore' : 'Pause'))])), 'No members yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Add member', async (v) => { await api('/members', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Library'), form([field('Name', input('library', { value: state.data.library, required: true })), field('Things a member can hold', input('limit', { type: 'number', value: state.data.limit })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function publicShelf() {
  const p = await api('/public/shelf')
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, p.library), h('p', {}, 'Ask at the desk to join and borrow.'), h('div', { class: 'shelves' }, p.items.map((i) => h('div', { class: 'thing' + (i.available ? '' : ' gone') }, h('small', {}, i.kind), h('b', {}, i.name), h('small', {}, `${i.days} day loan`), badge(i.available ? 'available' : 'out', i.available ? 'good' : 'warn'))))))
}
async function mePage(token, given) {
  const m = given ?? await api('/public/me/' + token)
  currency = m.currency
  const act = guard(async (body) => { await mePage(token, await api('/public/me/' + token, 'POST', body)); toast('Done') })
  swap(root, h('div', { class: 'page stack' }, h('p', {}, m.library), h('h1', {}, m.name), m.owes > 0 && badge('fine owing ' + cash(m.owes), 'bad'), m.loans.map((l) => h('article', { class: 'card stack' }, h('b', {}, l.item), h('div', { class: 'row' }, badge(l.status, tone[l.status]), h('span', {}, l.status === 'reserved' ? 'collect ' + l.start : 'due ' + l.due)), h('div', { class: 'row' }, l.status === 'reserved' && h('button', { onclick: () => act({ action: 'cancel', loan: l.id }) }, 'Cancel'), ['out', 'due soon'].includes(l.status) && h('button', { onclick: () => act({ action: 'renew', loan: l.id }) }, 'Renew')))), h('div', { class: 'card' }, h('h2', {}, 'Reserve something'), form([field('Thing', select('item', m.items.map((i) => [i.id, `${i.name}${i.available ? '' : ' (out today)'}`]), m.items[0]?.id)), field('From', input('start', { type: 'date', value: m.today, min: m.today }))], 'Reserve', (v) => act({ action: 'reserve', ...v })))))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Loanshelf', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.library, ...s } } })
guard(() => (q.has('me') ? mePage(q.get('me')) : q.has('shelf') ? publicShelf() : app.show()))()
