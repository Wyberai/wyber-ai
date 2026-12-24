import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { fresh: 'good', 'selling fast': 'warn', 'sold out': 'bad' }
const dayName = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })

async function breadPage() {
  const s = await api('/public/bread')
  const reserve = (b) => () => { const d = dialog(`Reserve ${b.name}`, form([h('div', { class: 'row' }, field('How many', select('qty', Array.from({ length: Math.min(s.most, b.left) }, (_, i) => [i + 1, String(i + 1)]), 1))), field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Reserve, pay at the counter', async (v) => { const r = await api('/public/reserve', 'POST', { ...v, qty: Number(v.qty), bake: b.id }); d.close(); location.search = '?hold=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, s.bakery), h('p', {}, `Reserve for ${dayName(s.date)}. Orders close at ${s.cutoff}:00 the evening before.`), h('div', { class: 'racks' }, s.bakes.map((b, i) => h('article', { class: 'loaf ' + b.stage.replace(' ', '-'), style: `--i:${i}` }, h('div', { class: 'crust' }), h('h2', {}, b.name), h('p', {}, b.about), h('div', { class: 'row' }, h('b', {}, money(b.price, s.currency)), badge(b.left ? `${b.left} left` : 'sold out', tone[b.stage])), b.left > 0 && h('button', { class: 'primary', onclick: reserve(b) }, 'Reserve'))), !s.bakes.length && h('p', {}, 'The oven rests that day.'))))
}
async function holdPage(token, given) {
  const x = given ?? await api('/public/hold/' + token)
  swap(root, h('div', { class: 'page card stack ticket' }, h('p', {}, x.bakery), h('div', { class: 'code' }, x.code), h('h1', {}, `${x.qty} × ${x.bake}`), h('p', {}, `${dayName(x.date)} · ${money(x.total, x.currency)}`), badge(x.state, x.state === 'cancelled' ? 'bad' : 'good'), x.canCancel && h('button', { onclick: guard(async () => { if (confirm('Cancel this reservation?')) await holdPage(token, await api(`/public/hold/${token}/cancel`, 'POST', {})) }) }, 'Cancel')))
}

const screens = {
  counter: { label: 'Counter', async render(state) {
    const d = await api('/bakery')
    const ask = async (b, key, q, start) => { const v = prompt(q, start); if (v != null && v !== '') { await api(`/bakes/${b.id}/count`, 'POST', { [key]: Number(v) }); await state.show() } }
    const waiting = d.holds.filter((x) => x.date === d.today)
    return [head('Counter', h('a', { href: '/?bread', target: '_blank' }, 'Reservation page')), h('h2', {}, 'To collect today'), table(['Code', 'Name', 'Bread', ''], waiting.map((x) => tr([h('b', {}, x.code), x.name, `${x.qty} × ${x.bake}`, x.state === 'held' ? h('button', { class: 'primary', onclick: guard(async () => { await api(`/holds/${x.id}/collected`, 'POST', {}); await state.show() }) }, 'Handed over') : badge('collected', 'good')])), 'Nothing reserved for today.'), h('h2', {}, 'On the shelf'), table(['Bake', 'Baked', 'Reserved', 'Free to sell', 'Left over', ''], d.counter.filter((b) => b.baking).map((b) => tr([b.name, b.baking, b.held, badge(String(b.left), tone[b.stage]), b.wasted ?? '', h('div', { class: 'row' }, h('button', { onclick: guard(() => ask(b, 'walkin', `${b.name} sold over the counter`, 1)) }, 'Sold'), h('button', { onclick: guard(() => ask(b, 'wasted', `${b.name} left at close`, b.left)) }, 'Close out'))])), 'No bake today.')]
  } },
  bake: { label: 'Next bake', async render(state) {
    const d = await api('/bakery')
    return [head(`Bake for ${dayName(d.next)}`, h('button', { onclick: () => window.print() }, 'Print')), table(['Bake', 'Reserved', 'To bake', 'From past weeks', ''], d.tomorrow.map((b) => tr([b.name, b.held, h('b', {}, b.baking), b.suggest ?? 'not enough history', h('button', { onclick: guard(async () => { const v = prompt(`How many ${b.name}?`, b.suggest ?? b.baking); if (v != null && v !== '') { await api('/plan', 'POST', { date: d.next, bake: b.id, qty: Number(v) }); await state.show() } }) }, 'Change')])), 'Add bakes first.'), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Usual batch', input('batch', { type: 'number', required: true })), field('Weekdays, 0 = Sunday', input('days', { value: '0123456' }))), field('Description', input('about', { required: true }))], 'Add or update bake', async (v) => { await api('/bakes', 'POST', { ...v, price: toCents(v.price), batch: Number(v.batch) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Bakery'), form([field('Name', input('bakery', { value: s.bakery, required: true })), h('div', { class: 'row' }, field('Cut-off hour', input('cutoff', { type: 'number', min: 0, max: 23, value: s.cutoff })), field('Most of each per person', input('most', { type: 'number', min: 1, value: s.most })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Kettle & Crumb', screens, load: async () => { const s = await api('/settings'); return { title: s.bakery, ...s } } })
guard(() => (q.has('bread') ? breadPage() : q.has('hold') ? holdPage(q.get('hold')) : app.show()))()
