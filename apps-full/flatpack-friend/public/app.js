import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { booked: 'warn', done: 'good', 'needs a return': 'bad', cancelled: 'bad' }
const build_ = () => h('div', { class: 'flat' }, h('i'), h('i'), h('i'), h('i'), h('span', {}, '🔧'))
const slotButtons = (days, pick) => (days.length ? h('div', { class: 'days' }, days.map((d) => h('div', { class: 'card stack' }, h('b', {}, d.date), d.halves.map((half) => h('button', { onclick: guard(() => pick(d.date, half)) }, half))))) : h('p', {}, 'No free days just now: ring us.'))

async function quotePage() {
  const d = await api('/public/pieces')
  const boxes = d.pieces.map((p) => [p, input(p.id, { type: 'number', min: 0, max: 10, value: 0 })])
  const out = h('div', { class: 'stack' })
  const items = () => Object.fromEntries(boxes.filter(([, b]) => Number(b.value) > 0).map(([p, b]) => [p.id, Number(b.value)]))
  const choose = (chosen) => (date, half) => { const x = dialog(`${date}, ${half}`, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))), field('Address', input('address', { required: true })), field('Where did you buy it, or anything else', input('note'))], 'Book', async (v) => { const r = await api('/public/book', 'POST', { ...v, date, half, items: chosen }); x.close(); location.search = '?visit=' + r.token })) }
  const look = async () => { const chosen = items(); const r = await api('/public/openings', 'POST', { items: chosen }); out.replaceChildren(h('b', {}, `${money(r.price, d.currency)} including call-out · about ${r.minutes} minutes · ${r.people} fitter(s)`), h('p', {}, 'Pick the day it is delivered, or after.'), slotButtons(r.days, choose(chosen))) }
  swap(root, h('div', { class: 'page stack' }, build_(), h('h1', {}, d.company), h('p', {}, 'Assembly booked for delivery day.'), h('div', { class: 'pieces' }, boxes.map(([p, b]) => h('div', { class: 'card stack' }, h('b', {}, p.name), h('small', {}, `${money(p.price, d.currency)} · ${p.minutes} min${p.two ? ' · two people' : ''}`), field('How many', b)))), h('button', { class: 'primary', onclick: guard(look) }, 'Price it and see days'), out))
}
async function visitPage(token, given) {
  const v = given ?? await api('/public/visit/' + token)
  const send = async (body) => visitPage(token, await api('/public/visit/' + token, 'POST', body))
  const pick = (action) => () => { const x = dialog('Pick a time', slotButtons(v.days, async (date, half) => { await send({ action, date, half }); x.close() })) }
  swap(root, h('div', { class: 'page stack' }, build_(), h('div', { class: 'card stack' }, h('p', {}, v.company), h('h1', {}, v.ref), badge(v.state, tone[v.state]), h('b', {}, v.lines.join(', ')), h('p', {}, `${v.date}, ${v.half}, with ${v.crew.join(' and ')}`), h('p', {}, money(v.price, v.currency)), v.note && h('p', {}, `Missing from the box: ${v.note}`), h('div', { class: 'row' }, v.state === 'booked' && [h('button', { class: 'primary', onclick: pick('move') }, 'Delivery moved'), h('button', { onclick: guard(async () => { if (confirm('Cancel the visit?')) await send({ action: 'cancel' }) }) }, 'Cancel')], v.state === 'needs a return' && h('button', { class: 'primary', onclick: pick('return') }, 'Book the return')))))
}
async function fitterPage(token, given) {
  const d = given ?? await api('/public/fitter/' + token)
  const finish = (v) => () => { const x = dialog(`Finish ${v.ref}`, form([field('Anything missing or broken? Leave empty if all built', input('missing'))], 'Finish', async (b) => { await fitterPage(token, await api('/public/fitter/' + token, 'POST', { visit: v.id, missing: b.missing })); x.close(); toast('Saved') })) }
  swap(root, h('div', { class: 'page stack' }, h('p', {}, d.company), h('h1', {}, d.name), d.visits.map((v) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, `${v.date}, ${v.half}`), badge(v.state, tone[v.state])), h('b', {}, v.lines.join(', ')), h('p', {}, `${v.name}, ${v.address}`), v.with.length > 0 && h('small', {}, `With ${v.with.join(', ')}`), v.note && h('small', {}, v.note), v.state === 'booked' && v.date === d.today && h('button', { class: 'primary', onclick: finish(v) }, 'Finish'))), !d.visits.length && h('p', {}, 'Nothing booked.')))
}

const screens = {
  diary: { label: 'Diary', async render(state) {
    const d = await api('/diary')
    return [head('Diary', h('a', { href: '/?quote', target: '_blank' }, 'Booking page')), table(['Day', 'Half', 'Ref', 'Work', 'Crew', 'Customer', 'State', 'Price', ''], d.visits.map((v) => tr([v.date, v.half, v.ref, v.lines.map((l) => `${l.qty} × ${l.name}`).join(', '), [v.fitter_name, v.mate_name].filter(Boolean).join(' + '), `${v.name}, ${v.address}`, badge(v.state, tone[v.state]), money(v.price, d.currency), v.state === 'booked' && v.date < d.today ? h('button', { onclick: guard(async () => { await api(`/visits/${v.id}/done`, 'POST', {}); await state.show() }) }, 'Close off') : v.state === 'done' && !v.paid ? h('button', { onclick: guard(async () => { await api(`/visits/${v.id}/paid`, 'POST', {}); await state.show() }) }, 'Paid') : ''])), 'Nothing booked.')]
  } },
  team: { label: 'Fitters and items', owner: true, async render(state) {
    const d = await api('/diary')
    return [head('Fitters and items'), table(['Fitter', 'Skills', 'Days (0 is Sunday)', 'Days off', 'Their page'], d.fitters.map((f) => tr([f.name, f.skills, f.days, f.away, h('a', { href: '/?fitter=' + f.token, target: '_blank' }, 'Open')])), 'No fitters.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Skills', input('skills', { value: 'general' })), field('Working days', input('days', { value: '1,2,3,4,5' })), field('Days off (dates)', input('away')))], 'Add or update fitter', async (v) => { const r = await api('/fitters', 'POST', v); await state.show(); if (r.clashes.length) toast(`Move these: ${r.clashes.map((c) => `${c.ref} on ${c.date}`).join(', ')}`, 'bad') })), table(['Item', 'Minutes', 'Price', 'Skill', 'People'], d.pieces.map((p) => tr([p.name, p.minutes, money(p.price, d.currency), p.skill, p.two ? 2 : 1])), 'No items.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Item', input('name', { required: true })), field('Minutes', input('minutes', { type: 'number', value: 45 })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Skill', input('skill', { value: 'general' })), h('label', { class: 'row' }, input('two', { type: 'checkbox' }), 'Needs two'))], 'Add or update item', async (v) => { await api('/pieces', 'POST', { ...v, minutes: Number(v.minutes), price: toCents(v.price), two: !!v.two }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: s.company, required: true })), h('div', { class: 'row' }, field('Call-out, cents', input('callOut', { type: 'number', value: s.callOut })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Flatpack Friend', screens, load: async () => { const s = await api('/settings'); return { title: s.company, ...s } } })
guard(() => (q.has('quote') ? quotePage() : q.has('visit') ? visitPage(q.get('visit')) : q.has('fitter') ? fitterPage(q.get('fitter')) : app.show()))()
