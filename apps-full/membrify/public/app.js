import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, bars, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', find = ''
const cash = (c) => money(c, currency)
const tone = { active: 'good', trial: 'good', 'due soon': 'warn', lapsing: 'warn', lapsed: 'bad', cancelled: 'bad', frozen: '' }

async function open(state, n) {
  const [m, plans] = await Promise.all([api('/members/' + n), api('/plans')])
  const again = async () => { d.close(); await state.show(); await open(state, n) }
  const post = (what, body) => guard(async () => { await api(`/members/${n}/${what}`, 'POST', body ?? {}); await again() })
  const d = dialog(m.name, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(m.state, tone[m.state]), h('span', {}, `${m.plan} · paid to ${m.until} · ${m.email}`)), h('p', { class: 'muted' }, `Card code ${m.code} · ${m.visits30} visits in 30 days`), h('a', { href: '/?card=' + m.token, target: '_blank' }, 'Their card'),
    m.state !== 'frozen' && form([h('div', { class: 'row' }, field('Plan', select('planId', plans.map((p) => [p.id, `${p.name} · ${cash(p.price)}`]), m.plan_id)), field('Paid by', select('method', ['card', 'cash', 'bank'].map((x) => [x, x]), 'card')))], 'Take payment', async (v) => { const r = await api(`/members/${n}/pay`, 'POST', v); toast(`Paid to ${r.until}`); await again() }),
    h('div', { class: 'row' }, m.state === 'frozen' ? h('button', { onclick: post('freeze', { on: false }) }, 'Unfreeze') : ['active', 'due soon'].includes(m.state) && h('button', { onclick: post('freeze', { on: true }) }, 'Freeze'), state.me.role === 'owner' && m.state !== 'cancelled' && h('button', { class: 'ghost', onclick: guard(async () => { if (!confirm('Cancel this membership?')) return; await post('cancel')() }) }, 'Cancel membership')),
    table(['Date', 'Amount', 'Covers to', 'Method'], m.payments.map((p) => tr([p.date, cash(p.amount), p.covers_to, p.method])), 'No payments yet.')))
}

const screens = {
  door: { label: 'Door', async render(state) {
    const code = h('input', { class: 'code', placeholder: 'Card code', 'aria-label': 'Card code', autocomplete: 'off' })
    const out = h('div', { class: 'verdict', role: 'status' }, 'Scan or type a card code')
    const go = guard(async () => { if (!code.value) return; const r = await api('/checkin', 'POST', { code: code.value }); out.className = 'verdict ' + (r.allowed ? (r.state === 'lapsing' || r.state === 'due soon' ? 'warn' : 'yes') : 'no'); out.replaceChildren(h('strong', {}, r.allowed ? 'Come in' : 'Not today'), h('span', {}, `${r.name} · ${r.state} · paid to ${r.until}`)); code.value = ''; code.focus() })
    code.addEventListener('keydown', (e) => { if (e.key === 'Enter') go() })
    return [head('Door'), h('div', { class: 'stack door' }, code, h('button', { class: 'primary', onclick: go }, 'Check in'), out)]
  } },
  members: { label: 'Members', async render(state) {
    const [rows, plans] = await Promise.all([api('/members'), api('/plans')])
    const add = () => { const d = dialog('New member', form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Plan', select('planId', plans.map((p) => [p.id, p.name]), plans[0]?.id)), h('label', { class: 'row' }, h('input', { type: 'checkbox', name: 'trial' }), 'Start with a free week')], 'Add', async (v) => { const r = await api('/members', 'POST', { ...v, trial: !!v.trial && v.trial !== 'false' }); d.close(); await state.show(); await open(state, r.number) })) }
    const body = h('div')
    const draw = () => body.replaceChildren(table(['Name', 'Plan', 'State', 'Paid to', 'Visits 30d'], rows.filter((m) => `${m.name} ${m.email}`.toLowerCase().includes(find.toLowerCase())).map((m) => tr([m.name, m.plan, badge(m.state, tone[m.state]), m.until, m.visits30], guard(() => open(state, m.n)))), 'No members.'))
    draw()
    return [head('Members', h('input', { type: 'search', placeholder: 'Find', value: find, 'aria-label': 'Find', style: 'width:auto', oninput: (e) => { find = e.target.value; draw() } }), h('a', { href: '/?join', target: '_blank' }, 'Join page'), h('button', { class: 'primary', onclick: add }, 'New member')), body]
  } },
  report: { label: 'Health', owner: true, async render(state) {
    const r = await api('/report')
    return [head('Health', h('button', { class: 'primary', onclick: guard(async () => { const x = await api('/reminders', 'POST', {}); toast(`${x.count} reminders queued`) }) }, 'Send renewal reminders')), h('div', { class: 'stats' }, stat('Paid up', r.active), stat('On trial', r.trial), stat('Lapsing', r.lapsing), stat('Lapsed', r.lapsed), stat('Worth a month', cash(r.monthly))), bars('Takings by month', r.months, cash), h('h2', {}, 'Paid but not coming'), table(['Name', 'Last visit'], r.quiet.map((q) => tr([q.name, q.lastVisit ?? 'never'])), 'Everyone has been in recently.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const plans = await api('/plans')
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Club'), form([field('Name', input('club', { value: state.data.club, required: true })), field('Grace days after running out', input('grace', { type: 'number', value: state.data.grace })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), h('div', { class: 'card stack' }, h('h2', {}, 'Plans'), table(['Plan', 'Months', 'Price'], plans.map((p) => tr([p.name, p.months, cash(p.price)])), ''), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Months', input('months', { type: 'number', value: 1 })), field('Price', input('price', { type: 'number', step: '0.01', required: true })))], 'Add plan', async (v) => { await api('/plans', 'POST', { ...v, months: Number(v.months), price: toCents(v.price) }); await state.show() })), await adminCards(state.show))]
  } },
}

async function joinPage() {
  const p = await api('/public/plans')
  currency = p.currency
  const join = (plan) => { const d = dialog(plan.name, form([field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), plan.trial ? h('label', { class: 'row' }, h('input', { type: 'checkbox', name: 'trial', checked: true }), 'Start with a free week') : null].filter(Boolean), 'Join', async (v) => { await api('/public/join', 'POST', { ...v, planId: plan.id, trial: !!v.trial && v.trial !== 'false' }); d.close(); toast('Welcome. Your card is in your email.') })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, p.club), h('div', { class: 'plans' }, p.plans.map((x) => h('article', { class: 'card stack' }, h('h2', {}, x.name), h('strong', { class: 'price' }, cash(x.price)), h('p', { class: 'muted' }, x.months === 1 ? 'a month' : `for ${x.months} months`), h('button', { class: 'primary', onclick: () => join(x) }, 'Join'))))))
}
async function cardPage(token) {
  const m = await api('/public/card/' + token)
  swap(root, h('div', { class: 'page' }, h('div', { class: 'pass stack' }, h('small', {}, m.club), h('h1', {}, m.name), h('p', {}, `${m.plan} member since ${m.joined}`), h('div', { class: 'passcode' }, m.code), badge(m.state, tone[m.state]), h('p', {}, `Paid to ${m.until} · ${m.visits30} visits this month`))))
}

const q = new URLSearchParams(location.search)
const { show } = shell({ root, appName: 'Membrify', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.club, ...s } } })
guard(() => (q.has('card') ? cardPage(q.get('card')) : q.has('join') ? joinPage() : show()))()
