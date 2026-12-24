import { $, h, api, swap } from '/kit.js'
import { guard, bars, stat, downloadCsv } from '/ui.js'
import { phone, sheet } from '/phone.js'

const show = (x) => (x === null ? '-' : x === 'DNF' ? 'DNF' : (x / 1000).toFixed(2))
const cube = () => h('div', { class: 'scene', 'aria-hidden': 'true' }, h('div', { class: 'cube' }, ['front', 'back', 'left', 'right', 'top', 'bottom'].map((f) => h('div', { class: `face ${f}` }, Array.from({ length: 9 }, () => h('i'))))))

function pad(d, state) {
  const face = h('div', { class: 'time' }, '0.00')
  const button = h('button', { class: 'pad' }, face, h('small', {}, 'Hold, then release to start'))
  let started = null, armed = false, hold = null, tick = null
  const label = (t) => { button.lastChild.textContent = t }
  const down = (e) => { e.preventDefault(); if (e.repeat) return; if (started !== null) return stop(); button.classList.add('holding'); hold = setTimeout(() => { armed = true; button.classList.add('ready') }, 350) }
  const up = (e) => { e.preventDefault(); clearTimeout(hold); button.classList.remove('holding', 'ready'); if (!armed) return; armed = false; started = performance.now(); label('Tap to stop'); tick = setInterval(() => { if (!button.isConnected) return clearInterval(tick); face.textContent = show(performance.now() - started) }, 33) }
  const stop = guard(async () => { const ms = Math.round(performance.now() - started); started = null; clearInterval(tick); face.textContent = show(ms); if (ms >= 300) await api('/solves', 'POST', { puzzle: d.puzzle, ms, scramble: d.scramble }); await state.show() })
  button.addEventListener('pointerdown', down); button.addEventListener('pointerup', up)
  button.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') down(e) }); button.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') up(e) })
  return button
}

const tabs = {
  timer: { label: 'Timer', icon: '⏱', async render(state) {
    const d = await api(`/timer?puzzle=${state.puzzle ?? '3x3'}`)
    const last = d.solves[0]
    const penalty = (p) => guard(async () => { await api(`/solves/${last.id}/penalty`, 'POST', { penalty: last.penalty === p ? '' : p }); await state.show() })
    return [cube(), h('div', { class: 'row' }, d.puzzles.map((p) => h('button', { class: p === d.puzzle ? 'primary' : '', onclick: () => { state.puzzle = p; state.show() } }, p))), h('p', { class: 'scramble' }, d.scramble), pad(d, state), last && h('div', { class: 'row between' }, h('strong', {}, `Last: ${show(last.total)}`), h('span', { class: 'row' }, ['+2', 'dnf'].map((p) => h('button', { class: last.penalty === p ? 'primary' : '', onclick: penalty(p) }, p.toUpperCase())))), h('div', { class: 'stats' }, stat('Best', show(d.stats.best)), stat('Ao5', show(d.stats.ao5)), stat('Ao12', show(d.stats.ao12)))]
  } },
  times: { label: 'Times', icon: '📒', async render(state) {
    const d = await api(`/timer?puzzle=${state.puzzle ?? '3x3'}`)
    const recent = [...d.solves].reverse().filter((s) => typeof s.total === 'number')
    return [h('div', { class: 'stats' }, stat('Solves', d.stats.count), stat('Best Ao5', show(d.stats.bestAo5)), stat('Best Ao12', show(d.stats.bestAo12))), recent.length > 1 && bars('Last solves, seconds', recent.slice(-10).map((s, i) => ({ name: String(i + 1), value: Math.round(s.total / 10) / 100 }))), ...d.solves.map((s) => h('div', { class: 'card row between' }, h('span', {}, h('strong', {}, show(s.total)), h('small', { class: 'muted' }, ` ${s.date}${s.penalty ? ` · ${s.penalty.toUpperCase()}` : ''}`)), h('button', { class: 'ghost', 'aria-label': 'Delete solve', onclick: guard(async () => { if (confirm('Delete this solve?')) { await api(`/solves/${s.id}`, 'DELETE'); await state.show() } }) }, '✕'))), h('button', { onclick: guard(async () => downloadCsv('solves.csv', (await api('/export')).rows)) }, 'Download my times')]
  } },
  club: { label: 'Club', icon: '🏆', async render(state) {
    const d = await api(`/timer?puzzle=${state.puzzle ?? '3x3'}`)
    return [sheet(`${d.puzzle} table`, d.club.map((c, i) => h('div', { class: 'row between' }, h('span', {}, `${i + 1}. ${c.name}`), h('span', {}, `${show(c.best)} · ao5 ${show(c.bestAo5)}`))), !d.club.length && h('p', {}, 'No solves yet.'))]
  } },
}

phone({ root: $('#root'), appName: 'Cube Timer', tabs }).show()
