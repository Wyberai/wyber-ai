import { $, h, api, field, input, form } from '/kit.js'
import { guard, badge, bars } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const tone = { 'to do': '', doing: 'warn', done: 'good' }

const tabs = {
  turns: { label: 'Turns', icon: '🧹', async render(state) {
    const d = await api('/board')
    const act = (t, a) => guard(async () => { await send(`/turns/${t.id}/${a}`, 'POST', {}); await state.show() })
    const mine = d.turns.filter((t) => t.person === d.me), others = d.turns.filter((t) => t.person !== d.me)
    const card = (t) => sheet('', h('div', { class: 'row between' }, h('h2', {}, t.chore_name), badge(t.late ? 'late' : t.state, t.late ? 'bad' : tone[t.state])), h('p', { class: 'muted' }, `${t.person_name} · ${t.due} · ${'●'.repeat(t.effort)}${t.up ? ' · up for grabs' : ''}`), h('div', { class: 'row' }, t.person === d.me && h('button', { class: 'primary', onclick: act(t, 'done') }, 'Done'), t.person === d.me && t.state === 'to do' && h('button', { onclick: act(t, 'start') }, 'Start'), t.person === d.me && h('button', { class: 'ghost', onclick: act(t, 'offer') }, t.up ? 'Keep it' : 'Offer swap'), t.person !== d.me && t.up && h('button', { class: 'primary', onclick: act(t, 'take') }, 'I will take it')))
    return [h('div', { class: 'broom' }, '🧹'), h('h2', {}, 'Yours'), ...mine.map(card), !mine.length && sheet('', h('p', {}, 'Nothing on your plate.')), others.length > 0 && h('h2', {}, 'Everyone else'), ...others.map(card)]
  } },
  split: { label: 'Split', icon: '⚖', async render(state) {
    const d = await api('/board')
    const me = d.split.find((p) => p.id === d.me)
    return [bars('Effort done, last four weeks', d.split.map((p) => ({ name: p.name + (p.away ? ` (away to ${p.away})` : ''), value: p.effort }))), sheet('Going away?', form([field('Back after', input('until', { type: 'date', value: me.away ?? '' }))], me.away ? 'Change (empty to cancel)' : 'Skip my turns', async (v) => { await api('/away', 'POST', v); await state.show() })), sheet('Lately', d.recent.map((r) => h('p', { class: 'muted' }, `${r.done} ${r.person_name}: ${r.chore_name}`)), !d.recent.length && h('p', { class: 'muted' }, 'Nothing done yet.'))]
  } },
  jobs: { label: 'Jobs', icon: '🧺', async render(state) {
    const d = await api('/board')
    return [sheet('New job', form([field('Job', input('name', { required: true })), field('Every how many days', input('every', { type: 'number', value: 7, min: 1 })), field('Effort, 1 to 5', input('effort', { type: 'number', value: 2, min: 1, max: 5 })), field('First time', input('first', { type: 'date', value: d.today }))], 'Add job', async (v) => { await api('/chores', 'POST', { ...v, every: Number(v.every), effort: Number(v.effort) }); await state.show() })), ...d.chores.map((c) => sheet('', h('div', { class: 'row between' }, h('span', {}, `${c.name}, every ${c.every} days`), state.me.role === 'owner' && h('button', { class: 'ghost', 'aria-label': `Remove ${c.name}`, onclick: guard(async () => { if (confirm(`Remove ${c.name}?`)) { await api(`/chores/${c.id}`, 'DELETE'); await state.show() } }) }, '✕'))))]
  } },
}

phone({ root: $('#root'), appName: 'Choreloop', tabs }).show()
