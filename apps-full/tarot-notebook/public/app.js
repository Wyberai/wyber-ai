import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, badge, bars, downloadCsv } from '/ui.js'
import { phone, sheet } from '/phone.js'

const ICON = { Major: '✷', Wands: '🜂', Cups: '🜄', Swords: '🜁', Pentacles: '🜃' }
const card = (c, i) => h('div', { class: 'tarot', style: `--i:${i}` }, h('small', {}, c.position), h('span', { class: c.reversed ? 'face upside' : 'face', 'aria-hidden': 'true' }, ICON[c.suit]), h('strong', {}, c.name), c.reversed && h('small', {}, 'reversed'))
const fan = () => h('div', { class: 'fan', 'aria-hidden': 'true' }, [0, 1, 2, 3, 4].map((i) => h('i', { style: `--i:${i}` })))
const writing = (label, value) => { const t = h('textarea', { rows: 4, 'aria-label': label, placeholder: label }); t.value = value; return t }

function entry(d, today, state, open) {
  const note = writing('What does this bring up?', d.note), later = writing('Looking back now…', d.later)
  const save = guard(async () => { await api(`/draws/${d.id}`, 'POST', d.date < today ? { note: note.value, later: later.value } : { note: note.value }); await state.show() })
  return h('details', { class: 'card', open }, h('summary', {}, `${d.date} · ${d.question || d.cards[0].name} `, badge(d.stage, d.stage === 'reflected' ? 'good' : d.stage === 'pondering' ? 'warn' : '')), h('div', { class: 'spread' }, d.cards.map(card)), d.cards.map((c) => h('p', { class: 'muted' }, `${c.name}: ${c.prompt}`)), note, d.date < today && later, h('div', { class: 'row' }, h('button', { class: 'primary', onclick: save }, 'Save writing'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Delete this draw?')) { await api(`/draws/${d.id}`, 'DELETE'); await state.show() } }) }, 'Delete')))
}

const tabs = {
  draw: { label: 'Draw', icon: '🔮', async render(state) {
    const d = await api('/book')
    const latest = d.draws.find((x) => x.id === state.latest)
    return [fan(), sheet('A new draw', form([field('Spread', select('spread', [['one', 'One card'], ['three', 'Behind, now, ahead'], ['choice', 'A choice']], 'one')), field('What are you thinking about? (optional)', input('question'))], 'Shuffle and draw', async (v) => { state.latest = (await api('/draws', 'POST', v)).id; await state.show() }), h('p', { class: 'muted' }, 'A prompt for reflection, not a forecast.')), latest && entry(latest, d.today, state, true)]
  } },
  book: { label: 'Notebook', icon: '📖', async render(state) {
    const d = await api('/book')
    return [...d.draws.map((x) => entry(x, d.today, state, false)), !d.draws.length && sheet('', h('p', {}, 'Nothing drawn yet.')), h('button', { onclick: guard(async () => downloadCsv('notebook.csv', (await api('/export')).rows)) }, 'Download my notebook')]
  } },
  patterns: { label: 'Patterns', icon: '✨', async render() {
    const d = await api('/book')
    return [sheet('What keeps appearing', h('p', {}, `${d.patterns.total} draws · ${d.patterns.reversed}% reversed`)), d.patterns.suits.length > 0 && bars('Suits', d.patterns.suits), d.patterns.cards.length > 0 && bars('Repeat cards', d.patterns.cards)]
  } },
}

phone({ root: $('#root'), appName: 'Tarot Notebook', tabs }).show()
