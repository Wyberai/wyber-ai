import { $, h, api, toast, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, when, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { raised: 'warn', 'parts wait': 'bad', 'in work': '', certified: 'good' }
const CATS = [['AOG', 'AOG · grounded now'], ['A', 'A · 3 days'], ['B', 'B · 10 days'], ['C', 'C · 30 days']]

async function open(state, n) {
  const [o, parts] = await Promise.all([api('/orders/' + n), api('/parts')])
  const again = async () => { d.close(); await state.show(); await open(state, n) }
  const live = o.stage !== 'certified'
  const d = dialog(`WO ${o.n} · ${o.reg}`, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(o.category, o.category === 'AOG' ? 'bad' : 'warn'), badge(o.stage, tone[o.stage]), h('span', {}, live ? `due ${o.due}` : `released ${o.closed} by ${o.certifier}`)), h('p', {}, o.defect), o.action && h('p', {}, h('b', {}, `${o.mechanic}: `), o.action),
    h('h3', {}, 'Parts'), table(['Part', 'Qty', 'State', ''], o.parts.map((p) => tr([`${p.pn} ${p.name}`, p.qty, p.state === 'fitted' ? badge('fitted ' + p.serial, 'good') : badge(p.stock >= p.qty ? 'in stores' : 'awaiting stock', p.stock >= p.qty ? 'warn' : 'bad'), p.state === 'wanted' && live && h('button', { onclick: guard(async () => { const serial = prompt('Serial or batch number of the part fitted'); if (serial) { await api(`/used/${p.id}/fit`, 'POST', { serial }); await again() } }) }, 'Fit')])), 'No parts.'),
    live && parts.length > 0 && form([h('div', { class: 'row' }, field('Part', select('pn', parts.map((p) => [p.pn, `${p.pn} ${p.name} (${p.stock})`]), parts[0].pn)), field('Quantity', input('qty', { type: 'number', value: 1, min: 1 })))], 'Request part', async (v) => { await api(`/orders/${n}/parts`, 'POST', { pn: v.pn, qty: Number(v.qty) }); await again() }),
    live && form([field('Work carried out', h('textarea', { name: 'action', rows: 3, required: true }, o.action))], 'Record work', async (v) => { await api(`/orders/${n}/work`, 'POST', v); await again() }),
    o.stage === 'in work' && state.me.role === 'owner' && h('button', { class: 'primary', onclick: guard(async () => { await api(`/orders/${n}/certify`, 'POST', {}); toast('Released'); await again() }) }, 'Certify for release'),
    h('h3', {}, 'Record'), h('ol', {}, o.log.map((l) => h('li', {}, l.what, h('small', { class: 'muted' }, ` — ${l.who}, ${when(l.at)}`))))))
}

const raiseDialog = (state, fleet) => () => { const d = dialog('Raise a defect', form([field('Aircraft', select('reg', fleet.map((a) => [a.reg, a.reg]), fleet[0].reg)), field('Category', select('category', CATS, 'B')), field('Defect', h('textarea', { name: 'defect', rows: 4, required: true }))], 'Raise', async (v) => { const r = await api('/orders', 'POST', v); d.close(); await state.show(); await open(state, r.number) })) }

const screens = {
  ramp: { label: 'Ramp', async render(state) {
    const [fleet, orders] = await Promise.all([api('/fleet'), api('/orders')])
    const boss = state.me.role === 'owner'
    return [head('Ramp', fleet.length > 0 && h('button', { class: 'primary', onclick: raiseDialog(state, fleet) }, 'Raise defect')), h('div', { class: 'stands' }, fleet.map((a) => h('div', { class: 'stand ' + a.status.split(' ')[0] + (a.status.includes('deferrals') ? ' deferred' : '') }, h('b', {}, a.reg), h('small', {}, a.type), h('strong', {}, a.status.toUpperCase()), h('small', {}, a.open ? `${a.open} open · next ${a.nextDue}` : 'no open items')))),
      table(['WO', 'Aircraft', 'Cat', 'Defect', 'Due', 'Stage'], orders.map((o) => tr([o.n, o.reg, o.category, o.defect.slice(0, 80), o.stage === 'certified' ? '—' : badge(o.due, o.overdue ? 'bad' : ''), badge(o.stage, tone[o.stage])], guard(() => open(state, o.n)))), 'No work orders.'),
      boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Registration', input('reg', { required: true })), field('Type', input('type', { required: true })))], 'Add aircraft', async (v) => { await api('/fleet', 'POST', v); await state.show() }))]
  } },
  stores: { label: 'Stores', async render(state) {
    const parts = await api('/parts')
    return [head('Stores'), table(['Part number', 'Name', 'In stock', 'Minimum', ''], parts.map((p) => tr([p.pn, p.name, p.stock, p.min, p.stock < p.min && badge('reorder', 'bad')])), 'No parts yet.'), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Part number', input('pn', { required: true })), field('Name', input('name', { required: true })), field('In stock', input('stock', { type: 'number', value: 0 })), field('Minimum', input('min', { type: 'number', value: 1 })))], 'Save part', async (v) => { await api('/parts', 'POST', { ...v, stock: Number(v.stock), min: Number(v.min) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Station'), form([field('Name', input('station', { value: state.data.station, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const app = shell({ root, appName: 'Ramp Ready', nav: 'side', screens, load: async () => { const s = await api('/settings'); return { title: s.station, ...s } } })
guard(() => app.show())()
