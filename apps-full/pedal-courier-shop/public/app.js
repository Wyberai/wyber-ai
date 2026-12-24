import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { available: 'good', surge: 'warn', paused: 'bad', waiting: 'warn', assigned: 'warn', carried: 'good', delivered: 'good', cancelled: 'bad', failed: 'bad' }
const bike = () => h('div', { class: 'ride' }, h('span', {}, '🚲'), h('i'))
const at = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

async function sendPage() {
  const d = await api('/public/info')
  const zones = d.zones.map((z) => [z, z])
  const price = h('b', { class: 'price' }, ' ')
  let quoted
  const f = form([h('div', { class: 'row' }, field('From', select('from_zone', zones, d.zones[0])), field('Pick-up address', input('from_addr', { required: true }))), h('div', { class: 'row' }, field('To', select('to_zone', zones, d.zones[1])), field('Drop-off address', input('to_addr', { required: true })), field('For', input('to_name', { required: true }))), h('div', { class: 'row' }, field('Weight, kg', input('kg', { type: 'number', value: 2, min: 1, max: 60 })), field('Speed', select('speed', Object.entries(d.speeds).map(([k, m]) => [k, `${k}, within ${m} min`]), 'standard'))), h('div', { class: 'row' }, field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Note', input('note'))), price], 'Send it', async (v) => { const r = await api('/public/send', 'POST', { ...v, kg: Number(v.kg), price: quoted }); location.search = '?track=' + r.token })
  const reprice = guard(async () => { const v = Object.fromEntries(new FormData(f.querySelector?.('form') ?? f)); const q = await api('/public/quote', 'POST', { ...v, kg: Number(v.kg) }); quoted = q.price; price.textContent = `${money(q.price, d.currency)}${q.surge ? ` (busy: +${q.surge}%)` : ''}` })
  f.addEventListener('change', reprice)
  swap(root, h('div', { class: 'page stack' }, bike(), h('h1', {}, d.company), h('p', {}, 'Send across town by bike.'), badge(d.stage, tone[d.stage]), h('div', { class: 'card' }, f)))
  await reprice()
}
async function trackPage(token, given) {
  const r = given ?? await api('/public/track/' + token)
  const steps = ['waiting', 'assigned', 'carried', 'delivered']
  swap(root, h('div', { class: 'page stack' }, bike(), h('div', { class: 'card stack' }, h('p', {}, r.company), h('h1', {}, r.ref), badge(r.late ? 'running late' : r.state, r.late ? 'bad' : tone[r.state]), h('div', { class: 'steps' }, steps.map((s, i) => h('span', { class: i <= steps.indexOf(r.state) ? 'on' : '' }, s))), h('b', {}, `${r.from} to ${r.to}, for ${r.to_name}`), h('p', {}, r.state === 'delivered' ? `Signed for by ${r.signed} at ${at(r.delivered)}` : `Due by ${at(r.due)}${r.rider ? ` with ${r.rider}` : ''}`), r.reason && h('p', {}, r.reason), h('p', {}, money(r.price, r.currency)), ['waiting', 'assigned'].includes(r.state) && h('button', { onclick: guard(async () => { if (confirm('Cancel this run?')) await trackPage(token, await api(`/public/track/${token}/cancel`, 'POST', {})) }) }, 'Cancel'))))
}
async function riderPage(token, given) {
  const d = given ?? await api('/public/rider/' + token)
  const send = async (body) => riderPage(token, await api('/public/rider/' + token, 'POST', body))
  swap(root, h('div', { class: 'page stack' }, h('p', {}, d.company), h('h1', {}, `${d.name}'s bag`), d.runs.map((r) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, r.ref), badge(r.state, tone[r.state])), h('b', {}, `${r.from_addr} (${r.from_zone})`), h('b', {}, `→ ${r.to_addr} (${r.to_zone})`), h('small', {}, `${r.to_name} · ${r.kg} kg · by ${at(r.due)}`), r.note && h('p', {}, r.note), r.state === 'assigned' ? h('button', { class: 'primary', onclick: guard(() => send({ action: 'pick', run: r.id })) }, 'Picked up') : form([field('Signed for by', input('signed', { required: true }))], 'Delivered', (v) => send({ action: 'deliver', run: r.id, signed: v.signed })), h('button', { onclick: guard(async () => { const why = prompt('What happened?'); if (why) await send({ action: 'fail', run: r.id, why }) }) }, 'Could not deliver'))), !d.runs.length && h('p', {}, 'Nothing in the bag.')))
}

