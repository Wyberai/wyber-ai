import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, sheet } from '/phone.js'

const root = $('#root')
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const lamp = () => h('div', { class: 'glow' }, h('i'), h('span'))
const when = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })
const card = (g, ...extra) => sheet('', h('div', { class: 'row between' }, h('strong', {}, g.name), g.cancelled ? badge('cancelled', 'bad') : badge(g.stage, g.stage === 'today' ? 'warn' : '')), h('p', { class: 'time' }, `${g.time}`), h('p', { class: 'muted' }, `${when(g.date)} · ${g.place}`), g.why && h('p', { class: 'muted' }, g.why), g.note && h('p', {}, g.note), ...extra)
const board = (notices) => notices.length > 0 && sheet('Notices', notices.map((n) => h('p', {}, `${n.body}`, h('small', { class: 'muted' }, ` ${n.who}, ${n.date}`))))

async function memberPage(token, given) {
  const d = given ?? await api('/public/member/' + token)
  const say = (g, body) => guard(async () => memberPage(token, await api('/public/member/' + token, 'POST', { gathering: g.id, date: g.date, ...body })))
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, d.circle)), h('main', { class: 'stack' }, lamp(), board(d.notices), ...d.upcoming.map((g) => card(g, h('p', { class: 'muted' }, `${g.count} coming`), !g.cancelled && g.stage !== 'attended' && h('div', { class: 'row' }, g.mine === null ? [h('button', { class: 'primary', onclick: say(g, {}) }, 'I’m coming'), h('button', { onclick: say(g, { guests: 1 }) }, 'With a guest')] : h('button', { onclick: say(g, { coming: false }) }, 'Can’t make it')))), !d.upcoming.length && sheet('', h('p', {}, 'Nothing set for the coming week.')), h('button', { class: 'ghost', onclick: guard(() => memberPage(token)) }, 'Refresh'))))
}

function joinPage() {
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, 'Prayer Times Circle')), h('main', { class: 'stack' }, lamp(), sheet('Join the circle', form([field('Your name', input('name', { required: true }))], 'Get my link', async (v) => { const r = await api('/public/join', 'POST', v); location.href = `/?m=${r.token}` }), h('p', { class: 'muted' }, 'Save the next page to your home screen.')))))
}

const tabs = {
  week: { label: 'Week', icon: '🕯', async render(state) {
    const d = await api('/circle')
    const change = (g, body) => guard(async () => { await api(`/gatherings/${g.id}/change`, 'POST', { date: g.date, ...body }); await state.show() })
    return [lamp(), ...d.upcoming.map((g) => card(g, h('p', { class: 'muted' }, g.names.length ? `${g.count} coming: ${g.names.join(', ')}` : 'No replies yet'), h('div', { class: 'row' }, h('button', { onclick: () => { const time = prompt('New time, HH:MM', g.time); if (time) change(g, { time, why: prompt('Why? (optional)') ?? '' })() } }, 'Move'), g.cancelled ? h('button', { onclick: change(g, { clear: true }) }, 'Restore') : h('button', { class: 'ghost', onclick: () => { const why = prompt('Why is it cancelled?'); if (why !== null) change(g, { cancel: true, why })() } }, 'Cancel it')))), !d.upcoming.length && sheet('', h('p', {}, 'Add your gathering times on the Times tab.')), sheet('', h('a', { href: '/?join', target: '_blank' }, 'Member sign-up page'))]
  } },
  times: { label: 'Times', icon: '🕰', async render(state) {
    const d = await api('/circle')
    return [sheet('Add a weekly gathering', form([field('Name', input('name', { required: true, placeholder: 'Evening prayer' })), h('div', { class: 'row' }, field('Day', select('weekday', DAYS.map((n, i) => [String(i), n]), '0')), field('Time', input('time', { type: 'time', required: true }))), field('Place', input('place', { required: true })), field('Note', input('note'))], 'Add', async (v) => { await api('/gatherings', 'POST', { ...v, weekday: Number(v.weekday) }); await state.show() })), ...d.gatherings.map((g) => h('div', { class: 'card row between' }, h('span', {}, `${DAYS[g.weekday]} ${g.time} · ${g.name}`), h('button', { class: 'ghost', 'aria-label': `Remove ${g.name}`, onclick: guard(async () => { if (confirm(`Remove ${g.name}?`)) { await api(`/gatherings/${g.id}`, 'DELETE'); await state.show() } }) }, '✕')))]
  } },
  notices: { label: 'Notices', icon: '📣', async render(state) {
    const d = await api('/circle')
    return [sheet('Tell everyone', form([field('Notice', input('body', { required: true }))], 'Post', async (v) => { await api('/notices', 'POST', v); await state.show() })), board(d.notices), sheet(`${d.members.length} members`, d.members.map((m) => h('div', { class: 'row between' }, m.name, state.me.role === 'owner' && h('button', { class: 'ghost', 'aria-label': `Remove ${m.name}`, onclick: guard(async () => { if (confirm(`Remove ${m.name}?`)) { await api(`/members/${m.id}`, 'DELETE'); await state.show() } }) }, '✕'))))]
  } },
}

const q = new URLSearchParams(location.search)
if (q.has('m')) guard(() => memberPage(q.get('m')))()
else if (q.has('join')) joinPage()
else phone({ root, appName: 'Prayer Times Circle', tabs }).show()
