import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', crop = '', hoursDate = new Date().toLocaleDateString('en-CA'), payStart = '', payEnd = ''
const cash = (c) => money(c, currency)
const kg = (g) => (g / 1000).toFixed(2) + ' kg'

const slipCard = (s) => h('div', { class: 'card stack slip' }, h('h3', {}, `${s.no} · ${s.name}`), table(['Crop', 'Trays', 'Weight', 'Rate a kg', 'Pay'], s.lines.map((l) => tr([l.crop, l.trays, kg(l.grams), cash(l.rate), cash(l.pay)])), 'No trays.'), h('p', {}, `${s.hours} hours · piece ${cash(s.piece)}${s.topUp ? ' · minimum wage top-up ' + cash(s.topUp) : ''}`), h('b', {}, 'Total ' + cash(s.total)))

const screens = {
  weigh: { label: 'Weigh station', async render(state) {
    const d = await api('/day')
    crop ||= d.crops[0]?.id ?? ''
    const pick = select('crop', d.crops.map((c) => [c.id, `${c.name} · ${cash(c.rate)}/kg`]), crop)
    pick.addEventListener('change', (e) => { crop = e.target.value })
    const scale = h('div', { class: 'card scale' }, form([field('Picker number', input('picker', { type: 'number', required: true, autofocus: true })), field('Crop', pick), field('Weight in kg', input('kg', { type: 'number', step: '0.01', min: '0.01', required: true }))], 'Record tray', async (v) => { const r = await api('/tallies', 'POST', { picker: Number(v.picker), crop: v.crop, grams: Math.round(Number(v.kg) * 1000) }); toast(`${r.name}: ${kg(r.today)} today`); await state.show() }))
    const top = d.leaders[0]?.grams ?? 1
    return [head('Weigh station'), h('div', { class: 'split' }, scale, h('div', { class: 'card' }, h('h2', {}, 'Today'), d.leaders.map((l) => h('div', { class: 'crate', style: `--p:${l.grams / top * 100}%` }, h('span', {}, `${l.no} ${l.name}`), h('b', {}, kg(l.grams)))), !d.leaders.length && h('p', { class: 'muted' }, 'No trays yet.'))),
      table(['Picker', 'Crop', 'Weight', ''], d.tallies.slice(0, 30).map((t) => tr([`${t.picker} ${t.name}`, t.crop, kg(t.grams), t.rejected ? badge('rejected: ' + t.rejected, 'bad') : h('button', { onclick: guard(async () => { const reason = prompt('Why is this tray rejected?'); if (reason) { await api(`/tallies/${t.id}/reject`, 'POST', { reason }); await state.show() } }) }, 'Reject')])), 'Nothing weighed today.')]
  } },
  hours: { label: 'Hours', async render(state) {
    const rows = await api('/hours?date=' + hoursDate)
    return [head('Hours', input('date', { type: 'date', value: hoursDate, onchange: (e) => { hoursDate = e.target.value; state.show() } })), table(['No', 'Name', 'Hours'], rows.map((r) => tr([r.no, r.name, input('h', { type: 'number', step: '0.25', min: 0, max: 16, value: r.minutes != null ? r.minutes / 60 : '', 'aria-label': 'Hours for ' + r.name, onchange: guard(async (e) => { await api('/hours', 'POST', { picker: r.no, date: hoursDate, hours: e.target.value }); toast('Saved') }) })])), 'No pickers yet.')]
  } },
  people: { label: 'Pickers', async render(state) {
    const rows = await api('/pickers')
    return [head('Pickers'), table(['No', 'Name', '', ''], rows.map((p) => tr([p.no, p.name, h('a', { href: '/?me=' + p.token, target: '_blank' }, 'Their page'), h('button', { onclick: guard(async () => { await api(`/pickers/${p.no}/left`, 'POST', { left: !!p.active }); await state.show() }) }, p.active ? 'Mark left' : 'Returned')])), 'No pickers yet.'), h('div', { class: 'card' }, form([field('Name', input('name', { required: true }))], 'Add picker', async (v) => { const r = await api('/pickers', 'POST', v); toast('Number ' + r.no); await state.show() }))]
  } },
  pay: { label: 'Pay', owner: true, async render(state) {
    const d = await api('/pay' + (payEnd ? `?start=${payStart}&end=${payEnd}` : ''))
    return [head('Pay'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('From', input('start', { type: 'date', value: d.start })), field('To', input('end', { type: 'date', value: d.end })))], 'Show', async (v) => { payStart = v.start; payEnd = v.end; await state.show() })),
      d.preview.filter((s) => s.noHours).map((s) => h('p', {}, badge(`Hours missing for ${s.name}`, 'bad'))), d.preview.map(slipCard), d.preview.length > 0 && h('button', { class: 'primary', onclick: guard(async () => { if (!confirm(`Approve ${cash(d.preview.reduce((n, s) => n + s.total, 0))}? The days lock.`)) return; await api('/pay', 'POST', { start: d.start, end: d.end }); await state.show() }) }, 'Approve this period'),
      h('h2', {}, 'Approved'), table(['Period', 'People', 'Total', 'Top-ups', ''], d.periods.map((p) => tr([`${p.start} to ${p.end}`, p.people, cash(p.total), cash(p.topUp), p.paid ? badge('paid', 'good') : h('button', { onclick: guard(async () => { await api(`/pay/${p.id}/paid`, 'POST', {}); await state.show() }) }, 'Mark paid')])), 'Nothing approved yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Farm'), form([field('Name', input('farm', { value: state.data.farm, required: true })), field('Minimum hourly wage, in cents', input('minimum', { type: 'number', value: state.data.minimum })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }), h('h3', {}, 'Rates'), form([h('div', { class: 'row' }, field('Crop', input('name', { required: true })), field('Rate a kg', input('rate', { type: 'number', step: '0.01', required: true })))], 'Set rate', async (v) => { await api('/crops', 'POST', { name: v.name, rate: toCents(v.rate) }); toast('Applies to trays weighed from now') })), await adminCards(state.show))]
  } },
}

async function mePage(token) {
  const m = await api('/public/me/' + token)
  currency = m.currency
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, m.farm), h('h1', {}, `${m.no} · ${m.name}`), h('h2', {}, 'Last seven days'), table(['Date', 'Crop', 'Trays', 'Weight'], m.week.map((w) => tr([w.date, w.crop, w.trays, kg(w.grams)])), 'No trays yet.'), m.rejected.map((r) => h('p', {}, badge('rejected', 'bad'), ` ${r.date} ${r.crop}: ${r.rejected}`)), h('h2', {}, 'Payslips'), m.slips.map((x) => h('div', {}, h('p', {}, `${x.start} to ${x.end} `, x.paid ? badge('paid', 'good') : badge('approved', 'warn')), slipCard(x.slip))), !m.slips.length && h('p', {}, 'None yet.')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Harvestpay', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.farm, ...s } } })
guard(() => (q.has('me') ? mePage(q.get('me')) : app.show()))()
