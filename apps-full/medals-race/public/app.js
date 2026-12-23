import { $, h, api, field, input, select, form } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const km = (m) => `${(m / 1000).toFixed(1)} km`
const clock = (s) => [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].filter((x, i) => x || i).map((x, i) => (i ? String(x).padStart(2, '0') : x)).join(':')
const seconds = (v) => String(v).split(':').reduce((t, x) => t * 60 + Number(x), 0)
const track = () => h('div', { class: 'track' }, h('span', {}, '🏃'), h('b', {}, '🏅'))

const tabs = {
  race: { label: 'Race', icon: '🏁', async render(state) {
    const d = await api('/training')
    const r = d.race
    if (!r) return [track(), sheet('What are you training for?', form([field('Race', input('name', { required: true })), field('Date', input('date', { type: 'date', required: true })), field('Distance', select('metres', [['5000', '5 km'], ['10000', '10 km'], ['21097', 'Half marathon'], ['42195', 'Marathon']], '10000')), field('What you run in a week now, km', input('base', { type: 'number', value: 8, min: 1 }))], 'Make my plan', async (v) => { await api('/races', 'POST', { name: v.name, date: v.date, metres: Number(v.metres), base: Math.round(Number(v.base) * 1000) }); await state.show() })), ...d.medals.map((m) => sheet(`🏅 ${m.name}`, h('p', {}, `${km(m.metres)} in ${clock(m.finish)} · ${m.date}`)))]
    const w = r.weeks.find((x) => x.stage === 'underway')
    return [track(), h('h2', {}, r.name), h('p', { class: 'muted' }, `${r.days > 0 ? `${r.days} days to go` : 'Race day has arrived'}${r.estimate ? ` · on today’s form about ${clock(r.estimate)}` : ''}`), w && ring(Math.min(w.done, w.target), w.target, `of ${km(w.target)} this week`), w && h('p', {}, `This is ${w.kind === 'easy' ? 'an easier' : w.kind === 'build' ? 'a building' : `the ${w.kind}`} week. Long run about ${km(w.long)}.`), r.days <= 0 && sheet('How did it go?', form([field('Finish time (h:mm:ss)', input('time', { required: true }))], 'Collect the medal', async (v) => { await api(`/races/${r.id}/finish`, 'POST', { seconds: seconds(v.time) }); await state.show() })), ...r.weeks.map((x) => h('div', { class: `card row between week ${x.stage}` }, h('span', {}, `${x.monday.slice(5)} · ${x.kind}`), h('span', { class: 'row' }, h('small', {}, `${km(x.done)} / ${km(x.target)}`), x.stage === 'completed' && badge(x.hit ? 'hit' : 'short', x.hit ? 'good' : 'warn')))), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Drop ${r.name} and its plan?`)) { await api(`/races/${r.id}`, 'DELETE'); await state.show() } }) }, 'Drop this race')]
  } },
  log: { label: 'Runs', icon: '👟', async render(state) {
    const d = await api('/training')
    return [sheet('Log a run', form([h('div', { class: 'row' }, field('Kilometres', input('km', { type: 'number', step: '0.01', required: true })), field('Time (mm:ss)', input('time', { required: true, placeholder: '28:30' }))), field('Date', input('date', { type: 'date', value: d.today, max: d.today })), field('How it felt', input('note'))], 'Save run', async (v) => { await send('/runs', 'POST', { metres: Math.round(Number(v.km) * 1000), seconds: seconds(v.time), date: v.date, note: v.note }); await state.show() })), ...d.runs.map((x) => h('div', { class: 'card row between' }, h('span', {}, `${x.date} · ${km(x.metres)} · ${clock(x.seconds)}`, h('small', { class: 'muted' }, ` ${clock(Math.round(x.seconds / (x.metres / 1000)))} /km`)), h('button', { class: 'ghost', 'aria-label': 'Delete run', onclick: guard(async () => { await api(`/runs/${x.id}`, 'DELETE'); await state.show() }) }, '✕')))]
  } },
}

phone({ root: $('#root'), appName: 'Medals Race', tabs }).show()
