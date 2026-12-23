import { $, h, api, field, input, form } from '/kit.js'
import { guard, bars, stat } from '/ui.js'
import { phone, sheet } from '/phone.js'

const faces = ['😌', '🙂', '😐', '😟', '😣']
const feel = (label, pick) => h('div', {}, h('p', {}, label), h('div', { class: 'row faces' }, faces.map((f, i) => h('button', { 'aria-label': `${i + 1} of 5`, onclick: pick(i + 1) }, f))))
let live = null

function orb(state, p) {
  const word = h('p', { class: 'phase' }), ball = h('div', { class: 'orb' })
  const phases = [['Breathe in', p.in_, 1], ['Hold', p.hold, 1], ['Breathe out', p.out_, .45], ['Rest', p.rest, .45]].filter((x) => x[1])
  const end = Date.now() + p.minutes * 60000
  let i = 0, timer
  const step = () => {
    if (!ball.isConnected && timer) return
    if (Date.now() >= end) { live.done = true; state.show(); return }
    const [name, seconds, scale] = phases[i++ % phases.length]
    word.textContent = name
    ball.style.transitionDuration = `${seconds}s`
    requestAnimationFrame(() => { ball.style.scale = String(scale) })
    timer = setTimeout(step, seconds * 1000)
  }
  setTimeout(step, 50)
  return h('div', { class: 'stack centre' }, h('h2', {}, p.name), ball, word, h('button', { onclick: () => { clearTimeout(timer); live.done = true; state.show() } }, 'Finish now'))
}

const tabs = {
  breathe: { label: 'Breathe', icon: '🌬', async render(state) {
    const d = await api('/breathe')
    if (live?.done) return [sheet('', feel('How do you feel now?', (n) => guard(async () => { await api(`/goes/${live.id}`, 'POST', { after: n }); live = null; await state.show() })))]
    if (live) return [orb(state, live.pattern)]
    const p = d.patterns.find((x) => x.id === (state.pick ?? d.suggested)) ?? d.patterns[0]
    return [h('div', { class: 'orb idle' }), sheet(p.name, h('p', { class: 'muted' }, `${p.when_} · ${p.minutes} min`), feel('How do you feel? Tap to begin.', (n) => guard(async () => { const g = await api('/goes', 'POST', { pattern: p.id, before: n }); live = { id: g.id, pattern: p }; await state.show() }))), h('div', { class: 'row' }, d.patterns.filter((x) => x.id !== p.id).map((x) => h('button', { onclick: () => { state.pick = x.id; state.show() } }, x.name)))]
  } },
  helps: { label: 'Helps', icon: '💚', async render() {
    const d = await api('/breathe')
    return [h('div', { class: 'stats' }, stat('Day streak', d.streak), stat('Minutes breathed', Math.round(d.total / 60))), d.helps.length ? bars('How much lighter after', d.helps.map((x) => ({ name: `${x.name} (${x.goes})`, value: Math.max(0, x.drop) }))) : sheet('', h('p', {}, 'Finish one and it shows here.')), ...d.recent.map((g) => h('div', { class: 'card row between' }, h('span', {}, `${g.date} · ${g.name}`), h('span', {}, `${faces[g.before - 1]} → ${faces[g.after - 1]}`))), sheet('', h('p', { class: 'muted' }, 'This is not medical care. If you are in crisis, call your local emergency number or a helpline.'))]
  } },
  mine: { label: 'Patterns', icon: '✏', async render(state) {
    const d = await api('/breathe')
    return [...d.patterns.map((p) => h('div', { class: 'card row between' }, h('span', {}, `${p.name} · ${p.in_}-${p.hold}-${p.out_}-${p.rest}`), state.me.role === 'owner' && !p.goes && h('button', { class: 'ghost', 'aria-label': `Remove ${p.name}`, onclick: guard(async () => { await api(`/patterns/${p.id}`, 'DELETE'); await state.show() }) }, '✕'))), sheet('Your own pattern', form([field('Name', input('name', { required: true })), h('div', { class: 'row' }, field('In', input('in_', { type: 'number', value: 4 })), field('Hold', input('hold', { type: 'number', value: 0 }))), h('div', { class: 'row' }, field('Out', input('out_', { type: 'number', value: 6 })), field('Rest', input('rest', { type: 'number', value: 0 }))), field('Minutes', input('minutes', { type: 'number', value: 2 })), field('For when', input('when_'))], 'Save pattern', async (v) => { await api('/patterns', 'POST', Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'name' || k === 'when_' ? x : Number(x)]))); await state.show() }))]
  } },
}

phone({ root: $('#root'), appName: 'Breathcue', tabs }).show()
