import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { open: 'good', limited: 'warn', paused: '' }
const parcel = (i) => h('div', { class: 'parcel', style: `--i:${i}` }, h('i', { class: 'lid' }), h('i', { class: 'body' }, '🐾'))
const opt = (list) => list.map((v) => [v, v])

async function plansPage() {
  const p = await api('/public/plans')
  const join = (plan) => () => { const d = dialog(`${plan.name} for…`, form([h('div', { class: 'row' }, field("Pet's name", input('pet', { required: true })), field('Animal', select('animal', opt(['dog', 'cat']), 'dog')), field('Size', select('size', opt(['small', 'medium', 'large']), 'medium'))), field('Anything to avoid? (chicken, fish…)', input('avoid')), h('div', { class: 'row' }, field('Your name', input('owner', { required: true })), field('Email', input('email', { type: 'email', required: true }))), field('Address', input('address', { required: true }))], `Start at ${money(plan.price, p.currency)} a month`, async (v) => { const r = await api('/public/join', 'POST', { ...v, plan: plan.id }); d.close(); location.search = '?me=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, p.club), h('p', {}, 'Treats and toys by the month, picked around what your friend cannot have.'), h('div', { class: 'plans' }, p.plans.map((x, i) => h('article', { class: 'card stack' }, parcel(i), h('h2', {}, x.name), h('p', {}, x.about), h('b', {}, `${money(x.price, p.currency)} a month`), badge(x.stage, tone[x.stage]), x.stage === 'open' && h('button', { class: 'primary', onclick: join(x) }, 'Sign up'))))))
}
async function mePage(token, given) {
  const m = given ?? await api('/public/me/' + token)
  const send = async (body) => mePage(token, await api('/public/me/' + token, 'POST', body))
  swap(root, h('div', { class: 'page stack' }, h('p', {}, m.club), h('h1', {}, `${m.pet}'s box`), h('div', { class: 'row' }, badge(`${m.plan} · ${m.state}`, m.state === 'active' ? 'good' : 'warn'), m.state !== 'ended' && h('button', { onclick: guard(() => send({ action: m.state === 'paused' ? 'resume' : 'pause' })) }, m.state === 'paused' ? 'Resume' : 'Pause'), m.state !== 'ended' && h('button', { onclick: guard(async () => { if (confirm('End the subscription?')) await send({ action: 'end' }) }) }, 'End')), m.state !== 'ended' && h('div', { class: 'card' }, form([field('Avoid', input('avoid', { value: m.avoid.join(', ') })), field('Address', input('address', { value: m.address, required: true }))], 'Save', async (v) => { await send({ action: 'update', ...v }); toast('Saved') })), m.boxes.map((b) => h('div', { class: 'card stack' }, h('div', { class: 'row' }, h('b', {}, b.month), badge(b.sent ? 'sent' : b.paid ? 'being packed' : `${money(b.price, m.currency)} due`, b.sent ? 'good' : 'warn')), h('div', { class: 'row' }, b.items.map((i) => h('button', { class: b.loved === i ? 'primary' : '', disabled: !b.sent, onclick: guard(() => send({ action: 'loved', box: b.id, item: i })) }, (b.loved === i ? '♥ ' : '') + i))), b.sent && !b.loved && h('small', {}, 'Tap the favourite.'))), !m.boxes.length && h('p', {}, 'The first box is packed at the next monthly run.')))
}

const screens = {
  packing: { label: 'Packing', async render(state) {
    const d = await api('/club')
    const act = (b, what) => guard(async () => { await api(`/boxes/${b.id}/${what}`, 'POST', {}); await state.show() })
    return [head(`Boxes for ${d.month}`, h('a', { href: '/?plans', target: '_blank' }, 'Sign-up page'), state.me.role === 'owner' && h('button', { class: 'primary', onclick: guard(async () => { const r = await api('/run', 'POST', {}); await state.show(); toast(`${r.made} box(es)${r.short ? `, ${r.short} short` : ''}`) }) }, 'Make this month'), h('button', { onclick: () => window.print() }, 'Print')), h('div', { class: 'stats' }, stat('Boxes', d.boxes.length), stat('Sent', d.boxes.filter((b) => b.sent).length), stat('Unpaid', d.boxes.filter((b) => !b.paid).length)), h('div', { class: 'plans' }, d.boxes.map((b) => h('div', { class: 'card stack label' + (b.sent ? ' gone' : '') }, h('b', {}, `${b.pet} the ${b.size} ${b.animal}`), h('small', {}, `${b.owner}, ${b.address}`), b.avoid.length > 0 && badge('avoid: ' + b.avoid.join(', '), 'bad'), h('ul', {}, b.items.map((i) => h('li', {}, i))), b.short > 0 && badge(`${b.short} item(s) short`, 'warn'), h('div', { class: 'row' }, !b.paid && h('button', { onclick: act(b, 'paid') }, 'Paid'), b.short > 0 && h('button', { onclick: act(b, 'fill') }, 'Fill'), b.paid && !b.sent && !b.short && h('button', { class: 'primary', onclick: act(b, 'sent') }, 'Sent'), b.sent && badge('sent', 'good'))))), !d.boxes.length && h('p', { class: 'muted' }, 'Not made yet.')]
  } },
  stock: { label: 'Stock', async render(state) {
    const d = await api('/club')
    return [head('Stock'), table(['Item', 'Type', 'For', 'Contains', 'In stock'], d.items.map((i) => tr([i.name, i.type, `${i.size === 'any' ? '' : i.size + ' '}${i.animal}`, i.contains || 'nothing listed', badge(String(i.stock), i.stock < 10 ? 'bad' : 'good')])), 'No items.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Item', input('name', { required: true })), field('Type', select('type', opt(['treat', 'toy']), 'treat')), field('Animal', select('animal', opt(['dog', 'cat']), 'dog')), field('Size', select('size', opt(['any', 'small', 'medium', 'large']), 'any')), field('Received', input('stock', { type: 'number', value: 10 }))), field('Contains, for allergies', input('contains'))], 'Add stock', async (v) => { await api('/items', 'POST', { ...v, stock: Number(v.stock) }); await state.show() }))]
  } },
  plans: { label: 'Plans', async render(state) {
    const d = await api('/club')
    return [head('Plans and pets'), table(['Plan', 'Price', 'Holds', 'Places', 'State'], d.plans.map((p) => tr([p.name, money(p.price, d.currency), `${p.treats} treats, ${p.toys} toys`, `${p.members}/${p.cap}`, badge(p.stage, tone[p.stage])])), ''), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Plan', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Treats', input('treats', { type: 'number', value: 2 })), field('Toys', input('toys', { type: 'number', value: 1 })), field('Places', input('cap', { type: 'number', value: 100 })), field('State', select('state', opt(['open', 'paused']), 'open'))), field('Description', input('about', { required: true }))], 'Add or update plan', async (v) => { await api('/plans', 'POST', { ...v, price: toCents(v.price), treats: Number(v.treats), toys: Number(v.toys), cap: Number(v.cap) }); await state.show() })), table(['Pet', 'Owner', 'Plan', 'Since', 'State'], d.subs.map((s) => tr([`${s.pet} (${s.animal})`, `${s.owner}, ${s.email}`, s.plan, s.since, badge(s.state, s.state === 'active' ? 'good' : 'warn')])), 'No pets yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Club'), form([field('Name', input('club', { value: s.club, required: true })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Snoutbox', screens, load: async () => { const s = await api('/settings'); return { title: s.club, ...s } } })
guard(() => (q.has('plans') ? plansPage() : q.has('me') ? mePage(q.get('me')) : app.show()))()
