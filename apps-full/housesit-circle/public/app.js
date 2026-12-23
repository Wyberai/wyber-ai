import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { available: 'good', booked: 'warn', away: 'warn', asked: 'warn', agreed: 'good', running: 'good', finished: 'good' }
const house = () => h('div', { class: 'house' }, h('span', {}, '🏡'), h('i', {}, '🐾'), h('i', {}, '🐾'), h('i', {}, '🐾'))

async function joinPage() {
  const d = await api('/public/circle')
  swap(root, h('div', { class: 'page stack' }, house(), h('h1', {}, d.circle), h('p', {}, 'Your pets fed, your plants watered. Neighbours swap sits for points, never money.'), h('div', { class: 'row' }, stat('Homes', d.homes), stat('Sits done', d.finished), stat('Wanted now', d.wanted)), h('div', { class: 'card' }, h('h2', {}, `Join with ${d.welcomePoints} points`), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Street', input('street', { required: true })))], 'Join', async (v) => { const r = await api('/public/join', 'POST', v); location.search = '?home=' + r.token }))))
}
async function homePage(token, given) {
  const d = given ?? await api('/public/home/' + token)
  const send = async (body) => homePage(token, await api('/public/home/' + token, 'POST', body))
  const act = (body) => guard(() => send(body))
  const finish = (s) => () => { const x = dialog('Close the sit', form([field('A thank you for them', input('thanks'))], 'Close and give points', async (v) => { await send({ action: 'finish', sit: s.id, thanks: v.thanks }); x.close() })) }
  swap(root, h('div', { class: 'page stack' }, house(), h('p', {}, d.circle), h('h1', {}, d.name), h('div', { class: 'row' }, stat('Points', d.points), stat('Free to spend', d.free), !d.vouched && badge('Waiting for a neighbour to vouch for you', 'warn')), d.sits.map((s) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, `${s.starts} to ${s.ends}`), badge(s.state, tone[s.state])), h('b', {}, s.mine ? `Sitter: ${s.sitter ?? 'looking'}` : `Sitting for ${s.owner}`), s.care && h('p', {}, s.care), h('small', {}, `${s.points} points · keys ${s.keys}`), s.visits.map((v) => h('small', {}, `${v.date}: ${v.note}`)), s.thanks && h('p', {}, `“${s.thanks}”`), !s.mine && ['agreed', 'running'].includes(s.state) && d.today >= s.starts && d.today <= s.ends && form([field('How did today go?', input('note', { required: true }))], 'Log visit', (v) => send({ action: 'visit', sit: s.id, note: v.note })), h('div', { class: 'row' }, ['agreed', 'running', 'finished'].includes(s.state) && s.keys !== 'returned' && h('button', { onclick: act({ action: 'keys', sit: s.id }) }, s.mine ? (s.keys === 'with sitter' ? 'Keys are back' : 'I gave the keys') : 'I have the keys'), ['asked', 'agreed'].includes(s.state) && h('button', { onclick: act({ action: 'cancel', sit: s.id }) }, 'Cancel'), s.mine && ['agreed', 'running'].includes(s.state) && d.today >= s.ends && h('button', { class: 'primary', onclick: finish(s) }, 'Close the sit')))), h('div', { class: 'card' }, h('h2', {}, 'Neighbours looking for help'), table(['From', 'Until', 'Who', 'Street', 'Points', ''], d.wanted.map((w) => tr([w.starts, w.ends, w.owner, w.street, w.points, h('button', { class: 'primary', onclick: act({ action: 'offer', sit: w.id }) }, 'I will')])), 'Nobody just now.')), h('div', { class: 'card' }, h('h2', {}, 'Ask for a sit'), form([h('div', { class: 'row' }, field('From', input('starts', { type: 'date', min: d.today, required: true })), field('Until', input('ends', { type: 'date', min: d.today, required: true })))], 'Ask the circle', (v) => send({ action: 'ask', ...v }))), h('div', { class: 'card' }, h('h2', {}, 'Care sheet (only your sitter sees it)'), form([field('Pets, plants, post, anything odd', input('care', { value: d.care, required: true }))], 'Save', (v) => send({ action: 'care', care: v.care })))))
}

const screens = {
  sits: { label: 'Sits', async render() {
    const d = await api('/circle')
    return [head('Sits', h('a', { href: '/?join', target: '_blank' }, 'Public page')), table(['From', 'Until', 'Home', 'Sitter', 'Visits', 'Keys', 'State'], d.sits.map((s) => tr([s.starts, s.ends, s.owner, s.sitter ?? '', `${s.visits.length} / ${s.days}`, s.keys, badge(s.missed ? 'visit missed' : s.state, s.missed ? 'bad' : tone[s.state])])), 'No sits yet.')]
  } },
  homes: { label: 'Homes', async render(state) {
    const d = await api('/circle')
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    const give = (x) => () => { const box = dialog(`Points for ${x.name}`, form([field('Points (minus to take)', input('points', { type: 'number', required: true })), field('Why', input('why', { required: true }))], 'Apply', async (v) => { await post(`/homes/${x.id}/points`, { points: Number(v.points), why: v.why }); box.close() })) }
    return [head('Homes'), h('div', { class: 'homes' }, d.homes.map((x) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, x.name), badge(x.vouched ? x.stage : 'to vouch', x.vouched ? tone[x.stage] : 'warn')), h('small', {}, `${x.street} · ${x.email}`), h('b', {}, `${x.points} points · ${x.sits} sits done`), h('div', { class: 'row' }, h('button', { class: x.vouched ? '' : 'primary', onclick: guard(() => post(`/homes/${x.id}/vouch`, { on: !x.vouched })) }, x.vouched ? 'Withdraw' : 'Vouch'), state.me.role === 'owner' && h('button', { onclick: give(x) }, 'Points')))), !d.homes.length && h('p', { class: 'muted' }, 'No homes yet.'))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Circle'), form([field('Name', input('circle', { value: s.circle, required: true })), h('div', { class: 'row' }, field('Welcome points', input('welcomePoints', { type: 'number', value: s.welcomePoints })), field('Points per day', input('perDay', { type: 'number', value: s.perDay })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Housesit Circle', screens, load: async () => { const s = await api('/settings'); return { title: s.circle, ...s } } })
guard(() => (q.has('join') ? joinPage() : q.has('home') ? homePage(q.get('home')) : app.show()))()
