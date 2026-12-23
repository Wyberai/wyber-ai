import { $, h, api, toast, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const bed = (crops) => h('div', { class: 'bed' }, crops.map((c, i) => h('span', { class: 'veg', style: `--i:${i};--h:${[18, 96, 36, 130, 8, 280, 52, 112][i % 8]}` }, c)))

async function joinPage() {
  const d = await api('/public/boxes')
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, d.farm), h('p', {}, `Coming out of the ground for ${d.week}:`), d.coming.length ? bed(d.coming.map((c) => c.crop)) : h('p', {}, 'The growers are still counting.'), h('div', { class: 'ladder' }, d.sizes.map((s, i) => h('div', { class: 'rung', style: `--i:${i}` }, h('h2', {}, s.name), h('span', {}, `${s.items} kinds`), h('b', {}, `${money(s.price, d.currency)} a week`), badge(s.stage, s.stage === 'open' ? 'good' : 'warn')))), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Box', select('size', d.sizes.map((s) => [s.id, s.name]), d.sizes[0]?.id)), field('Collect from', select('drop_point', d.drops.map((x) => [x, x]), d.drops[0]))), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))), field('Anything you will not eat?', input('dislikes', { placeholder: 'beetroot, kale' }))], 'Join', async (v) => { const r = await api('/public/join', 'POST', v); location.search = '?me=' + r.token }))))
}
async function mePage(token, given) {
  const m = given ?? await api('/public/me/' + token)
  const send = async (body) => mePage(token, await api('/public/me/' + token, 'POST', body))
  swap(root, h('div', { class: 'page stack' }, h('p', {}, m.farm), h('h1', {}, `${m.name}'s ${m.size} box`), badge(m.state, m.state === 'active' ? 'good' : 'warn'), m.state === 'active' && h('div', { class: 'card stack' }, h('b', {}, `Friday ${m.week}, ${m.drop_point}`), bed(m.coming), h('button', { class: m.skipping ? 'primary' : '', onclick: guard(() => send({ action: m.skipping ? 'unskip' : 'skip' })) }, m.skipping ? 'Skipping. Send it after all' : 'Skip this week')), m.state !== 'left' && h('div', { class: 'card stack' }, form([h('div', { class: 'row' }, field('Collect from', select('drop_point', m.drops.map((x) => [x, x]), m.drop_point)), field('Will not eat', input('dislikes', { value: m.dislikes.join(', ') })))], 'Save', async (v) => { await send({ action: 'save', ...v }); toast('Saved') }), h('button', { onclick: guard(async () => { if (confirm('Leave the box scheme?')) await send({ action: 'leave' }) }) }, 'Leave')), table(['Week', 'In the box', 'Price'], m.boxes.map((b) => tr([b.week, b.contents.join(', '), money(b.price, m.currency)])), 'No boxes yet.')))
}

const screens = {
  week: { label: 'This week', async render(state) {
    const d = await api('/farm' + (state.week ? '?week=' + state.week : ''))
    const when = input('week', { type: 'date', value: d.week })
    when.addEventListener('change', async () => { state.week = when.value; await state.show() })
    return [head('This week', when, h('button', { class: 'primary', onclick: guard(async () => { const r = await api('/pack', 'POST', { week: d.week }); await state.show(); toast(`${r.made} packed${r.short ? `, ${r.short} short` : ''}`) }) }, 'Pack boxes'), h('a', { href: '/?boxes', target: '_blank' }, 'Join page')), h('div', { class: 'stats' }, stat('Boxes', d.boxes.length), stat('Skipping', d.skipping), stat('Crops', d.harvest.length)), h('h2', {}, 'Harvest'), table(['Crop', 'Grower', 'Portions', 'In boxes'], d.harvest.map((x) => tr([x.crop, x.grower, x.portions, x.packed])), 'Nothing listed for this week.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Crop', input('crop', { required: true })), field('Grower', input('grower', { required: true })), field('Portions (0 removes)', input('portions', { type: 'number', required: true })))], 'List crop', async (v) => { await api('/harvest', 'POST', { ...v, week: d.week, portions: Number(v.portions) }); await state.show() })), h('h2', {}, 'Boxes'), table(['Collect from', 'Household', 'Size', 'Contents', ''], d.boxes.map((b) => tr([b.drop_point, b.name, b.size, h('div', {}, b.contents.join(', '), b.contents.length < b.wanted && badge(`${b.wanted - b.contents.length} short`, 'bad')), b.collected ? badge('collected', 'good') : h('button', { onclick: guard(async () => { await api(`/boxes/${b.id}/collected`, 'POST', {}); await state.show() }) }, 'Collected')])), 'Not packed yet.')]
  } },
  members: { label: 'Households', async render(state) {
    const d = await api('/farm')
    return [head('Households'), table(['Size', 'Kinds', 'Price', 'Places'], d.sizes.map((s) => tr([s.name, s.items, money(s.price, d.currency), badge(`${s.members} of ${s.places}`, s.stage === 'open' ? 'good' : 'warn')])), ''), table(['Name', 'Email', 'Size', 'Collects from', 'State'], d.members.map((m) => tr([m.name, m.email, m.size, m.drop_point, badge(m.state, m.state === 'active' ? 'good' : m.state === 'waiting' ? 'warn' : '')])), 'No households yet.'), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Size', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Kinds', input('items', { type: 'number', value: 6 })), field('Places', input('places', { type: 'number', value: 30 })))], 'Add or update size', async (v) => { await api('/sizes', 'POST', { ...v, price: toCents(v.price), items: Number(v.items), places: Number(v.places) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Farm'), form([field('Name', input('farm', { value: s.farm, required: true })), field('Collection points, separated by commas', input('drops', { value: s.drops, required: true })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Veg Ladder', screens, load: async () => { const s = await api('/settings'); return { title: s.farm, ...s } } })
guard(() => (q.has('boxes') ? joinPage() : q.has('me') ? mePage(q.get('me')) : app.show()))()
