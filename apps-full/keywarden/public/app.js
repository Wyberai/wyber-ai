import { $, h, api, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const root = $('#root')
const tone = { booked: '', 'key out': 'warn', returned: 'good' }
const board = () => h('div', { class: 'hooks' }, Array.from({ length: 5 }, (_, i) => h('span', { style: `--i:${i}` }, '🔑')))

async function visitorPage(token, given) {
  const d = given ?? await api('/public/viewing/' + token)
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, d.agency)), h('main', { class: 'stack' }, board(), sheet('Your viewing', h('h2', {}, d.address), h('p', { class: 'when' }, `${d.date} at ${d.time}`), h('p', {}, d.state), d.state === 'booked' && h('button', { onclick: guard(async () => { if (confirm('Cancel this viewing?')) await visitorPage(token, await api(`/public/viewing/${token}/cancel`, 'POST', {})) }) }, 'Cancel viewing')))))
}

const tabs = {
  diary: { label: 'Diary', icon: '📅', async render(state) {
    const d = await api('/desk')
    const post = (v, what, body = {}) => guard(async () => { await send(`/viewings/${v.id}/${what}`, 'POST', body); await state.show() })
    const back = (v) => () => { const x = dialog('Key back', form([field('How keen, 1 to 5', input('liked', { type: 'number', min: 1, max: 5 })), field('What they said', input('feedback'))], 'Return key', async (f) => { x.close(); await post(v, 'back', f)() })) }
    const overdue = d.viewings.filter((v) => v.overdue)
    return [board(), overdue.length > 0 && sheet('Overdue keys', overdue.map((v) => h('p', { class: 'error' }, `${v.hook} ${v.address}: with ${v.holder_name}`))), ...d.viewings.map((v) => sheet('', h('div', { class: 'row between' }, h('strong', {}, `${v.date === d.today ? 'Today' : v.date} ${v.time}`), badge(v.state, v.overdue ? 'bad' : tone[v.state])), h('p', {}, v.address), h('p', { class: 'muted' }, `${v.visitor} · ${v.agent_name} · key ${v.hook}`), h('div', { class: 'row' }, v.state === 'booked' && v.date === d.today && h('button', { class: 'primary', onclick: post(v, 'out') }, 'Take key'), v.state === 'key out' && h('button', { class: 'primary', onclick: back(v) }, 'Key back'), v.state === 'booked' && h('button', { class: 'ghost', onclick: post(v, 'cancel') }, 'Cancel')))), !d.viewings.length && sheet('', h('p', {}, 'No viewings booked.'))]
  } },
  book: { label: 'Book', icon: '➕', async render(state) {
    const d = await api('/desk')
    if (!d.homes.length) return sheet('', h('p', {}, 'Add a property on the Homes tab first.'))
    return sheet('Book a viewing', form([field('Property', select('home', d.homes.map((x) => [x.id, x.address]), d.homes[0].id)), field('Date', input('date', { type: 'date', value: d.today })), field('Time', input('time', { type: 'time', value: '10:00' })), field('Minutes', input('minutes', { type: 'number', value: 30, min: 10 })), field('Visitor', input('visitor', { required: true })), field('Visitor email', input('contact', { type: 'email', required: true })), field('Agent', select('agent', d.people.map((p) => [p.id, p.name]), d.people[0].id))], 'Book', async (v) => { await api('/viewings', 'POST', { ...v, minutes: Number(v.minutes) }); state.view = 'diary'; await state.show() }))
  } },
  homes: { label: 'Homes', icon: '🏡', async render(state) {
    const d = await api('/desk')
    return [...d.homes.map((x) => sheet(x.address, h('div', { class: 'row between' }, h('span', { class: 'tag' }, `Hook ${x.hook}`), badge(x.out ? `with ${x.out}` : 'on hook', x.out ? 'warn' : 'good')), h('p', { class: 'muted' }, `${x.viewings} viewings${x.interest ? ` · interest ${x.interest}/5` : ''}${x.note ? ' · ' + x.note : ''}`), x.feedback.map((f) => h('p', {}, `${f.date} ${f.visitor}: ${f.feedback}`)), state.me.role === 'owner' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${x.address}?`)) { await api(`/homes/${x.id}`, 'DELETE'); await state.show() } }) }, 'Remove'))), sheet('Add a property', form([field('Address', input('address', { required: true })), field('Key hook', input('hook', { required: true })), field('Owner', input('owner_name')), field('Access note', input('note'))], 'Add', async (v) => { await api('/homes', 'POST', v); await state.show() }))]
  } },
}

const token = new URLSearchParams(location.search).get('viewing')
if (token) guard(() => visitorPage(token))()
else phone({ root, appName: 'Keywarden', tabs }).show()
