import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
const tone = { offering: 'good', 'almost full': 'warn', full: 'bad', asked: 'warn', riding: 'good' }
const car = () => h('div', { class: 'road' }, h('span', {}, '🚗'), h('i'))
const ticks = (checked = []) => h('div', { class: 'row' }, DAYS.map((d, i) => h('label', { class: 'row' }, input('d' + i, { type: 'checkbox', checked: checked.includes(i) }), d)))
const chosen = (v) => [0, 1, 2, 3, 4].filter((i) => v['d' + i])

async function joinPage() {
  const d = await api('/public/runs')
  swap(root, h('div', { class: 'page stack' }, car(), h('h1', {}, d.workplace), h('p', {}, 'Share the drive to work with people you already work with.'), h('div', { class: 'card' }, h('h2', {}, d.domain ? `Sign up with your @${d.domain} address` : 'Sign up'), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Work email', input('email', { type: 'email', required: true })), field('Where you set off from', input('area', { required: true })))], 'Sign up', async (v) => { const r = await api('/public/join', 'POST', v); if (r.token) location.search = '?me=' + r.token; else toast('Check your email for your link') })), h('div', { class: 'runs' }, d.runs.map((r) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, r.area), badge(r.stage, tone[r.stage])), h('b', {}, `${r.leaves} there, ${r.returns} back`), h('small', {}, r.days.join(' ')))))))
}
async function mePage(token, given) {
  const d = given ?? await api('/public/me/' + token)
  const send = async (body) => mePage(token, await api('/public/me/' + token, 'POST', body))
  const act = (body) => guard(() => send(body))
  const ask = (r) => () => { const x = dialog(`A seat with ${r.driver}`, form([ticks(r.days.filter((q) => q.free).map((q) => q.day))], 'Ask', async (v) => { await send({ action: 'ask', run: r.id, days: chosen(v) }); x.close() })) }
  const skip = (run) => () => { const x = dialog('A day off', form([field('Which day', input('date', { type: 'date', min: d.today, required: true }))], 'Tell them', async (v) => { await send({ action: 'skip', run, date: v.date }); x.close(); toast('They have been told') })) }
  const m = d.mine
  swap(root, h('div', { class: 'page stack' }, car(), h('p', {}, d.workplace), h('h1', {}, d.name), d.riding.map((r) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, `With ${r.driver}`), badge(r.state, tone[r.state])), h('b', {}, `${r.days.join(' ')} at ${r.leaves}`), r.driver_email && h('small', {}, r.driver_email), r.state === 'riding' && h('p', {}, `Fuel this month: ${money(r.amount, d.currency)}`), r.off.length > 0 && h('small', {}, `No lift on ${r.off.join(', ')}`), h('div', { class: 'row' }, r.state === 'riding' && h('button', { onclick: skip(r.run) }, 'Not coming one day'), h('button', { onclick: act({ action: 'leave', rider: r.id }) }, 'End')))), h('div', { class: 'card stack' }, h('h2', {}, m ? 'Your run' : 'Offer a lift'), m && m.riders.map((x) => h('div', { class: 'row' }, h('span', {}, `${x.name} (${x.area}) ${x.days.join(' ')}${x.state === 'riding' ? ` · owes ${money(x.amount, d.currency)}` : ''}${x.off.length ? ` · off ${x.off.join(', ')}` : ''}`), x.state === 'asked' && h('button', { class: 'primary', onclick: act({ action: 'accept', rider: x.id }) }, 'Say yes'), h('button', { onclick: act({ action: 'leave', rider: x.id }) }, x.state === 'asked' ? 'No' : 'Remove'))), form([ticks(m?.dayNums ?? [0, 1, 2, 3, 4]), h('div', { class: 'row' }, field('Leave at', input('leaves', { type: 'time', value: m?.leaves ?? '08:00' })), field('Come back at', input('returns', { type: 'time', value: m?.returns ?? '17:30' })), field('Spare seats', input('seats', { type: 'number', value: m?.seats ?? 2 })), field('Fuel share a day', input('share', { type: 'number', step: '0.01', value: ((m?.share ?? 300) / 100).toFixed(2) }))), field('Note', input('note', { value: m?.note ?? '' }))], m ? 'Update' : 'Offer', (v) => send({ action: 'offer', days: chosen(v), leaves: v.leaves, returns: v.returns, seats: Number(v.seats), share: toCents(v.share), note: v.note })), m && h('div', { class: 'row' }, h('button', { onclick: skip(m.id) }, 'Not driving one day'), h('button', { onclick: guard(async () => { if (confirm('Stop offering?')) await send({ action: 'stop' }) }) }, 'Stop offering'))), h('h2', {}, 'Lifts going'), h('div', { class: 'runs' }, d.runs.map((r) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, r.area), badge(r.stage, tone[r.stage])), h('b', {}, `${r.driver}, ${r.leaves}`), h('small', {}, r.days.map((q) => `${q.name} ${q.free}`).join(' · ')), h('small', {}, `${money(r.share, d.currency)} a day`), r.note && h('small', {}, r.note), r.stage !== 'full' && h('button', { onclick: ask(r) }, 'Ask for a seat'))))))
}

const screens = {
  runs: { label: 'Lifts', async render() {
    const d = await api('/overview')
    return [head('Lifts', h('a', { href: '/?join', target: '_blank' }, 'Sign-up page')), stat('Seats shared', d.shared), h('div', { class: 'runs' }, d.runs.map((r) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, r.area), badge(r.stage, tone[r.stage])), h('b', {}, `${r.driver}, ${r.leaves} to ${r.returns}`), h('small', {}, r.days.map((q) => `${q.name} ${q.free} free`).join(' · ')))), !d.runs.length && h('p', { class: 'muted' }, 'Nobody is offering yet.'))]
  } },
  people: { label: 'Colleagues', async render(state) {
    const d = await api('/overview')
    return [head('Colleagues'), table(['Name', 'Email', 'From', 'Driving', 'Riding', ''], d.people.map((p) => tr([p.name, p.email, p.area, p.driving, p.riding, state.me.role === 'owner' ? h('button', { onclick: guard(async () => { if (confirm(`Remove ${p.name}?`)) { await api(`/people_/${p.id}/remove`, 'POST', {}); await state.show() } }) }, 'Remove') : ''])), 'Nobody yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Workplace'), form([field('Name', input('workplace', { value: s.workplace, required: true })), field('Only allow this email domain (for example yourfirm.com)', input('domain', { value: s.domain })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', { workplace: v.workplace, currency: v.currency, ...(v.domain ? { domain: v.domain } : {}) }); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Seatmate Carpool', screens, load: async () => { const s = await api('/settings'); return { title: s.workplace, ...s } } })
guard(() => (q.has('join') ? joinPage() : q.has('me') ? mePage(q.get('me')) : app.show()))()
