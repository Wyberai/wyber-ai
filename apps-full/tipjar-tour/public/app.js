import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, badge, bars, money, toCents } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const root = $('#root')
const notes = () => h('div', { class: 'stage' }, ['♪', '♫', '♪', '♬'].map((n, i) => h('i', { style: `--i:${i}` }, n)), h('span', {}, '🎸'))

async function gigs() {
  const d = await api('/public/gigs')
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, d.act)), h('main', { class: 'stack' }, notes(), d.now && sheet('Playing now', h('p', {}, `${d.now.pitch}${d.now.song ? ' · ' + d.now.song : ''}`)), sheet('Catch us next', d.coming.map((c) => h('p', {}, `${c.date} ${c.time} · ${c.pitch}`)), !d.coming.length && h('p', { class: 'muted' }, 'Dates soon.')))))
}

const tabs = {
  sets: { label: 'Sets', icon: '🎸', async render(state) {
    const d = await api('/tour')
    const post = (s, what, body = {}) => guard(async () => { await send(`/sets_/${s.id}/${what}`, 'POST', body); await state.show() })
    const count = (s) => sheet('Count the hat', form([h('div', { class: 'row' }, field('Cash', input('cash', { type: 'number', step: '0.01', value: 0 })), field('Card', input('card', { type: 'number', step: '0.01', value: 0 }))), h('div', { class: 'row' }, field('Crowd', input('crowd', { type: 'number' })), field('Weather', input('weather')))], 'Finish set', async (v) => post(s, 'finish', { cash: toCents(v.cash), card: toCents(v.card), crowd: v.crowd, weather: v.weather })()))
    return [notes(), ...d.coming.map((s) => s.state === 'playing' ? h('div', { class: 'stack' }, sheet(`Now: ${s.pitch_name}`, h('p', { class: 'muted' }, s.songs.join(' · ') || 'Tap a song as you play it'), h('div', { class: 'row' }, d.songs.map((x) => h('button', { onclick: post(s, 'song', { title: x.title }) }, x.title))), form([field('Another song', input('title', { required: true }))], 'Add', async (v) => post(s, 'song', v)())), count(s)) : sheet('', h('div', { class: 'row between' }, h('strong', {}, `${s.date === d.today ? 'Today' : s.date} ${s.time}`), badge(s.state)), h('p', {}, `${s.pitch_name} · ${s.minutes} min`), h('div', { class: 'row' }, s.date === d.today && h('button', { class: 'primary', onclick: post(s, 'start') }, 'Start'), h('button', { class: 'ghost', onclick: guard(async () => { await api(`/sets_/${s.id}`, 'DELETE'); await state.show() }) }, 'Cancel')))), d.pitches.length ? sheet('Plan a set', form([field('Pitch', select('pitch', d.pitches.map((p) => [p.id, `${p.name} (max ${p.max_minutes} min)`]), d.pitches[0].id)), field('Date', input('date', { type: 'date', value: d.today })), field('Time', input('time', { type: 'time', value: '12:00' })), field('Minutes', input('minutes', { type: 'number', value: 60 }))], 'Plan', async (v) => { await api('/sets_', 'POST', { ...v, minutes: Number(v.minutes) }); await state.show() })) : sheet('', h('p', {}, 'Add a pitch on the Pitches tab.'))]
  } },
  pays: { label: 'Pays', icon: '🎩', async render() {
    const d = await api('/tour')
    const inMoney = (list) => list.map((x) => ({ name: `${x.name} (${x.sets})`, value: x.value / 100 }))
    return [sheet('', h('p', { class: 'muted' }, 'All takings'), h('p', { class: 'hat' }, money(d.worth.total, d.currency))), bars('Per hour, by pitch', inMoney(d.worth.pitches)), bars('Per hour, by start time', inMoney(d.worth.hours)), d.worth.songs.length > 0 && bars('Songs you play most', d.worth.songs), ...d.played.map((s) => sheet(`${s.date} ${s.pitch_name}`, h('p', {}, money(s.total, d.currency)), h('p', { class: 'muted' }, [s.weather, s.crowd !== null && `crowd ${s.crowd}`].filter(Boolean).join(' · '))))]
  } },
  pitches: { label: 'Pitches', icon: '📍', async render(state) {
    const d = await api('/tour')
    return [...d.pitches.map((p) => sheet(p.name, h('p', {}, p.rules || 'No rules noted'), h('p', { class: 'muted' }, `${p.max_minutes} minutes at most`))), sheet('Add or change a pitch', form([field('Name', input('name', { required: true })), field('Rules', input('rules', { placeholder: 'No amps after 6' })), field('Longest set, minutes', input('max_minutes', { type: 'number', value: 60 }))], 'Save pitch', async (v) => { await api('/pitches', 'POST', { ...v, max_minutes: Number(v.max_minutes) }); await state.show() })), sheet('Songs', h('p', { class: 'muted' }, d.songs.map((s) => s.title).join(' · ')), form([field('Title', input('title', { required: true }))], 'Add song', async (v) => { await api('/songs', 'POST', v); await state.show() })), sheet('Page for your audience', h('input', { value: `${location.origin}/?gigs`, readonly: true, onfocus: (e) => e.target.select(), 'aria-label': 'Audience link' }))]
  } },
}

if (new URLSearchParams(location.search).has('gigs')) guard(gigs)()
else phone({ root, appName: 'Tipjar Tour', tabs }).show()
