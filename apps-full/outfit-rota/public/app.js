import { $, h, api, dialog, field, input, select, form } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, sheet } from '/phone.js'

const rail = () => h('div', { class: 'rail' }, ['#d1495b', '#2e6f95', '#edae49', '#3c8d5a', '#6b4e9b'].map((c, i) => h('i', { style: `--c:${c};--i:${i}` })))
const swatch = (i) => (i.photo ? h('img', { src: i.photo, alt: i.name, class: 'swatch' }) : h('span', { class: 'swatch', style: `background:${i.colour}`, title: i.name }))
const shrink = (file) => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => { const k = Math.min(1, 500 / Math.max(img.width, img.height)); const c = h('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) }); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src); resolve(c.toDataURL('image/jpeg', 0.75)) }; img.onerror = () => reject(new Error('That is not a picture')); img.src = URL.createObjectURL(file) })
const dayName = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric' })

const tabs = {
  week: { label: 'Week', icon: '🗓', async render(state) {
    const d = await api('/wardrobe')
    const post = (path, body) => guard(async () => { await api(path, 'POST', body); await state.show() })
    const choose = (date) => () => { const x = dialog(dayName(date), h('div', { class: 'stack' }, d.outfits.map((o) => h('button', { onclick: guard(async () => { await api('/plan', 'POST', { date, outfit: o.id }); x.close(); await state.show() }) }, `${o.name}${o.ready ? '' : ' (needs washing)'}`)), !d.outfits.length && h('p', {}, 'Make an outfit first.'))) }
    return [rail(), sheet('Fill the gaps for', h('div', { class: 'row' }, d.weather.map((w) => h('button', { onclick: post('/fill', { weather: w }) }, w)))), ...d.week.map((w) => sheet('', h('div', { class: 'row between' }, h('strong', {}, dayName(w.date)), w.state && badge(w.state, w.state === 'worn' ? 'good' : '')), w.outfit ? h('div', {}, h('p', {}, w.outfit.name), h('div', { class: 'row' }, w.outfit.items.map(swatch))) : h('p', { class: 'muted' }, 'Nothing chosen'), h('div', { class: 'row' }, w.state !== 'worn' && h('button', { onclick: choose(w.date) }, w.outfit ? 'Change' : 'Choose'), w.outfit && w.state !== 'worn' && w.date === d.today && h('button', { class: 'primary', onclick: post('/wear', { date: w.date }) }, 'Wearing it'), w.outfit && w.state !== 'worn' && h('button', { class: 'ghost', onclick: post('/plan', { date: w.date }) }, 'Clear'))))]
  } },
  clothes: { label: 'Clothes', icon: '👕', async render(state) {
    const d = await api('/wardrobe')
    const dirty = d.items.filter((i) => i.dirty)
    return [dirty.length > 0 && sheet(`${dirty.length} to wash`, h('p', {}, dirty.map((i) => i.name).join(', ')), h('button', { onclick: guard(async () => { await api('/wash', 'POST', {}); await state.show() }) }, 'All washed')), ...d.items.map((i) => h('div', { class: 'card row between' }, h('span', { class: 'row' }, swatch(i), `${i.name}`), h('span', { class: 'row' }, h('small', { class: 'muted' }, i.dirty ? 'wash me' : i.lastWorn ? `worn ${i.lastWorn}` : 'never worn'), h('button', { class: 'ghost', 'aria-label': `Remove ${i.name}`, onclick: guard(async () => { if (confirm(`Remove ${i.name}?`)) { await api(`/items/${i.id}`, 'DELETE'); await state.show() } }) }, '✕')))), sheet('Add a piece', form([field('Name', input('name', { required: true })), h('div', { class: 'row' }, field('Kind', select('kind', d.kinds.map((k) => [k, k]), 'top')), field('Colour', input('colour', { type: 'color', value: '#2e6f95' }))), field('Photo (optional)', input('file', { type: 'file', accept: 'image/*' }))], 'Add', async (v) => { const file = document.querySelector('input[type=file]').files[0]; await api('/items', 'POST', { name: v.name, kind: v.kind, colour: v.colour, photo: file ? await shrink(file) : '' }); await state.show() }))]
  } },
  outfits: { label: 'Outfits', icon: '✨', async render(state) {
    const d = await api('/wardrobe')
    const box = h('div', {})
    box.append(form([field('Name', input('name', { required: true })), field('For', select('weather', d.weather.map((w) => [w, w]), 'any')), h('fieldset', {}, h('legend', {}, 'Pieces'), d.items.map((i) => h('label', { class: 'tick' }, h('input', { type: 'checkbox', name: 'piece', value: i.id }), i.name)))], 'Save outfit', async (v) => { await api('/outfits', 'POST', { name: v.name, weather: v.weather, items: [...box.querySelectorAll('input[name=piece]:checked')].map((x) => x.value) }); await state.show() }))
    return [...d.outfits.map((o) => sheet('', h('div', { class: 'row between' }, h('strong', {}, o.name), badge(o.ready ? o.stage : 'in the wash', o.ready ? '' : 'warn')), h('div', { class: 'row' }, o.items.map(swatch)), h('p', { class: 'muted' }, `${o.weather}${o.last ? ` · last worn ${o.last}` : ''}`), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${o.name}?`)) { await api(`/outfits/${o.id}`, 'DELETE'); await state.show() } }) }, 'Remove'))), sheet('Make an outfit', box)]
  } },
}

phone({ root: $('#root'), appName: 'Outfit Rota', tabs }).show()
