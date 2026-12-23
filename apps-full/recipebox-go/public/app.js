import { $, h, api, dialog, field, input, form } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const steam = () => h('div', { class: 'pan' }, h('i'), h('i'), h('i'), '🍳')

function cook(r, state) {
  let n = 0
  const body = h('div', { class: 'cook' }), x = dialog(r.name, body)
  const draw = () => body.replaceChildren(h('p', { class: 'muted' }, `Step ${n + 1} of ${r.steps.length}`), h('p', { class: 'step' }, r.steps[n]), h('div', { class: 'row' }, h('button', { disabled: n === 0, onclick: () => { n--; draw() } }, 'Back'), n < r.steps.length - 1 ? h('button', { class: 'primary', onclick: () => { n++; draw() } }, 'Next') : h('button', { class: 'primary', onclick: guard(async () => { await send(`/recipes/${r.id}/cooked`, 'POST', {}); x.close(); await state.show() }) }, 'Cooked it')))
  draw()
}

const tabs = {
  box: { label: 'Box', icon: '📦', async render(state) {
    const d = await api('/box')
    const area = (name) => h('textarea', { name, rows: 5, required: true })
    return [steam(), ...d.recipes.map((r) => sheet('', h('div', { class: 'row between' }, h('h2', {}, r.name), badge(r.stage, r.stage === 'shopping' ? 'warn' : r.stage === 'cooked' ? 'good' : '')), h('p', { class: 'muted' }, `${r.minutes} min · for ${r.for}${r.times ? ` · made ${r.times}×, last ${r.cooked}` : ''}`), h('details', {}, h('summary', {}, 'Ingredients'), h('ul', {}, r.scaled.map((i) => h('li', {}, i)))), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => cook(r, state) }, 'Cook'), h('button', { onclick: guard(async () => { await send(`/recipes/${r.id}/pick`, 'POST', r.picked ? { serves: 0 } : {}); await state.show() }) }, r.picked ? 'Unpick' : 'Pick to shop'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Delete ${r.name}?`)) { await api(`/recipes/${r.id}`, 'DELETE'); await state.show() } }) }, 'Delete')))), sheet('Save a recipe', form([field('Name', input('name', { required: true })), h('div', { class: 'row' }, field('Serves', input('serves', { type: 'number', value: 2, min: 1 })), field('Minutes', input('minutes', { type: 'number', value: 30, min: 1 }))), field('Ingredients, one a line', area('ingredients')), field('Steps, one a line', area('steps')), field('Where it came from', input('source'))], 'Save', async (v) => { await api('/recipes', 'POST', { ...v, serves: Number(v.serves), minutes: Number(v.minutes) }); await state.show() }))]
  } },
  shop: { label: 'Shop', icon: '🛒', async render(state) {
    const d = await api('/box')
    const post = (path, body = {}) => guard(async () => { await send('/shopping/' + path, 'POST', body); await state.show() })
    return [sheet('Shopping', d.shopping.map((x) => h('button', { class: 'line' + (x.done ? ' done' : ''), onclick: post('tick', { key: x.key }) }, h('span', {}, (x.done ? '✓ ' : '') + x.label), h('small', {}, x.from.join(', ')))), !d.shopping.length && h('p', { class: 'muted' }, 'Pick recipes and their ingredients land here.'), d.shopping.some((x) => x.done) && h('button', { onclick: post('clear') }, 'Clear ticks')), sheet('Something else', form([field('Item', input('name', { required: true }))], 'Add', async (v) => { await send('/shopping/extra', 'POST', v); await state.show() })), state.me.role === 'owner' && sheet('Usually cooking for', form([field('People', input('eating', { type: 'number', value: d.eating, min: 1 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }))]
  } },
}

phone({ root: $('#root'), appName: 'Recipebox', tabs }).show()
