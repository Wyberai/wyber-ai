import { $, h, api, dialog, field, input, select, form } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const LEVELS = ['learning', 'rehearsing', 'nailed']
const tone = { learning: 'bad', rehearsing: 'warn', nailed: 'good' }
const amp = () => h('div', { class: 'amp' }, Array.from({ length: 14 }, (_, i) => h('i', { style: `--i:${i}` })))
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

function stageView(l) {
  let i = 0
  const body = h('div', { class: 'stageview' }), x = dialog(l.name, body)
  const draw = () => { const s = l.songs[i]; body.replaceChildren(h('p', { class: 'muted' }, `${i + 1} of ${l.songs.length}`), h('p', { class: 'huge' }, s.title), h('p', { class: 'big' }, `${s.key_} · ${s.bpm} bpm · ${s.tuning}`), h('p', {}, s.notes), l.songs[i + 1] && h('p', { class: 'muted' }, `Next: ${l.songs[i + 1].title}`), h('div', { class: 'row' }, h('button', { disabled: i === 0, onclick: () => { i--; draw() } }, 'Back'), h('button', { class: 'primary', disabled: i === l.songs.length - 1, onclick: () => { i++; draw() } }, 'Next song'))) }
  draw()
}

const tabs = {
  set: { label: 'Set', icon: '🎶', async render(state) {
    const d = await api('/bag')
    const l = d.setlists.find((x) => x.id === state.list) ?? [...d.setlists].reverse().find((x) => x.date >= d.today) ?? d.setlists[0]
    const change = (song, what) => guard(async () => { await send(`/setlists/${l.id}`, 'POST', { song, what }); await state.show() })
    const make = sheet('New setlist', form([field('Gig', input('name', { required: true })), field('Date', input('date', { type: 'date', value: d.today })), field('Slot, minutes', input('slot', { type: 'number', value: 45 }))], 'Create', async (v) => { state.list = (await api('/setlists', 'POST', { ...v, slot: Number(v.slot) })).id; await state.show() }))
    if (!l) return [amp(), make]
    const spare = d.songs.filter((s) => !l.songs.some((y) => y.id === s.id))
    return [amp(), d.setlists.length > 1 && (() => { const pick = select('gig', d.setlists.map((x) => [x.id, `${x.date} ${x.name}`]), l.id); pick.addEventListener('change', () => { state.list = pick.value; state.show() }); return pick })(), h('h2', {}, l.name), h('p', { class: l.over > 0 ? 'error' : 'muted' }, `${clock(l.seconds)} of ${l.slot}:00${l.over > 0 ? `, ${clock(l.over)} over` : ''}`), l.songs.length > 0 && h('button', { class: 'primary', onclick: () => stageView(l) }, 'Stage view'), ...l.warnings.map((w) => h('p', { class: 'muted' }, '⚠ ' + w)), ...l.songs.map((s, i) => h('div', { class: 'card row between' }, h('span', {}, `${i + 1}. ${s.title} `, badge(s.stage, tone[s.stage])), h('span', { class: 'row' }, h('button', { class: 'ghost', 'aria-label': `Move ${s.title} up`, disabled: i === 0, onclick: change(s.id, 'up') }, '↑'), h('button', { class: 'ghost', 'aria-label': `Take out ${s.title}`, onclick: change(s.id, 'remove') }, '✕')))), spare.length > 0 && sheet('Add to the set', h('div', { class: 'row' }, spare.map((s) => h('button', { onclick: change(s.id, 'add') }, `+ ${s.title}`)))), make]
  } },
  songs: { label: 'Songs', icon: '🎵', async render(state) {
    const d = await api('/bag')
    return [...d.songs.map((s) => { const mine = s.levels.find((l) => l.id === d.me)?.level ?? 0; return sheet('', h('div', { class: 'row between' }, h('strong', {}, s.title), badge(s.stage, tone[s.stage])), h('p', { class: 'muted' }, `${s.key_} · ${s.bpm} bpm · ${clock(s.seconds)} · ${s.tuning}`), h('p', { class: 'muted' }, s.levels.map((l) => `${l.name}: ${LEVELS[l.level]}`).join(' · ')), s.notes && h('p', {}, s.notes), h('div', { class: 'row' }, h('button', { onclick: guard(async () => { await send(`/songs/${s.id}/ready`, 'POST', { level: (mine + 1) % 3 }); await state.show() }) }, `Me: ${LEVELS[mine]}`), h('button', { class: 'ghost', onclick: () => { const x = dialog('Rehearsal notes', form([field('Notes', input('notes', { value: s.notes }))], 'Save', async (v) => { await send(`/songs/${s.id}/notes`, 'POST', v); x.close(); await state.show() })) } }, 'Notes'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${s.title}?`)) { await api(`/songs/${s.id}`, 'DELETE'); await state.show() } }) }, 'Remove'))) }), sheet('Add a song', form([field('Title', input('title', { required: true })), h('div', { class: 'row' }, field('Key', input('key', { required: true })), field('Tempo', input('bpm', { type: 'number', value: 110 }))), h('div', { class: 'row' }, field('Minutes', input('min', { type: 'number', value: 3, min: 0 })), field('Seconds', input('sec', { type: 'number', value: 30, min: 0 }))), field('Tuning', input('tuning', { value: 'Standard' }))], 'Add song', async (v) => { await api('/songs', 'POST', { title: v.title, key: v.key, bpm: Number(v.bpm), seconds: Number(v.min) * 60 + Number(v.sec), tuning: v.tuning }); await state.show() }))]
  } },
}

phone({ root: $('#root'), appName: 'Gigbag', tabs }).show()
