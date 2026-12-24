import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { ready: 'good', low: 'warn', out: 'bad', repair: 'warn', retired: '' }
const basket = new Map()

async function gearPage(start, finish) {
  const g = await api(start ? `/public/gear?start=${start}&finish=${finish}` : '/public/gear')
  for (const k of g.kits) if ((basket.get(k.id) ?? 0) > k.free) basket.delete(k.id)
  const change = (k, by) => guard(async () => { const n = Math.max(0, Math.min(k.free, (basket.get(k.id) ?? 0) + by)); n ? basket.set(k.id, n) : basket.delete(k.id); await gearPage(g.start, g.finish) })
  const sum = (key) => g.kits.reduce((a, k) => a + (basket.get(k.id) ?? 0) * k[key], 0)
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, g.shop), form([h('div', { class: 'row' }, field('Collect', input('start', { type: 'date', value: g.start, min: g.today })), field('Bring back', input('finish', { type: 'date', value: g.finish, min: g.today })))], 'Check dates', (v) => gearPage(v.start, v.finish)), h('p', {}, `${g.days} day(s). The seventh day of each week is free.`), h('div', { class: 'trail' }, g.kits.map((k, i) => h('article', { class: 'kit ' + k.stage, style: `--i:${i}` }, h('h2', {}, k.name), h('p', {}, k.about), h('div', { class: 'row' }, h('b', {}, money(k.price, g.currency)), h('small', {}, `deposit ${money(k.deposit, g.currency)}`), badge(k.free ? `${k.free} free` : 'all out', tone[k.stage])), k.free > 0 && h('div', { class: 'row' }, basket.has(k.id) && h('button', { onclick: change(k, -1), 'aria-label': 'Remove one ' + k.name }, '−'), basket.has(k.id) && h('b', {}, basket.get(k.id)), h('button', { class: 'primary', onclick: change(k, 1) }, 'Pack it'))))), basket.size > 0 && h('div', { class: 'card stack' }, h('h2', {}, `Hire ${money(sum('price'), g.currency)} · deposit ${money(sum('deposit'), g.currency)}`), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { required: true })))], 'Reserve, pay at collection', async (v) => { const r = await api('/public/reserve', 'POST', { ...v, start: g.start, finish: g.finish, items: [...basket].map(([kit, qty]) => ({ kit, qty })) }); basket.clear(); location.search = '?hire=' + r.token }))))
}
async function hirePage(token, given) {
  const x = given ?? await api('/public/hire/' + token)
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, x.shop), h('h1', {}, x.ref), badge(x.state, x.state === 'cancelled' ? 'bad' : 'good'), h('p', {}, `${x.start} to ${x.finish}`), x.late > 0 && h('p', {}, badge(`${x.late} day(s) late`, 'bad')), h('ul', {}, x.items.map((i) => h('li', {}, i))), h('p', {}, `Hire ${money(x.total, x.currency)} · deposit ${money(x.deposit, x.currency)}`), x.charge > 0 && h('p', {}, `Charged from deposit: ${money(x.charge, x.currency)} ${x.note}`), x.state === 'booked' && h('button', { onclick: guard(async () => { if (confirm('Cancel this hire?')) await hirePage(token, await api(`/public/hire/${token}/cancel`, 'POST', {})) }) }, 'Cancel')))
}

const screens = {
  counter: { label: 'Counter', async render(state) {
    const d = await api('/counter')
    const post = async (x, what, body = {}) => { const r = await api(`/hires/${x.id}/${what}`, 'POST', body); await state.show(); return r }
    const back = (x) => () => { const dlg = dialog(`${x.ref} coming back`, form([...x.units.map((u) => h('label', { class: 'row' }, h('input', { type: 'checkbox', name: 'd-' + u.tag }), `${u.tag} ${u.kit} is damaged`)), field('What is wrong', input('note')), field('Damage charge', input('charge', { type: 'number', step: '0.01', value: 0 }))], 'Checked in', async (v) => { const r = await post(x, 'back', { damaged: x.units.filter((u) => v['d-' + u.tag]).map((u) => u.tag), note: v.note, charge: toCents(v.charge) }); dlg.close(); toast(`Return ${money(r.refund, d.currency)} of the deposit`) })) }
    const group = (title, list, action) => [h('h2', {}, title), table(['Ref', 'Name', 'Gear', 'Dates', ''], list.map((x) => tr([x.ref, `${x.name}, ${x.phone}`, x.units.map((u) => u.tag).join(' '), h('span', {}, `${x.start} → ${x.finish} `, x.late > 0 && badge(`${x.late}d late`, 'bad')), action(x)])), 'None.')]
    return [head('Counter', h('a', { href: '/?gear', target: '_blank' }, 'Hire page')), group('Going out', d.hires.filter((x) => x.state === 'booked'), (x) => h('div', { class: 'row' }, x.start <= d.today && h('button', { class: 'primary', onclick: guard(() => post(x, 'out')) }, 'Hand over'), h('button', { onclick: guard(async () => { if (confirm(`Cancel ${x.ref}?`)) await post(x, 'cancel') }) }, 'Cancel'))), group('Out on the hill', d.hires.filter((x) => x.state === 'out'), (x) => h('button', { class: 'primary', onclick: back(x) }, 'Check in'))]
  } },
  gear: { label: 'Gear', async render(state) {
    const d = await api('/counter')
    return [head('Gear'), h('div', { class: 'tags' }, d.units.map((u) => h('button', { class: 'tag ' + u.state, title: u.note, onclick: guard(async () => { const x = dialog(`${u.tag} · ${u.kit_name}`, form([field('State', select('state', [['ready', 'Ready'], ['repair', 'Repair'], ['retired', 'Retired']], u.state)), field('Note', input('note', { value: u.note }))], 'Save', async (v) => { await api('/units/' + u.id, 'POST', v); x.close(); await state.show() })) }) }, h('b', {}, u.tag), h('small', {}, u.state === 'ready' ? u.kit_name : `${u.state}: ${u.note}`)))), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Day rate', input('rate', { type: 'number', step: '0.01', required: true })), field('Deposit', input('deposit', { type: 'number', step: '0.01', required: true })), field('Units to add', input('add', { type: 'number', value: 1 }))), field('Description', input('about', { required: true }))], 'Add or update gear', async (v) => { await api('/kits', 'POST', { ...v, rate: toCents(v.rate), deposit: toCents(v.deposit), add: Number(v.add) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Drying days after a hire', input('dryDays', { type: 'number', min: 0, value: s.dryDays })), field('Late fee per unit per day, cents', input('lateFee', { type: 'number', value: s.lateFee })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Trailhead', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('gear') ? gearPage() : q.has('hire') ? hirePage(q.get('hire')) : app.show()))()
