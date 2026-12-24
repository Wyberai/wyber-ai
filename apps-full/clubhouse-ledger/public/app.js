import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', current = null
const cash = (c) => (c < 0 ? money(-c, currency) + ' credit' : money(c, currency))
const tone = { settled: 'good', 'part paid': 'warn', reminded: 'warn', open: 'bad' }

async function accountScreen(state) {
  const m = await api('/members/' + current)
  const d = await api('/club')
  const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
  const qty = d.bar.map((b) => input(b.name, { type: 'number', min: 0, value: 0, 'aria-label': b.name }))
  return [head(m.name, h('button', { onclick: guard(async () => { current = null; await state.show() }) }, '‹ Accounts'), h('a', { href: '/?me=' + m.token, target: '_blank' }, 'Their page')), h('div', { class: 'row' }, h('b', { class: 'balance' }, cash(m.balance)), badge(m.stage, tone[m.stage]), h('span', {}, m.grade)),
    h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Bar tab'), form(d.bar.map((b, i) => h('label', { class: 'line' }, `${b.name} ${cash(b.price)}`, qty[i])), 'Add to tab', (v) => post(`/members/${m.id}/tab`, { items: d.bar.map((b) => ({ name: b.name, qty: Number(v[b.name]) })) }))), h('div', { class: 'card stack' }, h('h2', {}, 'Take payment'), form([field('Amount', input('amount', { type: 'number', step: '0.01', value: m.balance > 0 ? (m.balance / 100).toFixed(2) : '', required: true })), field('How', select('method', [['cash', 'Cash'], ['card', 'Card'], ['bank', 'Bank']], 'card'))], 'Record', (v) => post(`/members/${m.id}/pay`, { amount: toCents(v.amount), method: v.method })))),
    table(['Date', 'What', 'By', 'Amount', ''], m.entries.map((e) => tr([e.date, e.what, e.who, cash(e.amount), state.me.role === 'owner' && !e.reverses && !e.reversed && h('button', { onclick: guard(async () => { const reason = prompt('Why reverse this?'); if (reason) await post(`/entries/${e.id}/reverse`, { reason }) }) }, 'Reverse')])), 'No entries.')]
}

const screens = {
  accounts: { label: 'Accounts', async render(state) {
    const d = await api('/club')
    currency = d.currency
    if (current) return accountScreen(state)
    const boss = state.me.role === 'owner'
    const owed = d.members.reduce((a, m) => a + Math.max(0, m.balance), 0)
    return [head('Accounts', boss && h('button', { onclick: guard(async () => { const season = prompt('Which season?', d.today.slice(0, 4)); if (season) { const r = await api('/subs', 'POST', { season }); toast(`${r.raised} raised`); await state.show() } }) }, 'Raise subscriptions'), boss && h('button', { class: 'primary', onclick: guard(async () => { const r = await api('/remind', 'POST', {}); toast(`${r.reminded} reminded`); await state.show() }) }, 'Send reminders')), h('div', { class: 'stats' }, stat('Owed to the club', cash(owed)), stat('Members', d.members.length), stat('Owing', d.members.filter((m) => m.balance > 0).length)), table(['Name', 'Grade', 'Balance', 'Status'], d.members.map((m) => tr([m.name, m.grade, cash(m.balance), badge(m.stage, tone[m.stage])], guard(async () => { current = m.id; await state.show() }))), 'No members yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Grade', select('grade', d.grades.map((g) => [g.name, `${g.name} ${cash(g.subs)}, match ${cash(g.fee)}`]), d.grades[0].name)))], 'Add member', async (v) => { await api('/members', 'POST', v); await state.show() }))]
  } },
  fixtures: { label: 'Fixtures', async render(state) {
    const d = await api('/club')
    currency = d.currency
    const charge = (f) => () => { const x = dialog(`Who played ${f.opponent}?`, form(d.members.map((m) => h('label', {}, input(m.id, { type: 'checkbox', checked: f.answers.some((a) => a.member === m.id && a.answer === 'yes') ? true : null }), ` ${m.name}`)), 'Charge match fees', async (v) => { await api(`/fixtures/${f.id}/played`, 'POST', { members: d.members.filter((m) => v[m.id]).map((m) => m.id) }); x.close(); await state.show() })) }
    return [head('Fixtures'), d.fixtures.map((f) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('b', {}, `${f.date} v ${f.opponent}`), h('span', {}, f.place), f.played ? badge('played', 'good') : h('button', { onclick: charge(f) }, 'Record who played')), h('div', { class: 'row' }, f.answers.map((a) => badge(a.name, a.answer === 'yes' ? 'good' : a.answer === 'no' ? 'bad' : 'warn'))))), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Date', input('date', { type: 'date', value: d.today })), field('Opponent', input('opponent', { required: true })), field('Where', input('place', { required: true })))], 'Add fixture', async (v) => { await api('/fixtures', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Club'), form([field('Name', input('club', { value: state.data.club, required: true })), field('Tab limit, in cents', input('limit', { type: 'number', value: state.data.limit })), field('Currency code', input('currency', { value: state.data.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function mePage(token, given) {
  const m = given ?? await api('/public/me/' + token)
  currency = m.currency
  swap(root, h('div', { class: 'page stack' }, h('p', {}, m.club), h('h1', {}, m.name), h('b', { class: 'balance' }, m.balance > 0 ? `${cash(m.balance)} to pay` : cash(m.balance)), m.fixtures.map((f) => h('div', { class: 'card row' }, h('b', {}, `${f.date} v ${f.opponent}`), h('small', {}, f.place), ['yes', 'maybe', 'no'].map((a) => h('button', { class: f.answer === a ? 'primary' : '', onclick: guard(async () => mePage(token, await api('/public/me/' + token, 'POST', { fixture: f.id, answer: a }))) }, a)))), table(['Date', 'What', 'Amount'], m.entries.map((e) => tr([e.date, e.what, cash(e.amount)])), 'Nothing yet.')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Clubhouse Ledger', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.club, ...s } } })
guard(() => (q.has('me') ? mePage(q.get('me')) : app.show()))()
