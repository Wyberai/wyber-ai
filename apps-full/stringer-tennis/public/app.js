import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { 'in stock': 'good', low: 'warn', out: 'bad', booked: 'warn', received: 'warn', ready: 'good', collected: 'good', cancelled: 'bad' }
const court = () => h('div', { class: 'court' }, h('i'), h('span', {}, '🎾'))

async function shopPage() {
  const d = await api('/public/shop')
  const usable = d.strings.filter((s) => s.stage !== 'out')
  swap(root, h('div', { class: 'page stack' }, court(), h('h1', {}, d.shop), h('p', {}, 'Racquets strung overnight. Drop it off, collect it the next day.'), h('div', { class: 'reels' }, d.strings.map((s) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, s.name), badge(s.stage, tone[s.stage])), h('small', {}, s.type), h('b', {}, `${money(s.price, d.currency)} fitted`)))), h('div', { class: 'card' }, h('h2', {}, 'Book a restring'), form([h('div', { class: 'row' }, field('Racquet', input('racquet', { required: true })), field('String', select('string', usable.map((s) => [s.id, s.name]), usable[0]?.id)), field('Drop off', select('drop_date', d.nights.filter((n) => n.left).map((n) => [n.date, `${n.date} (${n.left} left)`]), d.nights.find((n) => n.left)?.date))), h('div', { class: 'row' }, field('Mains, lb', input('mains', { type: 'number', value: 52 })), field('Crosses, lb', input('crosses', { type: 'number', value: 50 })), field('Note', input('note'))), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Book', async (v) => { const r = await api('/public/book', 'POST', { ...v, mains: Number(v.mains), crosses: Number(v.crosses) }); if (r.token) location.search = '?mine=' + r.token; else toast(`${r.ref} booked: your usual link is in your email`) }))))
}
async function minePage(token, given) {
  const d = given ?? await api('/public/mine/' + token)
  const send = async (body) => minePage(token, await api('/public/mine/' + token, 'POST', body))
  const again = (j) => () => { const x = dialog(`Same again for ${j.racquet}`, form([field('Drop off', input('drop_date', { type: 'date', required: true }))], `Book ${j.string} at ${j.mains}/${j.crosses}`, async (v) => { await send({ action: 'again', job: j.id, drop_date: v.drop_date }); x.close() })) }
  swap(root, h('div', { class: 'page stack' }, court(), h('p', {}, d.shop), h('h1', {}, d.name), d.jobs.map((j) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, j.racquet), badge(j.state, tone[j.state])), h('b', {}, `${j.string}, ${j.mains}/${j.crosses} lb`), h('small', {}, `${j.ref} · drop ${j.drop_date} · ${j.state === 'ready' || j.state === 'collected' ? 'strung' : 'ready'} ${j.ready_date}`), h('small', {}, money(j.price, d.currency)), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: again(j) }, 'Same again'), j.state === 'booked' && h('button', { onclick: guard(async () => { if (confirm('Cancel this booking?')) await send({ action: 'cancel', job: j.id }) }) }, 'Cancel'))))))
}

const screens = {
  bench: { label: 'Bench', async render(state) {
    const d = await api('/bench')
    const act = (j, step) => guard(async () => { await api(`/jobs/${j.id}/${step}`, 'POST', {}); await state.show() })
    const next = { booked: ['received', 'Racquet in'], received: ['strung', 'Strung'], ready: ['collected', 'Collected'] }
    return [head('Bench', h('a', { href: '/?shop', target: '_blank' }, 'Public page')), h('div', { class: 'row' }, stat('Tonight', `${d.nights[0].left} spaces`), stat('Paid to date', money(d.takings, d.currency))), table(['Ref', 'Name', 'Racquet', 'String', 'Tension', 'Due', 'State', ''], d.jobs.map((j) => tr([j.ref, j.name, j.note ? `${j.racquet} (${j.note})` : j.racquet, j.string_name, `${j.mains}/${j.crosses}`, j.ready_date, badge(j.late ? 'late' : j.state, j.late ? 'bad' : tone[j.state]), h('div', { class: 'row' }, !j.paid && h('button', { onclick: act(j, 'paid') }, `Paid ${money(j.price, d.currency)}`), next[j.state] && h('button', { class: 'primary', onclick: act(j, next[j.state][0]) }, next[j.state][1]), j.state === 'booked' && h('button', { onclick: act(j, 'cancel') }, 'Cancel'))])), 'No racquets booked.')]
  } },
  strings: { label: 'Strings', async render(state) {
    const d = await api('/bench')
    return [head('Strings'), table(['String', 'Type', 'Set price', 'Fitted', 'Sets left'], d.strings.map((s) => tr([s.name, s.type, money(s.price, d.currency), money(s.price + d.labour, d.currency), badge(`${s.sets} ${s.stage}`, tone[s.stage])])), 'No strings yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('String', input('name', { required: true })), field('Type', input('type', { value: 'Polyester' })), field('Set price', input('price', { type: 'number', step: '0.01', required: true })), field('Sets in stock', input('sets', { type: 'number', value: 10 })))], 'Save string', async (v) => { await api('/strings_', 'POST', { ...v, price: toCents(v.price), sets: Number(v.sets) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Racquets a night', input('perNight', { type: 'number', value: s.perNight })), field('Labour, cents', input('labour', { type: 'number', value: s.labour })), field('Low stock at, sets', input('lowSets', { type: 'number', value: s.lowSets })), field('Remind after, days', input('remindDays', { type: 'number', value: s.remindDays })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Stringer Tennis', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('shop') ? shopPage() : q.has('mine') ? minePage(q.get('mine')) : app.show()))()
