import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', current = null
const cash = (c) => money(c, currency)
const tone = { selling: 'warn', guaranteed: 'good', returned: '', cancelled: 'bad', held: 'warn', confirmed: 'good' }

const ridge = (t) => h('span', { class: 'ridge', 'aria-label': `${t.confirmed} confirmed of ${t.places}` }, Array.from({ length: t.places }, (_, i) => h('i', { class: (i < t.confirmed ? 'on' : i < t.taken ? 'held' : '') + (i === t.minimum - 1 ? ' flag' : ''), style: `height:${12 + Math.round(26 * Math.sin((i + 1) / (t.places + 1) * Math.PI))}px` })))

async function tripScreen(state) {
  const t = await api('/trips/' + current)
  const boss = state.me.role === 'owner'
  const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
  const card = (c) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('b', {}, c.name), badge(c.state, tone[c.state]), c.missing.length ? badge(c.missing.length + ' to do', 'bad') : badge('ready', 'good'), h('a', { href: '/?me=' + c.token, target: '_blank' }, 'Their page')), c.missing.length > 0 && h('small', {}, c.missing.join(' · ')), h('small', {}, `paid ${cash(c.paid)} of ${cash(t.price)}${c.contact ? ' · emergency: ' + c.contact : ''}`),
    c.kit.length > 0 && h('ul', {}, c.kit.map((k) => h('li', {}, k.name, k.back ? ` · back, ${k.condition}` : h('button', { onclick: guard(async () => { const condition = prompt(`Condition of the ${k.name}?`, 'good'); if (condition) await post(`/kit/${k.id}/back`, { condition }) }) }, 'Returned')))),
    h('div', { class: 'row' },
      boss && c.paid < t.price && h('button', { onclick: () => { const d = dialog('Payment from ' + c.name, form([field('Amount', input('amount', { type: 'number', step: '0.01', value: (c.paid < t.deposit ? t.deposit - c.paid : t.price - c.paid) / 100 }))], 'Record', async (v) => { d.close(); await post(`/clients/${c.id}/pay`, { amount: toCents(v.amount) }) })) } }, 'Payment'),
      t.permits.length > 0 && h('button', { onclick: () => { const d = dialog('Permit for ' + c.name, form([field('Permit', select('name', t.permits.map((p) => [p, p]), t.permits[0])), field('Reference', input('ref', { required: true })), field('Valid until', input('expires', { type: 'date', required: true }))], 'Save', async (v) => { d.close(); await post(`/clients/${c.id}/permit`, v) })) } }, 'Permit'),
      c.state === 'confirmed' && t.gear.length > 0 && h('button', { onclick: () => { const d = dialog('Issue kit to ' + c.name, form([field('Item', select('gearId', t.gear.map((g) => [g.id, `${g.name} (${g.free} free)`]), t.gear[0].id))], 'Issue', async (v) => { d.close(); await post(`/clients/${c.id}/kit`, v) })) } }, 'Issue kit'),
      h('button', { onclick: guard(async () => { if (confirm(`Cancel ${c.name}’s place?`)) await post(`/clients/${c.id}/cancel`) }) }, 'Cancel place')))
  const add = () => { const d = dialog('Add a client', form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Add', async (v) => { await api(`/trips/${t.id}/clients`, 'POST', v); d.close(); await state.show() })) }
  return [head(t.name, h('button', { onclick: guard(async () => { current = null; await state.show() }) }, '‹ Trips'), h('button', { class: 'primary', onclick: add }, 'Add client')), h('div', { class: 'row' }, badge(t.stage, tone[t.stage]), h('span', {}, `${t.start} to ${t.end} · ${t.confirmed}/${t.places} confirmed · ${t.ready} ready · ${cash(t.income)} received`), t.needed > 0 && t.stage === 'selling' && badge(`${t.needed} more to run`, 'warn')), h('p', {}, `Kit to bring: ${t.kit.join(', ') || 'none listed'}`), t.clients.map(card), !t.clients.length && h('p', { class: 'muted' }, 'Nobody booked yet.'), boss && ['selling', 'guaranteed'].includes(t.stage) && h('div', { class: 'row' }, t.stage === 'guaranteed' && h('button', { onclick: guard(() => post(`/trips/${t.id}/stage`, { stage: 'returned' })) }, 'Everyone is back'), h('button', { onclick: guard(async () => { if (confirm('Cancel the whole trip and tell everyone?')) await post(`/trips/${t.id}/stage`, { stage: 'cancelled' }) }) }, 'Cancel trip'))]
}

const screens = {
  trips: { label: 'Trips', async render(state) {
    if (current) return tripScreen(state)
    const rows = await api('/trips')
    const add = () => { const d = dialog('New trip', form([field('Name', input('name', { required: true })), h('div', { class: 'row' }, field('Starts', input('start', { type: 'date', required: true })), field('Days', input('days', { type: 'number', value: 7 })), field('Places', input('places', { type: 'number', value: 10 })), field('Minimum to run', input('minimum', { type: 'number', value: 4 }))), h('div', { class: 'row' }, field('Price', input('price', { type: 'number', value: 1500 })), field('Deposit', input('deposit', { type: 'number', value: 300 }))), field('Permits needed, comma separated', input('permits')), field('Kit list, comma separated', input('kit'))], 'Create', async (v) => { const r = await api('/trips', 'POST', { ...v, days: Number(v.days), places: Number(v.places), minimum: Number(v.minimum), price: toCents(v.price), deposit: toCents(v.deposit) }); d.close(); current = r.id; await state.show() })) }
    return [head('Trips', h('a', { href: '/?trips', target: '_blank' }, 'Public page'), state.me.role === 'owner' && h('button', { class: 'primary', onclick: add }, 'New trip')), h('div', { class: 'range' }, rows.map((t) => h('button', { class: 'peak', onclick: guard(async () => { current = t.id; await state.show() }) }, h('b', {}, t.name), h('small', {}, `${t.start} · ${t.days} days`), ridge(t), h('div', { class: 'row' }, badge(t.stage, tone[t.stage]), h('small', {}, `${t.confirmed}/${t.places}`))))), !rows.length && h('p', { class: 'muted' }, 'No trips yet.')]
  } },
  gear: { label: 'Kit store', async render(state) {
    const t = await api('/trips')
    const g = t.length ? (await api('/trips/' + t[0].id)).gear : []
    return [head('Kit store'), table(['Item', 'Owned', 'In store'], g.map((x) => tr([x.name, x.owned, x.free])), t.length ? 'No kit yet.' : 'Create a trip first.'), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Item', input('name', { required: true })), field('Number owned', input('owned', { type: 'number', value: 10 })))], 'Save', async (v) => { await api('/gear', 'POST', { name: v.name, owned: Number(v.owned) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: state.data.company, required: true })), field('Waiver wording', h('textarea', { name: 'waiver', rows: 5 }, state.data.waiver)), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function publicTrips() {
  const p = await api('/public/trips')
  currency = p.currency
  const book = (t) => () => { const d = dialog(t.name, form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], `Hold a place (deposit ${cash(t.deposit)})`, async (v) => { await api(`/public/trips/${t.id}/book`, 'POST', v); d.close(); toast('Held. Check your email.'); await publicTrips() })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, p.company), p.trips.map((t) => h('article', { class: 'card stack' }, h('h2', {}, t.name), h('p', {}, `${t.start} · ${t.days} days · ${cash(t.price)}`), h('div', { class: 'row' }, t.stage === 'guaranteed' ? badge('guaranteed to run', 'good') : badge(`${t.needed} more needed`, 'warn'), h('small', {}, `${t.left} places left`)), t.left > 0 && h('button', { class: 'primary', onclick: book(t) }, 'Join'))), !p.trips.length && h('p', {}, 'New dates soon.')))
}
async function mePage(token, given) {
  const m = given ?? await api('/public/me/' + token)
  currency = m.currency
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, m.company), h('h1', {}, m.trip), h('p', {}, `${m.name} · ${m.start}, ${m.days} days`), h('div', { class: 'row' }, badge(m.state, tone[m.state]), badge(m.stage, tone[m.stage])), h('p', {}, `Paid ${cash(m.paid)} of ${cash(m.price)}`), m.missing.length ? h('div', {}, h('b', {}, 'Before you go:'), h('ul', {}, m.missing.map((x) => h('li', {}, x)))) : badge('You are ready', 'good'), m.kit.length > 0 && h('div', {}, h('b', {}, 'Bring:'), h('ul', {}, m.kit.map((k) => h('li', {}, h('label', {}, h('input', { type: 'checkbox' }), ' ' + k))))),
    m.state !== 'cancelled' && form([field('Emergency contact name and number', input('contact', { value: m.contact, required: true })), !m.waiver && h('p', { class: 'muted' }, m.waiverText), !m.waiver && field('Type your full name to agree', input('signature'))], 'Save', async (v) => { await mePage(token, await api('/public/me/' + token, 'POST', v)); toast('Saved') }), m.waiver && h('small', {}, 'Waiver agreed: ' + m.waiver)))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Basecamp Nine', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.company, ...s } } })
guard(() => (q.has('me') ? mePage(q.get('me')) : q.has('trips') ? publicTrips() : app.show()))()
