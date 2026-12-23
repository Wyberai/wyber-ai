import { $, h, api, toast, field, input, select, form } from '/kit.js'
import { guard, badge, stat, bars, downloadCsv } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const tone = { heard: 'warn', seen: '', confirmed: 'good' }
const sky = () => h('div', { class: 'skyline' }, h('span', {}, '🐦'), h('span', {}, '🐦'), h('i'))

const tabs = {
  record: { label: 'Record', icon: '🔭', async render(state) {
    const d = await api('/book')
    const species = input('species', { required: true, list: 'known', autocomplete: 'off' })
    return [sky(), sheet('What did you see?', h('datalist', { id: 'known' }, d.known.map((s) => h('option', { value: s }))), form([field('Species', species), field('Where', input('place', { required: true, value: state.place ?? '' })), h('div', { class: 'row' }, field('How many', input('count', { type: 'number', value: 1, min: 1 })), field('How', select('how', [['seen', 'Seen'], ['heard', 'Heard']], 'seen'))), field('Date', input('date', { type: 'date', value: d.today })), field('Note', input('note')), h('label', { class: 'row' }, input('sensitive', { type: 'checkbox' }), 'Keep the place private (nests, rarities)')], 'Record', async (v) => { state.place = v.place; const r = await send('/sightings', 'POST', { ...v, count: Number(v.count), sensitive: !!v.sensitive }); toast(r.new_to_list ? `New for your list: ${r.species} 🎉` : 'Recorded'); await state.show() }))]
  } },
  latest: { label: 'Latest', icon: '🪶', async render(state) {
    const d = await api('/book')
    const act = (s, path, method = 'POST') => guard(async () => { await api(`/sightings/${s.id}${path}`, method, method === 'POST' ? {} : undefined); await state.show() })
    return d.sightings.length ? d.sightings.map((s) => sheet('', h('div', { class: 'row between' }, h('h2', {}, `${s.species}${s.count > 1 ? ' × ' + s.count : ''}`), badge(s.stage, tone[s.stage])), h('p', { class: 'muted' }, `${s.date} · ${s.place} · ${s.who}${s.confirmer ? ' · confirmed by ' + s.confirmer : ''}`), s.note && h('p', {}, s.note), h('div', { class: 'row' }, !s.mine && s.stage === 'seen' && h('button', { class: 'primary', onclick: act(s, '/confirm') }, 'I agree'), s.mine && h('button', { class: 'ghost', onclick: act(s, '', 'DELETE') }, 'Delete')))) : sheet('', h('p', {}, 'No sightings yet.'))
  } },
  lists: { label: 'Lists', icon: '📔', async render(state) {
    const d = await api('/book')
    return [h('div', { class: 'stats' }, stat('Life list', d.stats.life.length), stat('This year', d.stats.year), stat('Group list', d.stats.group)), bars('Your richest places', d.stats.places), sheet('Life list', d.stats.life.map((s) => h('div', { class: 'row between' }, h('span', {}, s.species), h('span', { class: 'muted' }, `${s.first} · ${s.times}×`))), !d.stats.life.length && h('p', { class: 'muted' }, 'Species you have seen appear here.')), h('button', { onclick: guard(async () => downloadCsv('birds.csv', (await api('/export')).rows)) }, 'Download spreadsheet'), state.me.role === 'owner' && sheet('Group name', form([field('Name', input('group', { value: d.group, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }))]
  } },
}

phone({ root: $('#root'), appName: 'Birdbook', tabs }).show()
