import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { 'in case': 'good', out: 'warn', service: 'bad', reserved: 'warn', back: 'good', cancelled: 'bad' }
const iris = () => h('div', { class: 'iris' }, Array.from({ length: 8 }, (_, i) => h('i', { style: `--i:${i}` })), h('b'))

async function lensPage(starts, ends) {
  const d = await api('/public/lenses' + (starts ? `?starts=${starts}&ends=${ends}` : ''))
  const from = input('starts', { type: 'date', value: d.starts, min: d.today }), to = input('ends', { type: 'date', value: d.ends, min: d.today })
  const reload = guard(() => lensPage(from.value, to.value < from.value ? from.value : to.value))
  from.addEventListener('change', reload)
  to.addEventListener('change', reload)
  const hire = (l) => () => { const cover = select('cover', [['deposit', `Deposit ${money(l.deposit, d.currency)}`], ['own insurance', 'My own insurance']], 'deposit'); const x = dialog(`${l.name}, ${d.days} day(s)`, form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { required: true })), field('Cover', cover)], 'Reserve', async (v) => { const r = await api('/public/reserve', 'POST', { model: l.id, starts: d.starts, ends: d.ends, name: v.name, email: v.email, phone: v.phone, cover: cover.value }); x.close(); location.search = '?loan=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, iris(), h('h1', {}, d.shop), h('p', {}, 'Glass for the job. Seven days cost four.'), h('div', { class: 'card row' }, field('From', from), field('To', to), h('b', {}, `${d.days} day(s)`)), h('div', { class: 'lenses' }, d.lenses.map((l) => h('article', { class: 'card stack' }, h('h2', {}, l.name), h('small', {}, `${l.mount} · ${l.kind}`), h('b', {}, `${money(l.fee, d.currency)} for those days`), h('small', {}, `${money(l.daily, d.currency)} a day, ${money(l.week, d.currency)} a week`), badge(l.free ? `${l.free} in case` : l.stage, tone[l.stage]), h('button', { class: 'primary', disabled: !l.free, onclick: hire(l) }, 'Reserve'))))))
}
async function loanPage(token, given) {
  const l = given ?? await api('/public/loan/' + token)
  swap(root, h('div', { class: 'page stack' }, iris(), h('div', { class: 'card stack' }, h('p', {}, l.shop), h('h1', {}, l.ref), h('b', {}, `${l.lens}, ${l.mount}`), h('small', {}, `serial ${l.serial}`), badge(l.overdue ? 'overdue' : l.state, l.overdue ? 'bad' : tone[l.state]), h('p', {}, `${l.starts} to ${l.ends}`), h('p', {}, `${money(l.fee, l.currency)}${l.deposit ? `, ${money(l.deposit, l.currency)} deposit` : ''}`), l.out_note && h('p', {}, `Went out: ${l.out_note}`), l.back_note && h('p', {}, `Came back: ${l.back_note}`), (l.late_fee || l.damage) ? h('p', {}, `Late ${money(l.late_fee, l.currency)}, damage ${money(l.damage, l.currency)}`) : null, l.state === 'reserved' && h('button', { onclick: guard(async () => { if (confirm('Cancel the reservation?')) await loanPage(token, await api(`/public/loan/${token}/cancel`, 'POST', {})) }) }, 'Cancel'))))
}

