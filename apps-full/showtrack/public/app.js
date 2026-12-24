import { $, h, api, dialog, field, input, form } from '/kit.js'
import { guard, badge, stat } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const tone = { queued: '', watching: 'warn', watched: 'good' }
const reel = () => h('div', { class: 'screen' }, h('span', {}, '▶'))
const ep = (n) => `S${n.season} E${n.episode}`

function card(s, state, d) {
  const post = (path, body) => guard(async () => { await send(`/shows/${s.id}/${path}`, 'POST', body); await state.show() })
  const more = () => { const x = dialog(s.title, h('div', {}, form([field('Score, 1 to 10', input('score', { type: 'number', min: 1, max: 10, value: s.score ?? 8 }))], 'Save score', async (v) => { x.close(); await post('score', v)() }), form([field('Next season starts', input('date', { type: 'date', required: true }))], 'Remind me', async (v) => { x.close(); await post('season', v)() }), form([field('A new season is out, with this many episodes', input('episodes', { type: 'number', min: 1, required: true }))], 'Add season', async (v) => { x.close(); await post('season', v)() }), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${s.title}?`)) { x.close(); await api(`/shows/${s.id}`, 'DELETE'); await state.show() } }) }, 'Remove series'))) }
  return sheet('', h('div', { class: 'row between' }, h('h2', {}, s.title), badge(s.stage, tone[s.stage])), h('p', { class: 'muted' }, [s.where_, s.with_ && `with ${s.with_}`, s.score && `${s.score}/10`].filter(Boolean).join(' · ')), h('div', { class: 'bar' }, h('i', { style: `width:${(s.seen / s.total) * 100}%` })), h('p', {}, s.next ? `Next: ${ep(s.next)} · ${s.left} left` : 'All caught up'), s.next_date && h('p', { class: s.arrived ? 'error' : 'muted' }, s.arrived ? 'The new season is out. Add its episodes.' : `New season ${s.next_date}`), h('div', { class: 'row' }, s.next && h('button', { class: 'primary', onclick: post('watch', { n: 1 }) }, `Watched ${ep(s.next)}`), s.seen > 0 && h('button', { onclick: post('watch', { n: -1 }) }, 'Undo'), h('button', { class: 'ghost', onclick: more }, 'More')))
}

const tabs = {
  now: { label: 'Now', icon: '📺', async render(state) {
    const d = await api('/shows')
    const list = d.shows.filter((s) => s.stage === 'watching' || s.arrived)
    return [reel(), h('div', { class: 'stats' }, stat('Watching', list.length), stat('Episodes this week', d.week)), ...list.map((s) => card(s, state, d)), !list.length && sheet('', h('p', {}, 'Nothing on the go. Start one from the queue.'))]
  } },
  queue: { label: 'Queue', icon: '🎬', async render(state) {
    const d = await api('/shows')
    return [sheet('Add a series', form([field('Title', input('title', { required: true })), field('Episodes per season', input('seasons', { required: true, placeholder: '10, 8, 8' })), field('Where', input('where_')), field('With whom', input('with_'))], 'Add', async (v) => { await api('/shows', 'POST', v); await state.show() })), ...d.shows.filter((s) => s.stage === 'queued').map((s) => card(s, state, d))]
  } },
  done: { label: 'Done', icon: '✅', async render(state) {
    const d = await api('/shows')
    const list = d.shows.filter((s) => s.stage === 'watched').sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    return list.length ? list.map((s) => card(s, state, d)) : [sheet('', h('p', {}, 'Finished series land here.'))]
  } },
}

phone({ root: $('#root'), appName: 'Showtrack', tabs }).show()
