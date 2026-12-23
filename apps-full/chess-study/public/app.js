import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, badge, bars, downloadCsv } from '/ui.js'
import { phone, sheet } from '/phone.js'

const knight = () => h('div', { class: 'board', 'aria-hidden': 'true' }, Array.from({ length: 32 }, () => h('i')), h('span', {}, '♞'))
const numbered = (moves) => moves.map((m, i) => (i % 2 ? m : `${i / 2 + 1}. ${m}`)).join(' ')

function drill(line, state) {
  const mine = line.side === 'white' ? 0 : 1
  const answers = []
  let at = 0
  const main = document.querySelector('main')
  const finish = guard(async () => { const r = await api(`/lines/${line.id}/review`, 'POST', { answers }); swap(main, sheet(r.clean ? 'Clean run' : 'Not quite', !r.clean && r.wrong.map((w) => h('p', {}, `You said ${w.said || 'nothing'}, the line plays ${w.move}`)), h('p', {}, numbered(line.moves)), h('p', { class: 'muted' }, `Comes back ${r.next}`), h('button', { class: 'primary', onclick: () => state.show() }, 'Next'))) })
  const step = () => {
    while (at < line.moves.length && at % 2 !== mine) at++
    if (at >= line.moves.length) return finish()
    const said = input('move', { placeholder: 'Your move', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, required: true, 'aria-label': 'Your move' })
    swap(main, knight(), sheet(line.name, h('p', {}, at ? numbered(line.moves.slice(0, at)) : 'You move first.'), form([said], 'Play it', async (v) => { answers.push(v.move); at++; step() }), h('button', { class: 'ghost', onclick: () => { answers.push(''); at++; step() } }, 'I don’t know')))
    said.focus()
  }
  step()
}

const tabs = {
  drill: { label: 'Drill', icon: '♞', async render(state) {
    const d = await api('/study')
    const due = d.lines.filter((l) => l.isDue)
    return [knight(), h('h2', {}, due.length ? `${due.length} to drill` : 'All caught up'), ...due.map((l) => sheet('', h('div', { class: 'row between' }, h('strong', {}, l.name), badge(l.stage, l.stage === 'known' ? 'good' : '')), h('p', { class: 'muted' }, `You play ${l.side} · ${l.moves.length} moves`), h('button', { class: 'primary', onclick: () => drill(l, state) }, 'Drill it'))), !d.lines.length && sheet('', h('p', {}, 'Add a line on the Lines tab.'))]
  } },
  lines: { label: 'Lines', icon: '📖', async render(state) {
    const d = await api('/study')
    return [sheet('Add a line', form([field('Name', input('name', { required: true, placeholder: 'Italian Game' })), field('You play', select('side', [['white', 'white'], ['black', 'black']], 'white')), field('Moves', input('moves', { required: true, placeholder: '1. e4 e5 2. Nf3 Nc6' })), field('Idea behind it', input('note'))], 'Add', async (v) => { await api('/lines', 'POST', v); await state.show() })), ...d.lines.map((l) => sheet('', h('div', { class: 'row between' }, h('strong', {}, l.name), badge(l.stage, l.stage === 'known' ? 'good' : '')), h('p', {}, numbered(l.moves)), l.note && h('p', { class: 'muted' }, l.note), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${l.name}?`)) { await api(`/lines/${l.id}`, 'DELETE'); await state.show() } }) }, 'Remove'))), h('button', { onclick: guard(async () => downloadCsv('openings.csv', (await api('/export')).rows)) }, 'Download my lines')]
  } },
  progress: { label: 'Progress', icon: '📈', async render() {
    const d = await api('/study')
    return [bars('Drills in the last two weeks', d.progress), sheet('Most missed', d.lines.filter((l) => l.misses).sort((a, b) => b.misses - a.misses).slice(0, 5).map((l) => h('p', {}, `${l.name}: ${l.misses} of ${l.tries}`)), !d.lines.some((l) => l.misses) && h('p', {}, 'No misses yet.'))]
  } },
}

phone({ root: $('#root'), appName: 'Chess Study', tabs }).show()
