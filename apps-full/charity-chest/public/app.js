import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { out: 'good', held: 'warn', sold: '', rotated: 'bad', lapsed: 'bad', collected: 'good' }
const chest = () => h('div', { class: 'chest' }, h('div', { class: 'lid' }), h('div', { class: 'box' }), ['📚', '🧸', '🫖', '👒', '🎻'].map((e, i) => h('span', { style: `--i:${i}` }, e)))
const tagCard = (f, currency, ...more) => h('article', { class: `card stack tagged ${f.tag}` }, h('i'), h('small', {}, `${f.section} · ${f.code}`), h('h2', {}, f.title), h('b', {}, money(f.price, currency)), badge(f.state, tone[f.state]), ...more)

async function findsPage() {
  const d = await api('/public/finds')
  const hold = (f) => () => { const x = dialog(f.title, form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Hold it for me', async (v) => { const r = await api('/public/hold', 'POST', { ...v, find: f.id }); x.close(); location.search = '?hold=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, chest(), h('h1', {}, d.shop), h('p', {}, d.funds > 0 ? `This month’s finds have paid for ${d.funds} ${d.cause}.` : `Every find pays for ${d.cause}.`), h('div', { class: 'floor' }, d.finds.map((f) => tagCard(f, d.currency, f.state === 'out' && h('button', { class: 'primary', onclick: hold(f) }, 'Hold'))), !d.finds.length && h('p', {}, 'New finds going out soon.'))))
}
async function holdPage(token) {
  const d = await api('/public/hold/' + token)
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, d.shop), h('h1', {}, d.title), h('b', {}, `Ask for ${d.code} · ${money(d.price, d.currency)}`), badge(d.state === 'held' ? `held until ${d.until}` : d.state, tone[d.state])))
}
async function donorPage(token) {
  const d = await api('/public/donor/' + token)
  swap(root, h('div', { class: 'page stack' }, chest(), h('h1', {}, `Thank you, ${d.name}`), h('p', {}, `Your things have raised ${money(d.raised, d.currency)} towards ${d.cause}.`), table(['What', 'Now'], d.items.map((i) => tr([i.title, i.state === 'sold' ? `sold, ${money(i.paid, d.currency)}` : i.state])), '')))
}

const screens = {
  floor: { label: 'Floor', async render(state) {
    const d = await api('/shopfloor')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const sell = (f) => () => { const x = dialog(`${f.code} ${f.title}`, form([field('Taken', input('paid', { type: 'number', step: '0.01', value: f.price / 100 })), h('label', { class: 'row' }, input('extra', { type: 'checkbox' }), 'They gave extra')], 'Sold', async (v) => { await post(`/finds/${f.id}/sell`, { paid: toCents(v.paid), extra: !!v.extra }); x.close() })) }
    const price = (f) => () => { const x = dialog(`Reprice ${f.code}`, form([field('New price', input('price', { type: 'number', step: '0.01', value: f.price / 200 }))], 'Put back out', async (v) => { await post(`/finds/${f.id}/reprice`, { price: toCents(v.price) }); x.close() })) }
    const live = d.finds.filter((f) => ['out', 'held'].includes(f.state))
    return [head('Floor', h('a', { href: '/?finds', target: '_blank' }, 'Window page')), h('div', { class: 'row' }, stat('This week', money(d.week.total, d.currency)), stat('This month', money(d.month.total, d.currency)), stat('From declared donors', money(d.month.declared, d.currency)), stat('This week’s tag', d.tag)), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('What it is', input('title', { required: true })), field('Section', input('section', { value: 'Home' })), field('Price', input('price', { type: 'number', step: '0.01', required: true }))), h('div', { class: 'row' }, field('Donor name (optional)', input('name')), field('Donor email', input('email', { type: 'email' })), h('label', { class: 'row' }, input('declaration', { type: 'checkbox' }), 'Tax declaration signed'))], 'Put it out', async (v) => { const r = await api('/finds', 'POST', { ...v, price: toCents(v.price), declaration: !!v.declaration }); await state.show(); toast(`${r.code}, ${r.tag} tag`) })), table(['Code', 'What', 'Tag', 'Price', 'State', ''], live.map((f) => tr([f.code, f.title, h('span', { class: `dot ${f.tag}` }, f.tag), money(f.price, d.currency), badge(f.stale ? `${f.state}, ${f.weeks} weeks` : f.state, f.stale ? 'bad' : tone[f.state]), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: sell(f) }, 'Sell'), f.state === 'out' && h('button', { onclick: price(f) }, 'Reprice'), f.state === 'out' && f.stale && h('button', { onclick: guard(() => post(`/finds/${f.id}/retire`)) }, 'Rotate out'))])), 'Nothing out.'), d.holds.length > 0 && h('h2', {}, 'Held'), d.holds.length > 0 && table(['Code', 'What', 'For', 'Until'], d.holds.map((x) => tr([x.code, x.title, `${x.name}, ${x.email}`, x.until])), '')]
  } },
  donors: { label: 'Donors', owner: true, async render() {
    const [d, s] = [await api('/donations'), await api('/shopfloor')]
    return [head('Donors'), table(['Name', 'Email', 'Declaration', 'Items', 'Raised'], d.map((x) => tr([x.name, x.email, x.declaration ?? '', x.items, money(x.raised, s.currency)])), 'No donors recorded.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('What one unit funds', input('cause', { value: s.cause })), field('Cost of one, cents', input('unit', { type: 'number', value: s.unit }))), h('div', { class: 'row' }, field('Rotate after, weeks', input('rotateWeeks', { type: 'number', value: s.rotateWeeks })), field('Hold, days', input('holdDays', { type: 'number', value: s.holdDays })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Charity Chest', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('finds') ? findsPage() : q.has('hold') ? holdPage(q.get('hold')) : q.has('donor') ? donorPage(q.get('donor')) : app.show()))()
