import { $, h, api, field, input, form } from '/kit.js'
import { guard, bars, stat, downloadCsv } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const faces = ['🌧', '🌥', '🌤', '☀', '🌈']
// One marble for each recent day, coloured by its mood.
const glassJar = (moods, fresh) => h('div', { class: 'jar', role: 'img', 'aria-label': `${moods.length} days in the jar` }, moods.slice(0, 40).reverse().map((m, i, a) => h('i', { class: `m${m}${fresh && i === a.length - 1 ? ' new' : ''}` })))
const line = (e, extra) => h('div', { class: 'card slip' }, h('small', { class: 'muted' }, `${e.date} ${faces[e.mood - 1]}${e.state === 'draft' ? ' · draft' : ''}`), h('p', {}, e.line), extra)

const tabs = {
  today: { label: 'Today', icon: '✒', async render(state) {
    const d = await api('/jar')
    let mood = d.todays?.mood ?? 3
    const picks = h('div', { class: 'row faces' }, faces.map((f, i) => h('button', { type: 'button', class: mood === i + 1 ? 'primary' : '', 'aria-label': `Mood ${i + 1} of 5`, onclick: (e) => { mood = i + 1; for (const b of picks.children) b.classList.toggle('primary', b === e.currentTarget) } }, f)))
    const fresh = state.fresh; state.fresh = false
    return [glassJar(d.moods, fresh), h('p', { class: 'muted centre' }, `${d.count} lines · ${d.streak} day streak`), sheet('One line for today', picks, form([field('Your line', h('textarea', { name: 'line', rows: 3, maxlength: 280, required: true }, d.todays?.line ?? '')), h('label', { class: 'row' }, input('draft', { type: 'checkbox' }), 'Keep as a draft')], 'Drop it in', async (v) => { await send('/entries', 'POST', { line: v.line, mood, draft: !!v.draft }); state.fresh = !v.draft; await state.show() })), ...d.onThisDay.map((e) => line(e, h('small', { class: 'muted' }, 'On this day')))]
  } },
  past: { label: 'Past', icon: '📖', async render(state) {
    const d = await api('/jar')
    const found = state.q ? (await api('/search?q=' + encodeURIComponent(state.q))).found : null
    return [sheet('', form([field('Search your lines', input('q', { value: state.q ?? '' }))], 'Search', async (v) => { state.q = v.q.trim(); state.shaken = null; await state.show() })), h('button', { class: 'shake', onclick: guard(async () => { state.shaken = await api('/shake'); state.q = ''; await state.show() }) }, 'Shake the jar'), state.shaken && line(state.shaken), ...(found ?? d.recent).map((e) => line(e, !found && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Delete this line?')) { await api(`/entries/${e.id}`, 'DELETE'); await state.show() } }) }, 'Delete'))), found && !found.length && sheet('', h('p', {}, 'Nothing with those words.'))]
  } },
  year: { label: 'Mood', icon: '🌈', async render() {
    const d = await api('/jar')
    return [h('div', { class: 'stats' }, stat('Lines', d.count), stat('Streak', d.streak)), bars('Average mood by month, 1 to 5', d.months), sheet('', h('p', { class: 'muted' }, 'Your lines are yours. Other people using this jar cannot read them. Whoever runs the computer it is on holds the data file.'), h('button', { onclick: guard(async () => downloadCsv('journal.csv', (await api('/export')).rows)) }, 'Download my lines'))]
  } },
}

phone({ root: $('#root'), appName: 'Journal Jar', tabs }).show()
