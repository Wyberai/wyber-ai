import { $, h, api, toast, dialog, field, input, form, swap } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const root = $('#root')
const FACES = ['😞', '🙁', '😐', '🙂', '😄']
const tone = { fresh: '', reflected: 'warn', shared: 'good' }
const scale = (name, labels) => h('div', { class: 'scale' }, labels.map((l, i) => h('label', {}, input(name, { type: 'radio', value: i + 1, checked: i === 2 }), h('span', {}, l))))

async function sharedPage(token) {
  const d = await api('/public/shared/' + token)
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, 'Moodmap')), h('main', { class: 'stack' }, h('div', { class: 'blob' }, FACES[d.mood - 1]), sheet(`${d.name}, ${d.date}`, h('p', {}, `Energy ${d.energy} of 5`), h('p', { class: 'muted' }, d.tags.join(', ')), d.note && h('p', {}, d.note)))))
}

const tabs = {
  checkin: { label: 'Check in', icon: '💗', async render(state) {
    const d = await api('/overview')
    return [h('div', { class: 'blob' }, FACES[(d.entries[0]?.mood ?? 3) - 1]), d.lowRun && sheet('', h('p', {}, 'The last few days have been hard. Talking to someone you trust, or a doctor, can help. If you are in danger, call your local emergency number.')), sheet('How are you?', form([scale('mood', FACES), h('span', { class: 'muted' }, 'Energy'), scale('energy', ['1', '2', '3', '4', '5']), h('span', { class: 'muted' }, 'What was going on?'), h('div', { class: 'scale wrap' }, d.tags.map((t) => h('label', {}, input('t_' + t, { type: 'checkbox' }), h('span', {}, t)))), field('A line just for you', input('note'))], 'Save check-in', async (v) => { await send('/checkins', 'POST', { mood: Number(v.mood), energy: Number(v.energy), note: v.note, tags: d.tags.filter((t) => v['t_' + t]) }); state.view = 'history'; await state.show() }))]
  } },
  history: { label: 'History', icon: '🗓', async render(state) {
    const d = await api('/overview')
    const reflect = (c) => () => { const x = dialog('Looking back', form([field('What do you notice now?', input('reflection', { required: true, value: c.reflection }))], 'Keep', async (v) => { await api(`/checkins/${c.id}/reflect`, 'POST', v); x.close(); await state.show() })) }
    const share = (c) => guard(async () => { const r = await api(`/checkins/${c.id}/share`, 'POST', { on: !c.share }); if (r.share) { dialog('Anyone with this link can read it', h('input', { value: `${location.origin}/?shared=${r.share}`, readonly: true, onfocus: (e) => e.target.select() })) } else toast('No longer shared'); await state.show() })
    return d.entries.length ? d.entries.map((c) => sheet('', h('div', { class: 'row between' }, h('h2', {}, `${FACES[c.mood - 1]} ${c.date}`), badge(c.stage, tone[c.stage])), h('p', { class: 'muted' }, [`energy ${c.energy}`, ...c.tags].join(' · ')), c.note && h('p', {}, c.note), c.reflection && h('p', { class: 'muted' }, `Later: ${c.reflection}`), h('div', { class: 'row' }, h('button', { onclick: reflect(c) }, 'Reflect'), h('button', { onclick: share(c) }, c.share ? 'Stop sharing' : 'Share'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Delete this check-in?')) { await api(`/checkins/${c.id}`, 'DELETE'); await state.show() } }) }, 'Delete')))) : sheet('', h('p', {}, 'Your check-ins will appear here.'))
  } },
  patterns: { label: 'Patterns', icon: '🧭', async render() {
    const d = await api('/overview')
    return [sheet('Last four weeks', h('div', { class: 'grid28' }, d.days.map((x) => h('i', { class: x.mood === null ? '' : 'm' + Math.round(x.mood), title: `${x.date}${x.mood === null ? '' : ': ' + x.mood}` })))), sheet('What goes with better days', d.patterns.map((p) => h('div', { class: 'row between' }, h('span', {}, p.tag), h('span', { class: p.difference < 0 ? 'error' : 'muted' }, `${p.difference > 0 ? '+' : ''}${p.difference} (${p.times} times)`))), !d.patterns.length && h('p', { class: 'muted' }, 'A few more check-ins and patterns will show.'), h('p', { class: 'muted' }, 'These are coincidences to think about, not causes.'))]
  } },
}

const token = new URLSearchParams(location.search).get('shared')
if (token) guard(() => sharedPage(token))()
else phone({ root, appName: 'Moodmap', tabs }).show()
