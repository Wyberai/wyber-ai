import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { open: 'good', filling: 'warn', full: 'bad', proposed: 'warn', done: '', 'called off': 'bad' }
const seats = (n, places) => h('div', { class: 'chairs', title: `${n} of ${places}` }, Array.from({ length: Math.min(places, 20) }, (_, i) => h('i', { class: i < n ? 'sat' : '', style: `--i:${i}` })))
const card = (w, i, ...more) => h('article', { class: 'poster stack', style: `--i:${i};--h:${(i * 67 + 14) % 360}` }, h('small', {}, `${w.date} · ${w.time} · ${w.place}`), h('h2', {}, w.title), h('p', {}, w.about), w.bring && h('small', {}, `Bring: ${w.bring}`), h('small', {}, `with ${w.host ?? w.host_name}`), seats(w.going, w.places), badge(w.stage, tone[w.stage]), ...more)
const ticks = (roster, send) => form(roster.filter((r) => r.state === 'going').map((r) => h('label', { class: 'row' }, h('input', { type: 'checkbox', name: r.id, checked: true }), r.name)), 'Record who came', async (v) => send(Object.keys(v).filter((k) => v[k])))

async function nightsPage() {
  const d = await api('/public/nights')
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, d.circle), h('p', {}, 'Teach an evening, earn a seat at another. No money.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Join', async (v) => { const r = await api('/public/join', 'POST', v); location.search = '?me=' + r.token })), h('div', { class: 'wallboard' }, d.nights.map((w, i) => card(w, i)), !d.nights.length && h('p', {}, 'Be the first to offer an evening.'))))
}
async function mePage(token, given) {
  const d = given ?? await api('/public/me/' + token)
  const send = async (body) => mePage(token, await api('/public/me/' + token, 'POST', body))
  const propose = () => { const x = dialog('Offer an evening', form([field('What will you teach?', input('title', { required: true })), field('What happens?', input('about', { required: true })), h('div', { class: 'row' }, field('Where', input('place', { required: true })), field('Bring', input('bring'))), h('div', { class: 'row' }, field('Date', input('date', { type: 'date', min: d.today, required: true })), field('Time', input('time', { type: 'time', value: '19:00' })), field('Places', input('places', { type: 'number', value: 8 })))], 'Send for approval', async (v) => { await send({ action: 'propose', ...v, places: Number(v.places) }); x.close() })) }
  swap(root, h('div', { class: 'page stack' }, h('p', {}, d.circle), h('h1', {}, d.name), h('div', { class: 'row' }, h('b', { class: 'coins' }, `${d.credits} credit${d.credits === 1 ? '' : 's'}`), h('small', {}, `${d.free} free to use`), h('button', { class: 'primary', onclick: propose }, 'Offer an evening')), h('div', { class: 'wallboard' }, d.nights.map((w, i) => card(w, i, w.mine ? [badge(w.mine, 'good'), h('button', { onclick: guard(() => send({ action: 'leave', workshop: w.id })) }, 'Give up place')] : h('button', { class: 'primary', onclick: guard(() => send({ action: 'book', workshop: w.id })) }, w.stage === 'full' ? 'Waiting list' : 'Take a seat')))), d.teaching.map((w) => h('div', { class: 'card stack' }, h('b', {}, `You teach: ${w.title}, ${w.date}`), badge(w.state, tone[w.state]), h('small', {}, w.roster.map((r) => r.name).join(', ')), w.state === 'on' && w.date <= d.today && ticks(w.roster, (present) => send({ action: 'attendance', workshop: w.id, present })), w.state === 'on' && h('button', { onclick: guard(async () => { if (confirm('Call it off?')) await send({ action: 'call off', workshop: w.id }) }) }, 'Call off'))), table(['When', 'Credits', 'For'], d.history.map((l) => tr([l.at, l.delta > 0 ? `+${l.delta}` : l.delta, l.why])), '')))
}

const screens = {
  evenings: { label: 'Evenings', async render(state) {
    const d = await api('/circle')
    const post = async (w, what, body = {}) => { await api(`/workshops/${w.id}/${what}`, 'POST', body); await state.show() }
    const mark = (w) => () => { const x = dialog(w.title, ticks(w.roster, async (present) => { await post(w, 'attendance', { present }); x.close() })) }
    return [head('Evenings', h('a', { href: '/?nights', target: '_blank' }, 'Public page')), table(['Date', 'Evening', 'Host', 'Seats', 'State', ''], d.workshops.map((w) => tr([w.date, w.title, w.host_name, `${w.going}/${w.places}${w.waiting ? ` +${w.waiting}` : ''}`, badge(w.stage, tone[w.stage]), h('div', { class: 'row' }, w.state === 'proposed' && h('button', { class: 'primary', onclick: guard(() => post(w, 'approve')) }, 'Approve'), w.state === 'on' && w.date <= d.today && h('button', { class: 'primary', onclick: mark(w) }, 'Attendance'), ['proposed', 'on'].includes(w.state) && h('button', { onclick: guard(() => post(w, 'calloff')) }, 'Call off'))])), 'Nothing offered yet.')]
  } },
  members: { label: 'Members', async render(state) {
    const d = await api('/circle')
    return [head('Members'), table(['Name', 'Email', 'Joined', 'Credits', ''], d.members.map((m) => tr([m.name, m.email, m.joined, m.balance, state.me.role === 'owner' ? h('button', { onclick: guard(async () => { const delta = Number(prompt('Credits to add or take away')); const why = delta && prompt('Why?'); if (why) { await api(`/members/${m.id}/credit`, 'POST', { delta, why }); await state.show() } }) }, 'Adjust') : ''])), 'No members yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Circle'), form([field('Name', input('circle', { value: s.circle, required: true })), field('Welcome credits', input('welcome', { type: 'number', value: s.welcome }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Skillswap', screens, load: async () => { const s = await api('/settings'); return { title: s.circle, ...s } } })
guard(() => (q.has('nights') ? nightsPage() : q.has('me') ? mePage(q.get('me')) : app.show()))()
