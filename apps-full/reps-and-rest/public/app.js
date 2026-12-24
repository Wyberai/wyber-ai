import { $, h, api, field, input, form, swap } from '/kit.js'
import { guard, badge, bars, stat } from '/ui.js'
import { phone, sheet } from '/phone.js'

let audio = null, ticking = null
const beep = (f, len = 0.18) => { if (!audio) return; const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.25, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + len); o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + len) }
const pulse = () => h('div', { class: 'beat' }, Array.from({ length: 11 }, (_, i) => h('i', { style: `--i:${i}` })))
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

async function go(c, state) {
  audio ??= new AudioContext(); await audio.resume()
  const run = await api(`/circuits/${c.id}/start`, 'POST', {})
  const label = h('h2', {}), count = h('p', { class: 'count' }), next = h('p', { class: 'muted' })
  const stage = h('div', { class: 'stage' }, label, count, next)
  const began = Date.now(); let shown = -1, lastSecond = -1
  const end = guard(async () => { clearInterval(ticking); const effort = prompt('How hard was that, 1 to 10?', '7'); await api(`/runs/${run.id}/finish`, 'POST', { effort }); await state.show() })
  const tick = () => {
    if (!stage.isConnected) return clearInterval(ticking)
    let t = (Date.now() - began) / 1000, i = 0
    while (i < run.plan.length && t >= run.plan[i].seconds) t -= run.plan[i++].seconds
    if (i >= run.plan.length) { beep(1320, 0.6); return end() }
    const s = run.plan[i], left = Math.ceil(s.seconds - t)
    if (i !== shown) { shown = i; stage.dataset.kind = s.kind; label.textContent = s.label; const after = run.plan.slice(i + 1).find((x) => x.kind === 'work'); next.textContent = after ? `Next: ${after.label}` : 'Last one'; beep(s.kind === 'work' ? 988 : 523, 0.35) }
    count.textContent = left
    if (left <= 3 && left !== lastSecond) beep(740)
    lastSecond = left
  }
  swap(document.querySelector('main'), stage, h('button', { onclick: end }, 'Stop'))
  clearInterval(ticking); ticking = setInterval(tick, 200); tick()
}

const tabs = {
  train: { label: 'Train', icon: '💪', async render(state) {
    const d = await api('/home')
    return [pulse(), h('p', { class: 'muted centre' }, `${d.streak} day streak`), ...d.circuits.map((c) => sheet('', h('div', { class: 'row between' }, h('strong', {}, c.name), badge(c.stage, c.stage === 'smashed' ? 'good' : c.stage === 'going' ? 'warn' : '')), h('p', {}, c.moves.join(' · ')), h('p', { class: 'muted' }, `${c.work}s on, ${c.rest}s off × ${c.rounds} · ${mmss(c.seconds)}`), h('button', { class: 'primary big', onclick: guard(() => go(c, state)) }, 'Start'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${c.name} and its history?`)) { await api(`/circuits/${c.id}`, 'DELETE'); await state.show() } }) }, 'Remove')))]
  } },
  build: { label: 'Build', icon: '➕', async render(state) {
    const moves = h('textarea', { name: 'moves', rows: 5, required: true, 'aria-label': 'Moves, one a line' })
    return [sheet('A new circuit', form([field('Name', input('name', { required: true })), field('Moves, one a line', moves), h('div', { class: 'row' }, field('Work, s', input('work', { type: 'number', value: 40 })), field('Rest, s', input('rest', { type: 'number', value: 20 })), field('Rounds', input('rounds', { type: 'number', value: 3 })))], 'Save circuit', async (v) => { await api('/circuits', 'POST', { ...v, moves: moves.value }); await state.show('train') }))]
  } },
  log: { label: 'Log', icon: '📈', async render() {
    const d = await api('/home')
    return [h('div', { class: 'stats' }, stat('Streak', d.streak), stat('Sessions', d.history.length)), bars('Finished sessions by week', d.weeks), ...d.history.map((r) => h('div', { class: 'card row between' }, h('span', {}, `${r.date} · ${r.name} · ${mmss(r.ms / 1000)}`), badge(`${r.done}%${r.effort ? ` · effort ${r.effort}` : ''}`, r.done === 100 ? 'good' : 'warn')))]
  } },
}

phone({ root: $('#root'), appName: 'Reps and Rest', tabs }).show()