const screens = {
  dispatch: { label: 'Dispatch', async render(state) {
    const d = await api('/dispatch')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const pick = (r) => () => { const s = select('rider', d.riders.filter((x) => x.on_shift && (r.kg <= 8 || x.cargo)).map((x) => [x.id, `${x.name} (${x.carrying} in bag)`])); const x = dialog(`Rider for ${r.ref}`, form([field('Rider', s)], 'Assign', async () => { await post(`/runs/${r.id}/assign`, { rider: s.value }); x.close() })) }
    return [head('Dispatch', h('a', { href: '/?send', target: '_blank' }, 'Public page')), h('div', { class: 'row' }, badge(d.stage, tone[d.stage]), stat('To bill', money(d.unbilled, d.currency))), h('div', { class: 'runs' }, d.runs.map((r) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, r.ref), badge(r.late ? 'late' : r.state, r.late ? 'bad' : tone[r.state])), h('b', {}, `${r.from_zone} → ${r.to_zone}`), h('small', {}, `${r.name} · ${r.kg} kg · ${r.speed} · by ${at(r.due)}`), h('small', {}, r.signed ? `Signed: ${r.signed}` : r.to_addr), h('b', {}, money(r.price, d.currency)), ['waiting', 'assigned'].includes(r.state) && h('button', { class: 'primary', onclick: pick(r) }, r.rider ? 'Change rider' : 'Assign'), r.state === 'delivered' && !r.billed && h('button', { onclick: guard(() => post(`/runs/${r.id}/billed`)) }, 'Billed'))), !d.runs.length && h('p', { class: 'muted' }, 'No runs yet.'))]
  } },
  riders: { label: 'Riders', async render(state) {
    const d = await api('/dispatch')
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    const owner = state.me.role === 'owner'
    return [head('Riders'), table(['Rider', 'Bike', 'In bag', 'Delivered today', 'Their page', 'Shift'], d.riders.map((r) => tr([r.name, r.cargo ? 'cargo' : 'road', r.carrying, r.done, h('a', { href: '/?rider=' + r.token, target: '_blank' }, 'Open'), h('button', { class: r.on_shift ? '' : 'primary', onclick: guard(() => post(`/riders/${r.id}/shift`, { on: !r.on_shift })) }, r.on_shift ? 'Clock off' : 'Clock on')])), 'No riders yet.'), owner && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), h('label', { class: 'row' }, input('cargo', { type: 'checkbox' }), 'Cargo bike'))], 'Add rider', (v) => post('/riders', { name: v.name, cargo: !!v.cargo }))), h('div', { class: 'card' }, h('h2', {}, 'Zones'), table(['Zone', 'Rings from the centre'], d.zones.map((z) => tr([z.name, z.ring])), ''), owner && form([h('div', { class: 'row' }, field('Zone', input('name', { required: true })), field('Ring', input('ring', { type: 'number', value: 1 })))], 'Save zone', (v) => post('/zones', { name: v.name, ring: Number(v.ring) })))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: s.company, required: true })), h('div', { class: 'row' }, field('Base price, cents', input('base', { type: 'number', value: s.base })), field('Per ring, cents', input('perRing', { type: 'number', value: s.perRing })), field('Over 8 kg, cents', input('heavy', { type: 'number', value: s.heavy })), field('Surge %', input('surgePercent', { type: 'number', value: s.surgePercent })), field('Surge at runs per rider', input('surgeAt', { type: 'number', value: s.surgeAt })), field('Paused (1 yes, 0 no)', input('paused', { value: s.paused })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Pedal Courier Shop', screens, load: async () => { const s = await api('/settings'); return { title: s.company, ...s } } })
guard(() => (q.has('send') ? sendPage() : q.has('track') ? trackPage(q.get('track')) : q.has('rider') ? riderPage(q.get('rider')) : app.show()))()
