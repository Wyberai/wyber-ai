import { $, h, api, field, input, select, form } from '/kit.js'
import { guard, badge, bars } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const tone = { new: '', shaky: 'warn', practised: 'good' }
const strings = () => h('div', { class: 'neck' }, Array.from({ length: 6 }, (_, i) => h('i', { style: `--i:${i}` })))

// A metronome made with the phone's own sound.
let beat = null, audio = null
const stop = () => { clearInterval(beat?.timer); beat = null }
function click() {
  const o = audio.createOscillator(), g = audio.createGain()
  o.frequency.value = 1100; g.gain.setValueAtTime(0.25, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.05)
  o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.05)
}
function start(id, bpm) { stop(); audio ??= new AudioContext(); audio.resume(); click(); beat = { id, bpm, timer: setInterval(click, 60000 / bpm) } }

function card(d, state) {
  const bpm = state.bpm?.[d.id] ?? d.tempo
  const set = (n) => () => { (state.bpm ??= {})[d.id] = Math.min(300, Math.max(30, n)); if (beat?.id === d.id) start(d.id, state.bpm[d.id]); state.show() }
  const log = (clean) => guard(async () => { stop(); await send(`/drills/${d.id}/play`, 'POST', { bpm, clean }); delete state.bpm?.[d.id]; await state.show() })
  return sheet('', h('div', { class: 'row between' }, h('strong', {}, d.name), badge(d.stage, tone[d.stage])), h('p', { class: 'muted' }, `${d.minutes} min · best ${d.best || '-'} of ${d.target} bpm`), d.note && h('p', {}, d.note), h('div', { class: 'row' }, h('button', { 'aria-label': 'Slower', onclick: set(bpm - 4) }, '−'), h('strong', { class: `bpm ${beat?.id === d.id ? 'on' : ''}`, style: `--beat:${60 / bpm}s` }, `${bpm}`), h('button', { 'aria-label': 'Faster', onclick: set(bpm + 4) }, '+'), h('button', { onclick: () => { beat?.id === d.id ? stop() : start(d.id, bpm); state.show() } }, beat?.id === d.id ? 'Stop' : 'Click')), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: log(true) }, 'Played clean'), h('button', { onclick: log(false) }, 'Fluffed it')))
}

const tabs = {
  ten: { label: 'Ten', icon: '🎸', async render(state) {
    const d = await api('/practice')
    if (!d.drills.length) return [strings(), sheet('', h('p', {}, 'Start with four ready-made drills, or add your own on the Drills tab.'), h('button', { class: 'primary', onclick: guard(async () => { await api('/starters', 'POST', {}); await state.show() }) }, 'Give me the four'))]
    const list = d.session.ids.map((i) => d.drills.find((x) => x.id === i))
    return [strings(), ring(list.filter((x) => x.last === d.today).length, list.length, 'done today'), h('p', { class: 'muted' }, `${d.session.minutes} minutes · ${d.streak} day streak`), ...list.map((x) => card(x, state))]
  } },
  drills: { label: 'Drills', icon: '🎼', async render(state) {
    stop()
    const d = await api('/practice')
    return [sheet('Add a drill', form([field('Name', input('name', { required: true })), field('Kind', select('kind', d.kinds.map((k) => [k, k]), 'riff')), h('div', { class: 'row' }, field('Minutes', input('minutes', { type: 'number', min: 1, max: 10, value: 3 })), field('Target bpm', input('target', { type: 'number', value: 100 }))), field('What good sounds like', input('note'))], 'Add drill', async (v) => { await api('/drills', 'POST', { ...v, minutes: Number(v.minutes), target: Number(v.target) }); await state.show() })), ...d.drills.map((x) => sheet(x.name, h('p', { class: 'muted' }, `${x.kind} · target ${x.target} bpm`), x.history.length > 0 && bars('Clean tempo', x.history), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${x.name} and its history?`)) { await api(`/drills/${x.id}`, 'DELETE'); await state.show() } }) }, 'Remove')))]
  } },
}

phone({ root: $('#root'), appName: 'Guitar Ten', tabs }).show()
