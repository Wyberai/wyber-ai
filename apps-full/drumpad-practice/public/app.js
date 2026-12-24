import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, badge, stat, bars } from '/ui.js'
import { phone, sheet } from '/phone.js'

const PADS = ['kick', 'snare', 'hat']
let audio = null, timer = null
const eq = () => h('div', { class: 'kit', 'aria-hidden': 'true' }, PADS.map((p, i) => h('i', { style: `--i:${i}` })))
const ready = async () => { audio ??= new AudioContext(); await audio.resume() }
// All three drums are made from oscillators and noise, so there are no samples.
function hit(pad, at = audio.currentTime) {
  const g = audio.createGain(); g.connect(audio.destination)
  if (pad === 'kick') { const o = audio.createOscillator(); o.frequency.setValueAtTime(150, at); o.frequency.exponentialRampToValueAtTime(45, at + 0.14); g.gain.setValueAtTime(0.9, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.3); o.connect(g); o.start(at); o.stop(at + 0.3); return }
  const len = pad === 'snare' ? 0.16 : 0.05
  const buf = audio.createBuffer(1, Math.ceil(audio.sampleRate * len), audio.sampleRate)
  const data = buf.getChannelData(0); for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const src = audio.createBufferSource(); src.buffer = buf
  const f = audio.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = pad === 'snare' ? 1200 : 7000
  g.gain.setValueAtTime(pad === 'snare' ? 0.6 : 0.3, at); g.gain.exponentialRampToValueAtTime(0.001, at + len)
  src.connect(f).connect(g); src.start(at)
}
const grid = (rows, cells, onTap) => h('div', { class: 'grid' }, rows.map((row, r) => h('div', { class: 'beatrow' }, h('small', {}, PADS[r]), [...row].map((c, i) => { const b = h('button', { type: 'button', class: c === 'x' ? 'on' : '', 'aria-label': `${PADS[r]} step ${i + 1}`, 'aria-pressed': String(c === 'x'), onclick: () => onTap?.(r, i, b) }); (cells[i] ??= []).push(b); return b }))))

function play(g, bpm, cells) {
  clearInterval(timer)
  const step = 60 / bpm / 4
  let next = audio.currentTime + 0.05, i = 0
  timer = setInterval(() => {
    if (!cells[0][0].isConnected) return clearInterval(timer)
    while (next < audio.currentTime + 0.1) {
      const n = i % 16
      g.rows.forEach((row, r) => { if (row[n] === 'x') hit(PADS[r], next) })
      setTimeout(() => cells.forEach((col, c) => col.forEach((b) => b.classList.toggle('now', c === n))), (next - audio.currentTime) * 1000)
      next += step; i++
    }
  }, 25)
}

async function tapTest(g, pad, bpm, state) {
  clearInterval(timer); await ready()
  const beat = 60 / bpm, start = audio.currentTime + 0.3 + beat * 4
  for (let i = 0; i < 4; i++) hit('hat', start - beat * (4 - i))
  for (let i = 0; i < 8; i++) hit('hat', start + beat * i)
  const taps = []
  const info = h('p', { class: 'muted' }, 'Four clicks in, then tap your part for two bars.')
  const padButton = h('button', { class: 'bigpad', onpointerdown: (e) => { e.preventDefault(); hit(pad); const t = (audio.currentTime - start) * 1000; if (t > -150) taps.push(Math.round(t)) } }, `Tap the ${pad}`)
  swap(document.querySelector('main'), sheet(`${g.name} · ${bpm} bpm`, info), grid(g.rows, []), padButton)
  setTimeout(guard(async () => { if (!padButton.isConnected) return; const r = await api('/takes', 'POST', { groove: g.id, pad, bpm, taps }); swap(document.querySelector('main'), sheet(`${r.score} out of 100`, h('p', {}, `${r.hit} of ${r.of} hits${r.extra ? `, ${r.extra} extra` : ''}`), h('p', {}, Math.abs(r.lean) < 12 ? 'Right on the beat.' : `You are ${Math.abs(r.lean)} ms ${r.lean > 0 ? 'behind' : 'ahead'} on average.`), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(() => tapTest(g, pad, bpm, state)) }, 'Again'), h('button', { onclick: () => state.show() }, 'Back')))) }), (start - audio.currentTime + beat * 8 + 0.3) * 1000)
}

const tabs = {
  play: { label: 'Play', icon: '🥁', async render(state) {
    const d = await api('/home')
    return [eq(), ...d.grooves.map((g) => { const cells = []; const bpm = input('bpm', { type: 'number', min: 40, max: 220, value: g.suggested, 'aria-label': 'Tempo' }); const pad = select('pad', PADS.filter((p, i) => g.rows[i].includes('x')).map((p) => [p, p]), undefined); pad.setAttribute('aria-label', 'Your pad'); return sheet('', h('div', { class: 'row between' }, h('strong', {}, g.name), badge(g.stage, g.stage === 'tight' ? 'good' : g.stage === 'loose' ? 'warn' : '')), h('p', { class: 'muted' }, g.clean ? `Clean at ${g.clean} bpm, target ${g.bpm}` : `Target ${g.bpm} bpm`), grid(g.rows, cells), h('div', { class: 'row' }, bpm, h('button', { onclick: guard(async () => { await ready(); play(g, Number(bpm.value) || g.bpm, cells) }) }, 'Listen'), h('button', { class: 'ghost', onclick: () => clearInterval(timer) }, 'Stop')), h('div', { class: 'row' }, pad, h('button', { class: 'primary', onclick: guard(() => tapTest(g, pad.value, Number(bpm.value) || g.bpm, state)) }, 'Test me'))) })]
  } },
  make: { label: 'Make', icon: '➕', async render(state) {
    const rows = PADS.map(() => Array(16).fill('.'))
    const g = grid(rows.map((r) => r.join('')), [], (r, i, b) => { rows[r][i] = rows[r][i] === 'x' ? '.' : 'x'; b.classList.toggle('on'); b.setAttribute('aria-pressed', String(rows[r][i] === 'x')); if (audio && rows[r][i] === 'x') hit(PADS[r]) })
    return [sheet('A new groove', g, form([field('Name', input('name', { required: true })), field('Target tempo', input('bpm', { type: 'number', value: 90, min: 40, max: 220 }))], 'Save groove', async (v) => { await api('/grooves', 'POST', { name: v.name, bpm: v.bpm, rows: rows.map((r) => r.join('')) }); await state.show('play') }))]
  } },
  log: { label: 'Progress', icon: '📈', async render(state) {
    const d = await api('/home')
    const played = d.grooves.filter((g) => g.takes.length)
    return [h('div', { class: 'stats' }, stat('Days in a row', d.streak), stat('Tight grooves', d.grooves.filter((g) => g.stage === 'tight').length)), sheet('Your tempos', d.grooves.map((g) => h('div', { class: 'row between' }, h('span', {}, `${g.name} · ${g.clean ? `${g.clean} bpm clean` : 'not clean yet'}`), h('button', { class: 'ghost', 'aria-label': `Remove ${g.name}`, onclick: guard(async () => { if (confirm(`Remove ${g.name} and its takes?`)) { await api(`/grooves/${g.id}`, 'DELETE'); await state.show() } }) }, '✕')))), ...played.map((g) => bars(`${g.name}: last scores`, [...g.takes].reverse().map((t) => ({ name: `${t.bpm}`, value: t.score }))))]
  } },
}

phone({ root: $('#root'), appName: 'Drumpad Practice', tabs }).show()
