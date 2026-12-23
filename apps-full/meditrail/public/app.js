import { $, h, api, field, input, form } from '/kit.js'
import { guard, stat, downloadCsv } from '/ui.js'
import { phone, sheet } from '/phone.js'

// A bell made with the phone's own sound.
let audio = null, ticking = null
function bell() {
  if (!audio) return
  for (const [f, v] of [[528, 0.3], [1056, 0.08]]) { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = f; g.gain.setValueAtTime(v, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 4); o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + 4) }
}
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const ripples = () => h('div', { class: 'still' }, h('i'), h('i'), h('i'))
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function running(state, run) {
  const face = h('p', { class: 'time' })
  const finish = () => guard(async () => { clearInterval(ticking); const note = prompt('A word about it? (optional)') ?? ''; await api('/sits/end', 'POST', { note }); await state.show() })()
  const tick = () => { if (!face.isConnected && face.textContent) return clearInterval(ticking); const left = Math.max(0, Math.round((run.started + run.planned * 1000 - Date.now()) / 1000)); face.textContent = clock(left); if (!left) { clearInterval(ticking); bell(); finish() } }
  clearInterval(ticking); ticking = setInterval(tick, 500); tick()
  return h('div', { class: 'stack centre' }, ripples(), face, h('button', { onclick: finish }, 'End now'), h('p', { class: 'muted' }, 'Keep this screen open for the closing bell.'))
}

const tabs = {
  sit: { label: 'Sit', icon: '🧘', async render(state) {
    const d = await api('/trail')
    if (d.running) return [running(state, d.running)]
    const begin = (minutes) => guard(async () => { audio ??= new AudioContext(); await audio.resume(); bell(); await api('/sits', 'POST', { minutes }); await state.show() })
    return [ripples(), h('p', { class: 'centre muted' }, `${d.streak} day streak`), h('button', { class: 'primary big', onclick: begin(d.plan.minutes) }, `Sit for ${d.plan.minutes} minutes`), h('div', { class: 'row' }, [3, 5, 20].filter((m) => m !== d.plan.minutes).map((m) => h('button', { onclick: begin(m) }, `${m} min`)))]
  } },
  trail: { label: 'Trail', icon: '👣', async render() {
    const d = await api('/trail')
    return [h('div', { class: 'stats' }, stat('Streak', d.streak), stat('Sits', d.sits), stat('Minutes', d.minutes)), sheet('Four weeks', h('div', { class: 'trail' }, d.trail.map((t) => h('span', { class: t.stage, title: `${t.date} ${t.stage}`, 'aria-label': `${t.date} ${t.stage}` })))), ...d.recent.map((s) => h('div', { class: 'card' }, h('small', { class: 'muted' }, `${s.date} · ${Math.round(s.seconds / 60)} min`), s.note && h('p', {}, s.note))), h('button', { onclick: guard(async () => downloadCsv('sits.csv', (await api('/export')).rows)) }, 'Download my sits')]
  } },
  plan: { label: 'Plan', icon: '🗓', async render(state) {
    const d = await api('/trail')
    const box = h('div', {})
    box.append(form([field('Minutes a sit', input('minutes', { type: 'number', min: 1, max: 120, value: d.plan.minutes })), h('fieldset', {}, h('legend', {}, 'Rest days (up to three)'), WEEK.map((w, i) => h('label', { class: 'tick' }, h('input', { type: 'checkbox', name: 'rest', value: i, checked: d.plan.rest.includes(i) }), w)))], 'Save plan', async (v) => { await api('/plan', 'POST', { minutes: Number(v.minutes), rest: [...box.querySelectorAll('input[name=rest]:checked')].map((x) => Number(x.value)) }); await state.show() }))
    return [sheet('Your plan', box), sheet('', h('p', { class: 'muted' }, 'A rest day does not break your streak.'))]
  } },
}

phone({ root: $('#root'), appName: 'Meditrail', tabs }).show()
