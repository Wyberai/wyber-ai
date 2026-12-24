import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', picked = null, holding = null
const cash = (c) => money(c, currency)
const later = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')

const screens = {
  map: { label: 'Pitch map', async render(state) {
    const dates = await api('/markets')
    const m = dates.find((x) => x.id === picked) ?? dates.find((x) => x.date >= later(0)) ?? dates.at(-1)
    if (!m) return [head('Pitch map'), h('p', {}, 'Add a market date first.')]
    picked = m.id
    const [l, traders] = await Promise.all([api('/markets/' + m.id), api('/traders')])
    const boss = state.me.role === 'owner'
    const act = (path, body) => guard(async () => { await api(path, 'POST', body ?? {}); holding = null; await state.show() })
    const open = (p) => {
      if (holding) return act(`/bookings/${holding}/allocate`, { pitchId: p.id })()
      if (!p.bookingId) return toast(`${p.label} is free · ${cash(p.fee)}${p.power ? ' · power' : ''}`)
      const d = dialog(`${p.label} · ${p.trader}`, h('div', { class: 'stack' }, h('p', {}, `${p.category} · fee ${cash(p.booked)} · ${p.paid ? 'paid' : 'not paid'}`), h('div', { class: 'row' }, !p.paid && boss && h('button', { class: 'primary', onclick: () => { d.close(); act(`/bookings/${p.bookingId}/pay`)() } }, 'Fee received'), h('button', { onclick: () => { d.close(); act(`/bookings/${p.bookingId}/attended`, { here: true })() } }, 'Arrived'), h('button', { onclick: () => { d.close(); act(`/bookings/${p.bookingId}/attended`, { here: false })() } }, 'Did not come'), !p.paid && h('button', { class: 'ghost', onclick: () => { d.close(); act(`/bookings/${p.bookingId}/allocate`, {})() } }, 'Take off the pitch'))))
    }
    const columns = Math.max(1, ...l.pitches.map((p) => p.col))
    const approved = traders.filter((t) => t.approved)
    return [head('Pitch map', select('date', dates.map((x) => [x.id, x.date + (x.cancelled ? ' (cancelled)' : '')]), m.id), boss && !m.cancelled && h('button', { class: 'ghost', onclick: guard(async () => { if (!confirm('Cancel this market date?')) return; const r = await api(`/markets/${m.id}/cancel`, 'POST', {}); toast(r.refunds ? `Refund ${cash(r.refunds)}` : 'Cancelled'); await state.show() }) }, 'Cancel date'), boss && h('button', { onclick: () => { const d = dialog('New market date', form([field('Date', input('date', { type: 'date', required: true, min: later(1) })), field('Note', input('note'))], 'Add', async (v) => { await api('/markets', 'POST', v); d.close(); await state.show() })) } }, 'New date')),
      m.cancelled ? badge('cancelled', 'bad') : null,
      h('div', { class: 'yard', style: `grid-template-columns:repeat(${columns}, minmax(92px, 1fr))` }, l.pitches.map((p) => h('button', { class: 'pitch ' + (p.bookingId ? p.category : 'empty') + (p.power ? ' power' : ''), style: `grid-row:${p.row};grid-column:${p.col}`, onclick: () => open(p) }, h('b', {}, p.label), h('span', {}, p.trader ?? 'free'), p.bookingId && !p.paid && h('small', {}, 'unpaid')))),
      h('h2', {}, `Waiting for a pitch · ${l.requests.length}`), holding && h('p', {}, 'Now choose a pitch on the map.'),
      h('div', { class: 'row' }, l.requests.map((r) => h('button', { class: holding === r.id ? 'primary' : '', onclick: () => { holding = holding === r.id ? null : r.id; state.show() } }, `${r.name} · ${r.category}${r.power ? ' · needs power' : ''}`)), !l.requests.length && h('span', { class: 'muted' }, 'No one.')),
      approved.length > 0 && !m.cancelled && form([field('Add a trader to this date', select('traderId', approved.map((t) => [t.id, t.name]), approved[0].id))], 'Add to list', async (v) => { await api(`/markets/${m.id}/request`, 'POST', v); await state.show() })]
  } },
  traders: { label: 'Traders', async render(state) {
    const rows = await api('/traders')
    return [head('Traders', h('a', { href: '/?apply', target: '_blank' }, 'Application page')), table(['Stall', 'Sells', 'Category', 'Insured to', 'Attended', 'Missed', ''], rows.map((t) => tr([t.name, t.sells, t.category, t.insured ? t.insured_to : badge('expired ' + t.insured_to, 'bad'), t.attended, t.missed ? badge(t.missed, 'warn') : 0, t.approved ? badge('approved', 'good') : state.me.role === 'owner' && h('button', { onclick: guard(async () => { await api(`/traders/${t.id}/approve`, 'POST', {}); await state.show() }) }, 'Approve')])), 'No applications yet.')]
  } },
  takings: { label: 'Takings', owner: true, async render() {
    const rows = await api('/markets')
    return [head('Takings'), table(['Date', 'Stalls', 'Waiting', 'Fees received'], rows.map((m) => tr([m.date + (m.cancelled ? ' (cancelled)' : ''), m.allocated, m.waiting, cash(m.paid)])), '')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Market'), form([field('Name', input('market', { value: state.data.market, required: true })), field('Most stalls of one category', input('limit', { type: 'number', value: state.data.limit })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}
document.addEventListener('change', (e) => { if (e.target.name === 'date' && e.target.tagName === 'SELECT') { picked = e.target.value; holding = null; app.show() } })

async function applyPage() {
  const info = await api('/public/info')
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, 'Trade at ' + info.market), h('div', { class: 'card' }, form([field('Stall name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('What you sell', input('sells', { required: true })), field('Category', select('category', info.categories.map((c) => [c, c]), 'craft')), field('Insurance valid until', input('insuredTo', { type: 'date', required: true, min: later(1) })), h('label', { class: 'row' }, h('input', { type: 'checkbox', name: 'power' }), 'I need power')], 'Apply', async (v) => { await api('/public/apply', 'POST', v); swap(root, h('div', { class: 'page' }, h('h1', {}, 'Thank you'), h('p', {}, 'We have your application and sent you a link.'))) }))))
}
async function traderPage(token) {
  const t = await api('/public/trader/' + token)
  currency = t.currency
  const send = (body) => guard(async () => { await api('/public/trader/' + token, 'POST', body); await traderPage(token) })
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, t.market), h('h1', {}, t.name), t.approved ? badge('approved', 'good') : badge('waiting for approval', 'warn'), h('p', {}, `Insurance to ${t.insuredTo}`),
    form([field('New insurance expiry', input('insuredTo', { type: 'date', required: true, min: later(1) }))], 'Update', async (v) => send(v)()),
    table(['Market', 'Your place', 'Fee', ''], t.dates.map((d) => tr([d.date, d.cancelled ? badge('cancelled', 'bad') : d.label ? 'pitch ' + d.label : d.state ?? '—', d.label ? `${cash(d.fee)} ${d.paid ? 'paid' : 'to pay'}` : '', t.approved && !d.state && !d.cancelled && h('button', { onclick: send({ marketId: d.id }) }, 'Ask for this date')])), 'No dates yet.')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Stallholder', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.market, ...s } } })
guard(() => (q.has('trader') ? traderPage(q.get('trader')) : q.has('apply') ? applyPage() : app.show()))()
