import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const STAGES = ['booked', 'collected', 'washing', 'ready', 'delivered']
const drum = () => h('div', { class: 'drum' }, h('div', { class: 'clothes' }, h('i'), h('i'), h('i')), Array.from({ length: 7 }, (_, i) => h('b', { style: `--i:${i}` })))
const track = (state) => h('ol', { class: 'track' }, STAGES.map((s, i) => h('li', { class: i <= STAGES.indexOf(state) ? 'done' : '' }, s)))

async function bookPage() {
  const d = await api('/public/book')
  const open = d.slots.filter((s) => s.stage === 'available')
  swap(root, h('div', { class: 'page stack' }, drum(), h('h1', {}, d.club), h('p', {}, `Collected, washed and back. ${money(d.minimum, d.currency)} minimum.`), h('div', { class: 'split' }, h('div', { class: 'card' }, form([field('Collect', select('slot', open.map((s) => [`${s.date}|${s.round}`, `${s.date}, ${s.from}:00 to ${s.to}:00`]), '')), h('div', { class: 'row' }, field('Bags', input('bags', { type: 'number', value: 1, min: 1, max: 5 })), field('House or flat', input('house', { required: true })), field('Street', input('street', { required: true }))), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { required: true }))), field('Anything we should know?', input('notes'))], 'Book collection', async (v) => { const [date, round] = v.slot.split('|'); const r = await api('/public/book', 'POST', { ...v, date, round, bags: Number(v.bags) }); location.search = '?bag=' + r.token })), h('div', { class: 'card stack' }, h('h2', {}, 'Prices'), d.prices.map((p) => h('div', { class: 'row between' }, h('span', {}, p.item), h('b', {}, `${money(p.price, d.currency)}${p.unit === 'kg' ? ' a kg' : ''}`)))))))
}
async function bagPage(token, given) {
  const j = given ?? await api('/public/bag/' + token)
  swap(root, h('div', { class: 'page card stack' }, j.state === 'washing' && drum(), h('p', {}, j.club), h('h1', {}, j.tag), j.state === 'cancelled' ? badge('cancelled', 'bad') : track(j.state), h('p', {}, `Collection ${j.date}, ${j.from}:00 to ${j.to}:00, ${j.bags} bag(s)`), j.pieces && h('p', {}, `${j.pieces} pieces counted · due back ${j.back}`), j.lines.map((l) => h('div', { class: 'row between' }, h('span', {}, `${l.qty}${l.unit === 'kg' ? ' kg' : ' ×'} ${l.item}`), h('span', {}, money(l.amount, j.currency)))), j.total && h('b', {}, `${money(j.total, j.currency)} ${j.paid ? 'paid' : 'to pay'}`), j.state === 'booked' && h('button', { onclick: guard(async () => { if (confirm('Cancel the collection?')) await bagPage(token, await api(`/public/bag/${token}/cancel`, 'POST', {})) }) }, 'Cancel')))
}

const screens = {
  shop: { label: 'Shop floor', async render(state) {
    const d = await api('/shop')
    const go = async (j, body) => { await api(`/jobs/${j.id}/advance`, 'POST', body); await state.show() }
    const count = (j) => () => { const x = dialog(`Count ${j.tag}`, form([field('Pieces in the bag', input('pieces', { type: 'number', required: true })), h('div', { class: 'row' }, d.prices.map((p) => field(`${p.item}${p.unit === 'kg' ? ', kg' : ''}`, input(p.id, { type: 'number', step: p.unit === 'kg' ? '0.1' : '1', value: 0 }))))], 'Start wash', async (v) => { const { pieces, ...lines } = v; await go(j, { to: 'washing', pieces: Number(pieces), lines }); x.close() })) }
    const recount = (j) => () => { const x = dialog(`Fold ${j.tag}`, form([field('Pieces counted out', input('pieces', { type: 'number', required: true }))], 'Ready', async (v) => { await go(j, { to: 'ready', pieces: Number(v.pieces) }); x.close() })) }
    const button = (j) => j.state === 'booked' ? h('button', { class: 'primary', onclick: guard(() => go(j, { to: 'collected' })) }, 'Collected') : j.state === 'collected' ? h('button', { class: 'primary', onclick: count(j) }, 'Count in') : j.state === 'washing' ? h('button', { class: 'primary', onclick: recount(j) }, 'Count out') : j.state === 'ready' ? h('button', { class: 'primary', onclick: guard(() => go(j, { to: 'delivered' })) }, 'Delivered') : null
    return [head('Shop floor', h('a', { href: '/?book', target: '_blank' }, 'Booking page')), h('div', { class: 'lanes' }, STAGES.slice(0, 4).map((s) => h('section', { class: 'lane' }, h('h2', {}, s), d.jobs.filter((j) => j.state === s).map((j) => h('div', { class: 'card stack' }, h('b', {}, j.tag), h('small', {}, `${j.house} ${j.street}, ${j.name}`), h('small', {}, `${j.date} ${j.round_name}, ${j.bags} bag(s)`), j.notes && badge(j.notes, 'warn'), j.pieces && h('small', {}, `${j.pieces} pieces, ${money(j.total, d.currency)}`), button(j)))))), h('h2', {}, 'To be paid'), table(['Tag', 'Name', 'Total', ''], d.jobs.filter((j) => j.total && !j.paid).map((j) => tr([j.tag, j.name, money(j.total, d.currency), h('button', { onclick: guard(async () => { await api(`/jobs/${j.id}/paid`, 'POST', {}); await state.show() }) }, 'Paid')])), 'All paid up.')]
  } },
  route: { label: 'Route', async render(state) {
    const d = await api('/shop' + (state.date ? '?date=' + state.date : ''))
    const when = input('date', { type: 'date', value: state.date ?? d.today })
    when.addEventListener('change', async () => { state.date = when.value; await state.show() })
    return [head('Route', when, h('button', { onclick: () => window.print() }, 'Print')), table(['Time', 'Do', 'Address', 'Who', 'Bags', 'Note'], d.route.map((r) => tr([`${r.from}:00 ${r.round}`, badge(r.what, r.what === 'collect' ? 'warn' : 'good'), `${r.house} ${r.street}`, `${r.name}, ${r.phone}`, r.bags, r.notes])), 'Nothing on the road that day.'), state.me.role === 'owner' && h('div', { class: 'split' }, h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Round', input('name', { required: true })), field('From', input('from_hour', { type: 'number', value: 8 })), field('To', input('to_hour', { type: 'number', value: 10 })), field('Bags', input('bags', { type: 'number', value: 16 })))], 'Add or update round', async (v) => { await api('/rounds', 'POST', { ...v, from_hour: Number(v.from_hour), to_hour: Number(v.to_hour), bags: Number(v.bags) }); await state.show() })), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Item', input('item', { required: true })), field('Charged', select('unit', [['each', 'each'], ['kg', 'by kg']], 'each')), field('Price', input('price', { type: 'number', step: '0.01', required: true })))], 'Add or update price', async (v) => { await api('/prices', 'POST', { ...v, price: toCents(v.price) }); await state.show() })))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Club'), form([field('Name', input('club', { value: s.club, required: true })), h('div', { class: 'row' }, field('Minimum charge, cents', input('minimum', { type: 'number', value: s.minimum })), field('Days to return', input('turnaround', { type: 'number', value: s.turnaround })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Scrubclub', screens, load: async () => { const s = await api('/settings'); return { title: s.club, ...s } } })
guard(() => (q.has('book') ? bookPage() : q.has('bag') ? bagPage(q.get('bag')) : app.show()))()