const screens = {
  counter: { label: 'Counter', async render(state) {
    const d = await api('/bench')
    const post = async (path, body = {}) => { const r = await api(path, 'POST', body); await state.show(); return r }
    const out = (l) => () => { const seen = input('id_seen', { type: 'checkbox' }); const x = dialog(`${l.ref} out: ${l.lens} ${l.serial}`, form([h('label', { class: 'row' }, seen, 'Photo ID checked'), l.cover !== 'deposit' ? field('Insurance policy number', input('policy', { required: true })) : h('p', {}, `Take ${money(l.fee + l.deposit, d.currency)} (includes deposit)`), field('Condition going out, seen together', input('condition', { required: true, value: l.condition }))], 'Hand over', async (v) => { await post(`/loans/${l.id}/out`, { id_seen: seen.checked, policy: v.policy, condition: v.condition }); x.close() })) }
    const back = (l) => () => { const svc = input('service', { type: 'checkbox' }); const x = dialog(`${l.ref} back`, form([field('Condition coming back', input('condition', { required: true, value: l.out_note ?? '' })), field('Damage charge', input('damage', { type: 'number', step: '0.01', value: 0 })), h('label', { class: 'row' }, svc, 'Send to service')], 'Check in', async (v) => { await post(`/loans/${l.id}/back`, { condition: v.condition, damage: toCents(v.damage), service: svc.checked }); x.close() })) }
    return [head('Counter', h('a', { href: '/?lenses', target: '_blank' }, 'Public page')), h('div', { class: 'lenses' }, d.loans.filter((l) => ['reserved', 'out'].includes(l.state)).map((l) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, l.ref), badge(l.overdue ? 'overdue' : l.state, l.overdue ? 'bad' : tone[l.state]), l.problem ? badge('copy not available', 'bad') : null), h('b', {}, `${l.lens} · ${l.serial}`), h('small', {}, `${l.name}, ${l.phone}`), h('small', {}, `${l.starts} to ${l.ends} · ${l.cover}`), h('div', { class: 'row' }, l.state === 'reserved' && l.starts <= d.today && h('button', { class: 'primary', onclick: out(l) }, 'Hand out'), l.state === 'out' && h('button', { class: 'primary', onclick: back(l) }, 'Check in'), l.state === 'reserved' && h('button', { onclick: guard(async () => { const r = await post(`/loans/${l.id}/swap`); toast(`Now serial ${r.serial}`) }) }, 'Other copy'), l.state === 'reserved' && h('button', { onclick: guard(async () => { if (confirm('Cancel?')) await post(`/loans/${l.id}/cancel`) }) }, 'Cancel'))))), !d.loans.some((l) => ['reserved', 'out'].includes(l.state)) && h('p', { class: 'muted' }, 'Nothing reserved or out.'), h('h2', {}, 'Back lately'), table(['Ref', 'Lens', 'Back', 'Late', 'Damage', 'Note'], d.loans.filter((l) => l.state === 'back').map((l) => tr([l.ref, `${l.lens} ${l.serial}`, l.back_at, money(l.late_fee, d.currency), money(l.damage, d.currency), l.back_note])), 'Nothing back yet.')]
  } },
  case: { label: 'Lens case', async render(state) {
    const d = await api('/bench')
    const boss = state.me.role === 'owner'
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    const bench = (c) => () => { const x = dialog(`${c.serial}: ${c.service_from ? 'back from service' : 'send to service'}`, form([field(c.service_from ? 'Condition now' : 'What is wrong', input('note', { required: true }))], 'Save', async (v) => { await post(`/copies/${c.id}/service`, { fixed: !!c.service_from, note: v.note }); x.close() })) }
    return [head('Lens case'), table(['Lens', 'Serial', 'State', 'Condition', 'Loans', 'Earned', ''], d.models.flatMap((m) => m.copies.map((c) => tr([`${m.name} (${m.mount})`, c.serial, badge(c.stage, tone[c.stage]), c.service_from ? c.service_note : c.condition, c.loans, money(c.earned, d.currency), h('button', { onclick: bench(c) }, c.service_from ? 'Fixed' : 'Service')]))), 'No lenses.'), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Lens', input('name', { required: true })), field('Mount', input('mount', { required: true })), field('Kind', input('kind', { required: true })), field('Day rate', input('daily', { type: 'number', step: '0.01', required: true })), field('Replacement value', input('value', { type: 'number', step: '0.01', required: true })))], 'Add or update lens', (v) => post('/models', { ...v, daily: toCents(v.daily), value: toCents(v.value) }))), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Lens', select('model', d.models.map((m) => [m.id, `${m.name} (${m.mount})`]), d.models[0]?.id)), field('Serial', input('serial', { required: true })), field('Condition', input('condition', { required: true, value: 'Clean glass, no marks' })))], 'Add copy', (v) => post('/copies', v)))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Deposit, % of value', input('deposit', { type: 'number', value: s.deposit })), field('Days between loans', input('buffer', { type: 'number', value: s.buffer })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Lensloan', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('lenses') ? lensPage() : q.has('loan') ? loanPage(q.get('loan')) : app.show()))()
