import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, bars, money, adminCards, shell } from '/ui.js'

const root = $('#root')
const LEVELS = ['new to it', 'improver', 'club', 'strong']
const sheet = (hours, courts, cell) => h('div', { class: 'sheet', style: `--courts:${courts.length}` }, h('span', {}), courts.map((c) => h('div', { class: 'court ' + c.surface }, h('b', {}, c.name), h('small', {}, c.surface))), hours.map((hr, i) => [h('span', { class: 'hr' }, `${hr}:00`), courts.map((c) => cell(c, hr, i))]))

async function joinPage() {
  const d = await api('/public/day')
  swap(root, h('div', { class: 'page card stack' }, h('div', { class: 'ball' }), h('h1', {}, d.club), h('p', {}, 'Book a court, or join someone who needs a partner.'), form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Your level', select('level', LEVELS.map((l, i) => [i, l]), 1))], 'Get my link', async (v) => { const r = await api('/public/join', 'POST', { ...v, level: Number(v.level) }); location.search = '?me=' + r.token })))
}
async function mePage(token, date = '') {
  const me = await api(`/public/me/${token}${date ? '?date=' + date : ''}`)
  const d = me.day
  const send = async (body) => { await api('/public/me/' + token, 'POST', { ...body, date: d.date }); await mePage(token, d.date) }
  const day = input('date', { type: 'date', value: d.date, min: d.today, max: d.last })
  day.addEventListener('change', () => guard(() => mePage(token, day.value))())
  const cell = (c, hr) => { const t = d.taken.find((x) => x.court === c.id && x.hour === hr); if (!t) return h('button', { class: 'slot free', onclick: () => { const x = dialog(`${c.name}, ${hr}:00 · ${money(d.peak[hr], d.currency)}`, form([field('Looking for', select('spaces', [[0, 'nobody'], [1, '1 player'], [3, '3 players']], 0))], 'Book', async (v) => { await send({ action: 'book', court: c.id, hour: hr, spaces: Number(v.spaces) }); x.close() })) } }, money(d.peak[hr], d.currency)); if (t.open && !t.mine) return h('button', { class: 'slot open', onclick: guard(async () => { if (confirm(`Join ${t.open.host} (${t.open.level})?`)) { await send({ action: 'join', booking: t.open.id }); toast('You are in') } }) }, `join ${t.open.host}`); return h('span', { class: 'slot ' + (t.mine ? 'mine' : 'gone') }, t.mine ? 'yours' : '') }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, d.club), h('p', {}, `${me.name} · ${me.level}`), me.mine.map((b) => h('div', { class: 'card row' }, h('b', {}, `${b.date} ${b.hour}:00 ${b.court}`), h('span', {}, `${money(b.price, d.currency)} ${b.paid ? 'paid' : 'to pay'}`), b.joined.length > 0 && h('small', {}, 'with ' + b.joined.join(', ')), h('button', { onclick: guard(() => send({ action: 'cancel', booking: b.id })) }, 'Cancel'))), me.joined.map((b) => h('div', { class: 'card row' }, h('b', {}, `${b.date} ${b.hour}:00 ${b.court}`), h('span', {}, `joining ${b.host}`), h('button', { onclick: guard(() => send({ action: 'cancel', booking: b.id })) }, 'Drop out'))), field('Day', day), sheet(d.hours, d.courts, cell)))
}

const screens = {
  courts: { label: 'Courts', async render(state) {
    const d = await api('/club' + (state.date ? '?date=' + state.date : ''))
    const day = input('date', { type: 'date', value: d.date })
    day.addEventListener('change', async () => { state.date = day.value; await state.show() })
    const open = (b) => () => { const post = async (what) => { await api(`/bookings/${b.id}/${what}`, 'POST', {}); x.close(); await state.show() }; const x = dialog(b.kind === 'block' ? b.note : `${b.who}, ${b.hour}:00`, h('div', { class: 'stack' }, b.kind === 'play' && h('p', {}, `${money(b.price, d.currency)} ${b.paid ? 'paid' : 'due'}`), b.kind === 'play' && !b.paid && h('button', { class: 'primary', onclick: guard(() => post('paid')) }, 'Fee received'), h('button', { onclick: guard(async () => { if (confirm('Free this hour?')) await post('remove') }) }, 'Remove'))) }
    const block = () => { const x = dialog('Block a court', form([h('div', { class: 'row' }, field('Court', select('court', d.courts.map((c) => [c.id, c.name]), d.courts[0]?.id)), field('From', input('date', { type: 'date', value: d.date })), field('Hour', input('hour', { type: 'number', value: 18 })), field('Weeks', input('weeks', { type: 'number', value: 1 }))), field('What for', input('note', { required: true }))], 'Block', async (v) => { const r = await api('/block', 'POST', { ...v, hour: Number(v.hour), weeks: Number(v.weeks) }); x.close(); if (r.clashes.length) toast(`Already booked on ${r.clashes.join(', ')}`, 'bad'); await state.show() })) }
    return [head('Courts', day, h('button', { class: 'primary', onclick: block }, 'Block court'), h('a', { href: '/?join', target: '_blank' }, 'Player sign-up')), sheet(d.hours, d.courts, (c, hr) => { const b = d.bookings.find((x) => x.court === c.id && x.hour === hr); return b ? h('button', { class: 'slot ' + (b.kind === 'block' ? 'block' : b.spaces ? 'open' : 'mine'), onclick: open(b) }, b.kind === 'block' ? b.note : b.who) : h('span', { class: 'slot' }) })]
  } },
  use: { label: 'Use', owner: true, async render(state) {
    const [u, d] = [await api('/usage'), await api('/club')]
    return [head('Last 30 days'), h('p', {}, `${u.players} players`), bars('Hours booked per court', u.courts), table(['Court', 'Fees received'], u.courts.map((c) => tr([c.name, money(c.takings ?? 0, d.currency)])), ''), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Court', input('name', { required: true })), field('Surface', select('surface', [['hard', 'Hard'], ['clay', 'Clay'], ['grass', 'Grass'], ['carpet', 'Carpet']], 'hard')))], 'Add or update court', async (v) => { await api('/courts', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    const num = (k, label) => field(label, input(k, { type: 'number', value: s[k] }))
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Club'), form([field('Name', input('club', { value: s.club, required: true })), h('div', { class: 'row' }, num('open', 'Opens, hour'), num('close', 'Closes, hour'), num('peakFrom', 'Peak from, hour')), h('div', { class: 'row' }, num('offPeak', 'Off-peak, cents'), num('peak', 'Peak and weekends, cents'), field('Currency code', input('currency', { value: s.currency, maxlength: 3 }))), h('div', { class: 'row' }, num('ahead', 'Days ahead'), num('most', 'Courts per player'))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Courtside', screens, load: async () => { const s = await api('/settings'); return { title: s.club, ...s } } })
guard(() => (q.has('join') ? joinPage() : q.has('me') ? mePage(q.get('me')) : app.show()))()
