import { $, h, api, dialog, field, input, select, form } from '/kit.js'
import { guard, badge, bars } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const tone = { offered: 'warn', 'swap wanted': 'bad', confirmed: 'good' }
const clock = () => h('div', { class: 'dialface' }, h('i'), h('i'))
const head = (s, name) => h('div', { class: 'row between' }, h('strong', {}, `${s.date} ${s.start}–${s.end_}`), badge(name ?? s.state, tone[s.state]))

const tabs = {
  mine: { label: 'Mine', icon: '🕘', async render(state) {
    const d = await api('/roster')
    const post = (s, what, body = {}) => guard(async () => { await send(`/shifts/${s.id}/${what}`, 'POST', body); await state.show() })
    const swap = (s) => () => { const x = dialog('Ask to swap', form([field('Why', input('why', { required: true }))], 'Put it up', async (v) => { x.close(); await post(s, 'swap', v)() })) }
    return [clock(), ...d.mine.map((s) => sheet('', head(s), h('p', { class: 'muted' }, `${s.role || 'Shift'} · ${s.hours} h${s.taker_name ? ` · ${s.taker_name} offered to cover` : ''}`), h('div', { class: 'row' }, s.state === 'offered' && h('button', { class: 'primary', onclick: post(s, 'confirm') }, 'Confirm'), s.state !== 'swap wanted' && h('button', { onclick: swap(s) }, 'Ask to swap'), s.state === 'swap wanted' && h('button', { onclick: post(s, 'keep') }, 'I can do it after all')))), !d.mine.length && sheet('', h('p', {}, 'No shifts coming up.'))]
  } },
  swaps: { label: 'Swaps', icon: '🔁', async render(state) {
    const d = await api('/roster')
    const post = (s, what) => guard(async () => { await send(`/shifts/${s.id}/${what}`, 'POST', {}); await state.show() })
    const waiting = d.manager ? d.all.filter((s) => s.taker) : []
    return [waiting.length > 0 && sheet('Needs your say', waiting.map((s) => h('div', { class: 'card' }, h('p', {}, `${s.taker_name} to cover ${s.who}, ${s.date} ${s.start}`), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: post(s, 'approve') }, 'Approve'), h('button', { onclick: post(s, 'refuse') }, 'Refuse'))))), ...d.open.map((s) => sheet('', head(s, s.who), h('p', { class: 'muted' }, `${s.role || 'Shift'} · ${s.why}`), h('button', { class: 'primary', onclick: post(s, 'take') }, 'I can cover'))), !d.open.length && sheet('', h('p', { class: 'muted' }, 'Nobody is looking for cover.'))]
  } },
  team: { label: 'Team', icon: '👥', async render(state) {
    const d = await api('/roster')
    return [d.manager && sheet('Offer a shift', form([field('Who', select('person', d.people.map((p) => [p.id, p.name]), state.who ?? d.people[0].id)), field('Date', input('date', { type: 'date', value: d.today })), h('div', { class: 'row' }, field('From', input('start', { type: 'time', value: '09:00' })), field('To', input('end', { type: 'time', value: '17:00' }))), field('Role', input('role', { placeholder: 'Floor' })), field('Repeat for how many weeks', input('weeks', { type: 'number', value: 1, min: 1, max: 12 }))], 'Offer', async (v) => { state.who = v.person; await api('/shifts', 'POST', { ...v, weeks: Number(v.weeks) }); await state.show() })), bars('Hours this week', d.hours.map((x) => ({ name: x.name, value: x.hours }))), ...d.all.slice(0, 30).map((s) => sheet('', head(s), h('div', { class: 'row between' }, h('span', { class: 'muted' }, `${s.who} · ${s.role || 'Shift'}`), d.manager && h('button', { class: 'ghost', 'aria-label': 'Remove shift', onclick: guard(async () => { if (confirm('Remove this shift?')) { await api(`/shifts/${s.id}`, 'DELETE'); await state.show() } }) }, '✕'))))]
  } },
}

phone({ root: $('#root'), appName: 'Rosterpal', tabs }).show()
