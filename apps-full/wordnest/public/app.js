import { $, h, api, toast, field, input, form, swap } from '/kit.js'
import { guard, badge, stat } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const tone = { new: 'warn', practising: '', learned: 'good' }

const tabs = {
  learn: { label: 'Learn', icon: '🪺', async render(state) {
    const d = await api('/overview')
    if (!d.queue.length) return [h('div', { class: 'nest' }, '🪺'), sheet('', h('h2', {}, d.words.length ? 'All done for today' : 'Your nest is empty'), h('p', { class: 'muted' }, d.words.length ? 'Words come back when they are due.' : 'Add words on the Add tab.'))]
    const w = d.queue[0]
    const answer = (right) => guard(async () => { await send(`/words/${w.id}/answer`, 'POST', { right }); await state.show() })
    const back = h('div', { class: 'back', hidden: true }, h('p', { class: 'meaning' }, w.meaning), w.example && h('p', { class: 'muted' }, w.example), h('div', { class: 'row' }, h('button', { onclick: answer(false) }, 'Not yet'), h('button', { class: 'primary', onclick: answer(true) }, 'I knew it')))
    const show = h('button', { class: 'primary', onclick: () => { back.hidden = false; show.hidden = true; card.classList.add('turned') } }, 'Show the meaning')
    const card = h('div', { class: 'card flash' }, h('div', { class: 'row between' }, h('span', { class: 'muted' }, w.list), badge(w.stage, tone[w.stage])), h('p', { class: 'word' }, w.word), show, back)
    return [h('p', { class: 'muted' }, `${d.queue.length} to go today`), card]
  } },
  words: { label: 'Words', icon: '📚', async render(state) {
    const d = await api('/overview')
    return [h('div', { class: 'stats' }, stat('New', d.stats.new), stat('Practising', d.stats.practising), stat('Learned', d.stats.learned), stat('Right', `${d.stats.accuracy}%`), stat('Days in a row', d.stats.streak)), ...d.words.map((w) => sheet('', h('div', { class: 'row between' }, h('strong', {}, w.word), badge(w.stage, tone[w.stage])), h('div', { class: 'row between' }, h('span', { class: 'muted' }, w.meaning), h('button', { class: 'ghost', 'aria-label': `Delete ${w.word}`, onclick: guard(async () => { await api(`/words/${w.id}`, 'DELETE'); await state.show() }) }, '✕'))))]
  } },
  add: { label: 'Add', icon: '＋', async render(state) {
    const lines = h('textarea', { name: 'lines', rows: 8, required: true, placeholder: 'word = meaning = example' })
    return sheet('Add words', form([field('List', input('list', { value: 'My words', required: true })), field('One per line: word = meaning', lines)], 'Add them', async (v) => { const words = v.lines.split('\n').map((l) => l.split('=').map((s) => s.trim())).filter((p) => p[0] && p[1]).map(([word, meaning, example]) => ({ word, meaning, example })); if (!words.length) throw new Error('Write each line as word = meaning'); const r = await api('/words', 'POST', { list: v.list, words }); toast(`${r.added} added`); state.view = 'learn'; await state.show() }))
  } },
}

phone({ root: $('#root'), appName: 'Wordnest', tabs }).show()
