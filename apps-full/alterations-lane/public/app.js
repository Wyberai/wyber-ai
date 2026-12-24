import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { open: 'good', busy: 'warn', paused: 'bad', 'booked in': 'warn', sewing: 'warn', 'waiting on you': 'bad', ready: 'good', collected: 'good', cancelled: 'bad' }
const stitch = () => h('div', { class: 'stitch' }, h('i'), h('span', {}, '🪡'))

async function pricePage() {
  const d = await api('/public/prices')
  swap(root, h('div', { class: 'page stack' }, stitch(), h('h1', {}, d.shop), h('p', {}, 'Hems, zips and fit fixes. Bring it in and get a date we keep.'), h('div', { class: 'row' }, badge(d.load, tone[d.load]), h('b', {}, `Small jobs taken now are ready ${d.next}`)), h('div', { class: 'card' }, table(['Work', 'Price'], d.services.map((s) => tr([s.name, money(s.price, d.currency)])), 'Price list coming soon.'))))
}
async function ticketPage(token, given) {
  const t = given ?? await api('/public/ticket/' + token)
  const answer = (w, yes) => guard(async () => ticketPage(token, await api(`/public/ticket/${token}/answer`, 'POST', { work: w.id, yes })))
  swap(root, h('div', { class: 'page stack' }, stitch(), h('p', {}, t.shop), h('h1', {}, t.ref), h('div', { class: 'row' }, badge(t.state, tone[t.state]), h('b', {}, `ready ${t.promised}`)), t.lines.map((w) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('b', {}, `${w.item}: ${w.name}`), h('span', {}, money(w.price, t.currency)), w.done ? badge('done', 'good') : w.approved === -1 ? badge('declined', 'bad') : w.approved === 0 ? badge('needs your yes', 'warn') : null), w.approved === 0 && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: answer(w, true) }, 'Yes, do it'), h('button', { onclick: answer(w, false) }, 'No thanks')))), h('p', {}, `Total ${money(t.total, t.currency)}, paid ${money(t.paid, t.currency)}`)))
}

const screens = {
  bench: { label: 'Bench', async render(state) {
    const d = await api('/bench')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const extra = (g) => () => { const s = select('service', d.services.filter((x) => !x.off).map((x) => [x.id, `${x.name}, ${money(x.price, d.currency)}`]), d.services[0]?.id); const x = dialog(`More work on ${g.item}`, form([field('What did you find?', s)], 'Ask the customer', async () => { await post(`/garments/${g.id}/work`, { service: s.value }); x.close() })) }
    const open = d.tickets.filter((t) => !['collected', 'cancelled'].includes(t.state))
    return [head('Bench', h('a', { href: '/?prices', target: '_blank' }, 'Price page')), h('div', { class: 'row' }, stat('Bench minutes', d.minutes), stat('Next ready date', d.next), badge(d.load, tone[d.load])), h('div', { class: 'tickets' }, open.map((t) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, t.ref), badge(t.late ? 'late' : t.state, t.late ? 'bad' : tone[t.state])), h('small', {}, `${t.name}, ${t.phone} · due ${t.promised}`), t.garments.map((g) => h('div', { class: 'stack garment' }, h('div', { class: 'row' }, h('b', {}, `${g.tag} ${g.item}`), g.note && h('small', {}, g.note)), g.work.map((w) => h('div', { class: 'row line' }, h('span', {}, w.name), w.done_on ? badge('done', 'good') : w.approved === 0 ? badge('asked', 'warn') : w.approved === -1 ? badge('declined', 'bad') : h('button', { class: 'primary', onclick: guard(() => post(`/work/${w.id}/done`)) }, 'Done'))), ['booked in', 'sewing'].includes(t.state) && h('button', { onclick: extra(g) }, 'Found more work'))), h('div', { class: 'row' }, h('b', {}, `${money(t.paid, d.currency)} of ${money(t.total, d.currency)}`), t.state === 'ready' && h('button', { class: 'primary', onclick: guard(async () => { if (confirm(`Take ${money(t.total - t.paid, d.currency)} and hand over?`)) await post(`/tickets/${t.id}/collect`, { amount: t.total - t.paid }) }) }, 'Collected')))), !open.length && h('p', { class: 'muted' }, 'The bench is clear.'))]
  } },
  intake: { label: 'Book in', async render(state) {
    const d = await api('/bench')
    state.items ??= []
    const item = input('item', { required: true, placeholder: 'e.g. navy suit trousers' }), note = input('note', { placeholder: 'pins at 3 cm' })
    const picks = d.services.filter((s) => !s.off).map((s) => [s, h('input', { type: 'checkbox' })])
    const names = Object.fromEntries(d.services.map((s) => [s.id, s]))
    const total = state.items.flatMap((g) => g.services).reduce((n, s) => n + names[s].price, 0)
    return [head('Book in'), h('div', { class: 'card stack' }, h('div', { class: 'row' }, field('Garment', item), field('Note', note)), h('div', { class: 'row' }, picks.map(([s, b]) => h('label', { class: 'row' }, b, `${s.name} ${money(s.price, d.currency)}`))), h('button', { onclick: guard(async () => { const services = picks.filter(([, b]) => b.checked).map(([s]) => s.id); if (!item.value.trim() || !services.length) throw new Error('Name the garment and tick the work'); state.items.push({ item: item.value, note: note.value, services }); await state.show() }) }, 'Add garment')), table(['Garment', 'Work', ''], state.items.map((g, i) => tr([g.item, g.services.map((s) => names[s].name).join(', '), h('button', { onclick: async () => { state.items.splice(i, 1); await state.show() } }, 'Remove')])), 'Nothing added yet.'), state.items.length > 0 && h('div', { class: 'card' }, h('b', {}, `Total ${money(total, d.currency)}`), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { required: true })), field('Deposit taken', input('deposit', { type: 'number', step: '0.01', value: total > Number(state.data.depositOver) ? (total / 200).toFixed(2) : 0 })))], 'Book in', async (v) => { const r = await api('/tickets', 'POST', { name: v.name, email: v.email, phone: v.phone, deposit: toCents(v.deposit), garments: state.items }); state.items = []; await state.show(); toast(`${r.ref}: tag the garments, ready ${r.promised}`) }))]
  } },
  prices: { label: 'Price list', owner: true, async render(state) {
    const d = await api('/bench')
    return [head('Price list'), table(['Work', 'Price', 'Minutes', ''], d.services.map((s) => tr([s.name, money(s.price, d.currency), s.minutes, s.off ? badge('not offered', 'bad') : ''])), ''), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Work', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Minutes', input('minutes', { type: 'number', value: 30 })), h('label', { class: 'row' }, input('off', { type: 'checkbox' }), 'Not offered'))], 'Add or update', async (v) => { await api('/services', 'POST', { name: v.name, price: toCents(v.price), minutes: Number(v.minutes), off: !!v.off }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Sewing minutes a day', input('minutesDay', { type: 'number', value: s.minutesDay })), field('Rest day (0 Sunday)', input('restDay', { value: s.restDay })), field('Quickest turnaround, days', input('minDays', { type: 'number', value: s.minDays })), field('Deposit above, cents', input('depositOver', { type: 'number', value: s.depositOver })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Alterations Lane', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('prices') ? pricePage() : q.has('ticket') ? ticketPage(q.get('ticket')) : app.show()))()
