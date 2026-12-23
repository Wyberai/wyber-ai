import { $, h, api, select, form, toast } from '/kit.js'
import { guard, badge, downloadCsv } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const spark = () => h('div', { class: 'flint', 'aria-hidden': 'true' }, Array.from({ length: 14 }, (_, i) => h('i', { style: `--a:${i * 26}deg; --i:${i % 5}` })), h('b', {}, '💡'))
const tone = { caught: '', growing: 'warn', shipped: 'good' }

function card(s, all, state) {
  const post = (path, body = {}) => guard(async () => { await api(`/sparks/${s.id}${path}`, 'POST', body); await state.show() })
  const others = all.filter((x) => x.id !== s.id && !s.links.some((l) => l.id === x.id))
  const pick = others.length ? select('to', [['', 'Link to…'], ...others.map((x) => [x.id, x.body.slice(0, 40)])], '') : null
  pick?.addEventListener('change', () => pick.value && post('/link', { to: pick.value })())
  const step = h('input', { placeholder: 'Next step', 'aria-label': 'Next step', onkeydown: (e) => { if (e.key === 'Enter' && e.target.value.trim()) post('/step', { what: e.target.value })() } })
  return h('details', { class: 'card', open: state.open === s.id, ontoggle: (e) => { if (e.target.open) state.open = s.id } }, h('summary', {}, s.body, ' ', badge(s.stage, tone[s.stage])), h('p', { class: 'muted' }, `${s.caught}${s.tags.length ? ` · ${s.tags.map((t) => `#${t}`).join(' ')}` : ''}`), s.steps.map((x) => h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!x.done, onchange: post('/step', { tick: x.id }) }), x.what)), step, s.links.map((l) => h('div', { class: 'row between' }, h('small', {}, `↔ ${l.body.slice(0, 50)}`), h('button', { class: 'ghost', 'aria-label': 'Unlink', onclick: post('/link', { to: l.id }) }, '✕'))), pick, h('div', { class: 'row' }, s.stage === 'shipped' ? h('button', { onclick: post('/ship', { undo: true }) }, 'Not yet') : h('button', { class: 'primary', onclick: post('/ship') }, 'Shipped it'), h('button', { onclick: () => { const body = prompt('Edit', s.body); if (body) post('', { body })() } }, 'Edit'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Delete this idea?')) { await api(`/sparks/${s.id}`, 'DELETE'); await state.show() } }) }, 'Delete')))
}

const tabs = {
  catch: { label: 'Catch', icon: '⚡', async render(state) {
    const d = await api('/ideas')
    const box = h('textarea', { rows: 4, required: true, placeholder: 'What just crossed your mind? Add #tags', 'aria-label': 'New idea' })
    return [spark(), sheet('', form([box], 'Catch it', async () => { const r = await send('/sparks', 'POST', { body: box.value, ref: crypto.randomUUID() }); toast(r.queued ? 'Caught; will sync' : 'Caught'); await state.show() })), d.resurface && h('h2', {}, 'Remember this one?'), d.resurface && card(d.resurface, d.sparks, state), h('h2', {}, 'Latest'), ...d.sparks.slice(0, 5).map((s) => card(s, d.sparks, state))]
  } },
  grow: { label: 'Ideas', icon: '🌱', async render(state) {
    const d = await api('/ideas')
    const tags = [...new Set(d.sparks.flatMap((s) => s.tags))]
    const list = d.sparks.filter((s) => (!state.tag || s.tags.includes(state.tag)) && (!state.stage || s.stage === state.stage))
    const chip = (key, value, label) => h('button', { class: state[key] === value ? 'primary' : '', onclick: () => { state[key] = state[key] === value ? '' : value; state.show() } }, label)
    return [h('div', { class: 'row' }, ['caught', 'growing', 'shipped'].map((s) => chip('stage', s, s))), tags.length > 0 && h('div', { class: 'row' }, tags.map((t) => chip('tag', t, `#${t}`))), ...list.map((s) => card(s, d.sparks, state)), !list.length && sheet('', h('p', {}, 'Nothing here.')), h('button', { onclick: guard(async () => downloadCsv('ideas.csv', (await api('/export')).rows)) }, 'Download my ideas')]
  } },
}

phone({ root: $('#root'), appName: 'Spark Ideas', tabs }).show()
