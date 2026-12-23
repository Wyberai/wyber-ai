import { $, h, api, dialog, field, input, form } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const tone = { planned: '', started: 'warn', completed: 'good' }
const whistle = () => h('div', { class: 'track' }, h('span', {}, '🏃'))

const tabs = {
  next: { label: 'Next', icon: '🏃', async render(state) {
    const d = await api('/plan')
    const post = (s, a, body = {}) => guard(async () => { await send(`/sessions_/${s.id}/${a}`, 'POST', body); await state.show() })
    const finish = (s) => () => { const x = dialog('How was it?', form([field('How hard, 1 easy to 10 flat out', input('effort', { type: 'number', value: 5, min: 1, max: 10 })), field('Minutes it took', input('took', { type: 'number', value: s.minutes })), field('Note for the coach', input('note'))], 'Done', async (v) => { await send(`/sessions_/${s.id}/finish`, 'POST', { effort: Number(v.effort), took: Number(v.took), note: v.note }); x.close(); await state.show() })) }
    return [whistle(), ...d.mine.map((s) => sheet('', h('div', { class: 'row between' }, h('h2', {}, s.title), badge(s.missed ? 'missed' : s.state, s.missed ? 'bad' : tone[s.state])), h('p', { class: 'muted' }, `${s.date} · ${s.minutes} min`), h('ul', { class: 'parts' }, s.parts.map((p, i) => h('li', {}, h('button', { class: s.ticked.includes(i) ? 'on' : '', disabled: s.state !== 'started', onclick: post(s, 'part', { part: i }) }, (s.ticked.includes(i) ? '✓ ' : '') + p)))), s.state === 'planned' && s.date <= d.today && h('button', { class: 'primary', onclick: post(s, 'start') }, 'Start session'), s.state === 'started' && h('button', { class: 'primary', onclick: finish(s) }, 'Finish'))), !d.mine.length && sheet('', h('p', {}, 'Nothing planned yet.'))]
  } },
  log: { label: 'Log', icon: '📓', async render() {
    const d = await api('/plan')
    return [sheet('', h('p', {}, `Load this week ${d.me.week}, usual ${d.me.usual}`), d.me.jump && h('p', { class: 'error' }, 'A big jump on your usual. Tell your coach how you feel.')), ...d.done.map((s) => sheet(`${s.date} ${s.title}`, h('p', { class: 'muted' }, `${s.took} min, effort ${s.effort}`), s.note && h('p', {}, s.note), s.reply && h('p', { class: 'reply' }, `Coach: ${s.reply}`)))]
  } },
  squad: { label: 'Squad', icon: '📣', async render(state) {
    const d = await api('/plan')
    if (!d.coach) return sheet('', h('p', {}, 'This is the coach’s view.'))
    const reply = (s) => () => { const x = dialog(`Reply to ${s.athlete_name}`, form([field('Reply', input('reply', { required: true, value: s.reply }))], 'Send', async (v) => { await api(`/sessions_/${s.id}/reply`, 'POST', v); x.close(); await state.show() })) }
    return [sheet('Write a session', form([field('Title', input('title', { required: true })), field('Date', input('date', { type: 'date', value: d.today })), field('Minutes', input('minutes', { type: 'number', value: 45 })), field('Parts, separated by commas', input('parts', { required: true })), h('div', { class: 'row' }, d.athletes.map((a) => h('label', { class: 'row' }, input('a_' + a.id, { type: 'checkbox', checked: a.role !== 'owner' }), a.name)))], 'Send it', async (v) => { await api('/sessions_', 'POST', { title: v.title, date: v.date, minutes: Number(v.minutes), parts: v.parts.split(',').map((s) => s.trim()).filter(Boolean), athletes: d.athletes.filter((a) => v['a_' + a.id]).map((a) => a.id) }); await state.show() })), sheet('Squad', d.squad.map((p) => h('div', { class: 'row between' }, h('span', {}, p.name), h('span', { class: p.jump ? 'error' : 'muted' }, `${p.week} load${p.jump ? ' ▲' : ''}${p.kept === null ? '' : ` · ${p.kept}% kept`}`)))), d.notes.length > 0 && sheet('Notes back', d.notes.map((s) => h('div', { class: 'stack' }, h('p', {}, `${s.athlete_name}, ${s.title}: ${s.note}`), h('button', { onclick: reply(s) }, s.reply ? 'Change reply' : 'Reply')))), sheet('Coming up', d.upcoming.map((s) => h('div', { class: 'row between' }, h('span', { class: 'muted' }, `${s.date} ${s.athlete_name}: ${s.title}`), h('button', { class: 'ghost', 'aria-label': 'Remove', onclick: guard(async () => { await api(`/sessions_/${s.id}`, 'DELETE'); await state.show() }) }, '✕'))))]
  } },
}

phone({ root: $('#root'), appName: 'Coachcue', tabs }).show()
