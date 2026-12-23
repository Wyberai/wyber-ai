import { $, h, api, field, input, form, swap } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, sheet } from '/phone.js'

const root = $('#root')
const people = () => h('div', { class: 'queue' }, ['🧍', '🧍', '🧍', '🧍', '🧍'].map((p, i) => h('span', { style: `--i:${i}` }, p)))
const shell = (title, ...content) => swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, title)), h('main', { class: 'stack' }, ...content)))

async function joinPage() {
  const d = await api('/public/lines')
  shell(d.place, people(), h('h1', {}, 'Take a number'), d.lines.map((l) => sheet(l.name, h('p', { class: 'muted' }, `${l.waiting} waiting · about ${l.wait} min`), form([field('Your name (optional)', input('name'))], 'Join', async (v) => { const r = await api('/public/join', 'POST', { line: l.id, name: v.name }); location.search = '?ticket=' + r.token }))), !d.lines.length && sheet('', h('p', {}, 'No queue is open just now.')))
}
let timer
async function ticketPage(token) {
  const d = await api('/public/ticket/' + token)
  const words = { waiting: `${d.ahead} ahead · about ${d.wait} min`, called: `It is you. Go to ${d.desk || 'the desk'}.`, served: 'All done. Thank you.', gone: 'We called and missed you. Ask at the desk.', left: 'You left the queue.' }
  shell(d.place, h('div', { class: 'stub ' + d.state }, h('span', {}, d.line), h('strong', {}, d.code)), sheet('', h('p', { class: 'say' }, words[d.state]), d.now !== null && h('p', { class: 'muted' }, `Last called: ${d.now}`), d.state === 'waiting' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Leave the queue?')) { await api(`/public/ticket/${token}/leave`, 'POST', {}); await ticketPage(token) } }) }, 'Leave the queue')))
  clearTimeout(timer)
  if (['waiting', 'called'].includes(d.state)) timer = setTimeout(guard(() => ticketPage(token)), 10000)
}

const tabs = {
  desk: { label: 'Desk', icon: '🛎', async render(state) {
    const d = await api('/queues')
    const post = (path, body = {}) => guard(async () => { await api(path, 'POST', body); await state.show() })
    return d.lines.map((l) => sheet('', h('div', { class: 'row between' }, h('h2', {}, l.name), badge(l.open ? 'open' : 'closed', l.open ? 'good' : 'warn')), h('p', { class: 'muted' }, `${l.waiting.length} waiting · ${l.pace} min each · ${l.served} served · ${l.noShows} no-shows`), h('button', { class: 'primary big', disabled: !l.waiting.length, onclick: post(`/lines_/${l.id}/next`, { desk: state.desk ?? '' }) }, 'Call next'), l.called.map((t) => h('div', { class: 'card' }, h('strong', {}, `${t.code} ${t.name}`), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: post(`/tickets/${t.id}/served`) }, 'Served'), h('button', { onclick: post(`/tickets/${t.id}/gone`) }, 'No show'), h('button', { class: 'ghost', onclick: post(`/tickets/${t.id}/back`) }, 'Put back')))), l.waiting.slice(0, 8).map((t) => h('p', { class: 'muted' }, `${t.code} ${t.name} · ${t.minutes} min`)), form([field('Walk-in without a phone', input('name', { placeholder: 'Name' }))], 'Add', async (v) => { await api(`/lines_/${l.id}/walkin`, 'POST', v); await state.show() }), h('button', { class: 'ghost', onclick: post(`/lines_/${l.id}/open`) }, l.open ? 'Close queue' : 'Open queue')))
  } },
  setup: { label: 'Setup', icon: '🛠', async render(state) {
    const d = await api('/queues')
    return [sheet('Visitors join at', h('input', { value: `${location.origin}/?join`, readonly: true, onfocus: (e) => e.target.select(), 'aria-label': 'Join link' })), sheet('This desk', form([field('Called to', input('desk', { value: state.desk ?? '', placeholder: 'Window 2' }))], 'Remember', async (v) => { state.desk = v.desk; state.view = 'desk'; await state.show() })), state.me.role === 'owner' && sheet('Add or change a queue', form([field('Name', input('name', { required: true })), field('Ticket letter', input('letter', { required: true, maxlength: 1 })), field('Minutes each, until measured', input('minutes', { type: 'number', value: 5, min: 1 }))], 'Save queue', async (v) => { await api('/lines_', 'POST', { ...v, minutes: Number(v.minutes) }); await state.show() })), state.me.role === 'owner' && sheet('Place name', form([field('Name', input('place', { value: d.place, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }))]
  } },
}

const q = new URLSearchParams(location.search)
if (q.has('join')) guard(joinPage)()
else if (q.has('ticket')) guard(() => ticketPage(q.get('ticket')))()
else phone({ root, appName: 'Queuebuddy', tabs }).show()
