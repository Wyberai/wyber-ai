import { $, h, api, field, input, select, form, swap, toast } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, sheet } from '/phone.js'

const root = $('#root')
const plate = () => h('div', { class: 'plate' }, h('i'), h('span', {}, '🍝'))
const shrink = (file) => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => { const k = Math.min(1, 700 / Math.max(img.width, img.height)); const c = h('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) }); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src); resolve(c.toDataURL('image/jpeg', 0.72)) }; img.onerror = () => reject(new Error('That is not a picture')); img.src = URL.createObjectURL(file) })
const tone = { want: 'warn', tried: '', loved: 'good' }
const head = (p) => [h('div', { class: 'row between' }, h('strong', {}, p.name), badge(p.stage, tone[p.stage])), h('p', { class: 'muted' }, [p.cuisine, p.area, '£'.repeat(p.price), p.score && `${p.score} of 5`].filter(Boolean).join(' · '))]

const tabs = {
  meals: { label: 'Places', icon: '🍽', async render(state) {
    const d = await api('/book')
    const q = input('q', { placeholder: 'Search dish, area or cuisine', value: state.q ?? '', 'aria-label': 'Search' })
    q.addEventListener('change', () => { state.q = q.value; state.show() })
    const hit = (p) => !state.q || `${p.name} ${p.area} ${p.cuisine} ${p.meals.map((m) => m.dish).join(' ')}`.toLowerCase().includes(state.q.toLowerCase())
    const surprise = guard(async () => { const { place } = await api('/pick'); toast(place ? `Try ${place.name}${place.area ? `, ${place.area}` : ''}` : 'Add some places first') })
    return [plate(), h('button', { class: 'primary', onclick: surprise }, 'Where shall we go?'), q, ...d.places.filter(hit).map((p) => sheet('', ...head(p), p.meals.map((m) => h('div', { class: 'meal' }, m.photo && h('img', { src: m.photo, alt: m.dish, class: 'photo' }), h('p', {}, `${'★'.repeat(m.score)} ${m.dish}${m.again ? ' · again!' : ''}`), m.note && h('p', { class: 'muted' }, m.note), h('small', { class: 'muted' }, `${m.date} · ${m.who} `), h('button', { class: 'ghost', 'aria-label': `Delete ${m.dish}`, onclick: guard(async () => { if (confirm('Delete this meal?')) { await api(`/meals/${m.id}`, 'DELETE'); await state.show() } }) }, '✕'))), h('div', { class: 'row' }, h('button', { onclick: () => { state.place = p.id; state.show('add') } }, 'We ate here'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${p.name}?`)) { await api(`/places/${p.id}`, 'DELETE'); await state.show() } }) }, 'Remove')))), !d.places.length && sheet('', h('p', {}, 'Add a place on the Add tab.'))]
  } },
  add: { label: 'Add', icon: '➕', async render(state) {
    const d = await api('/book')
    const meal = h('div', {})
    if (d.places.length) meal.append(form([field('Place', select('place', d.places.map((p) => [p.id, p.name]), state.place ?? d.places[0].id)), field('What you had', input('dish', { required: true })), h('div', { class: 'row' }, field('Score 1-5', input('score', { type: 'number', min: 1, max: 5, value: 4 })), field('Date', input('date', { type: 'date', value: d.today, max: d.today }))), h('label', { class: 'row' }, input('again', { type: 'checkbox' }), 'I would order it again'), field('Note', input('note')), field('Photo (optional)', input('file', { type: 'file', accept: 'image/*' }))], 'Save meal', async (v) => { const file = meal.querySelector('input[type=file]').files[0]; await api('/meals', 'POST', { place: v.place, dish: v.dish, score: v.score, date: v.date, again: !!v.again, note: v.note, photo: file ? await shrink(file) : '' }); await state.show('meals') }))
    return [d.places.length > 0 && sheet('A meal', meal), sheet('A place to try', form([field('Name', input('name', { required: true })), h('div', { class: 'row' }, field('Area', input('area')), field('Cuisine', input('cuisine')), field('Price 1-4', input('price', { type: 'number', min: 1, max: 4, value: 2 }))) ], 'Add place', async (v) => { await api('/places', 'POST', v); await state.show() }))]
  } },
  share: { label: 'Share', icon: '💌', async render(state) {
    const d = await api('/book')
    const set = (off) => guard(async () => { await api('/share', 'POST', { off }); await state.show() })
    return [sheet('Favourites for friends', h('p', {}, 'They see loved places and what to order. No notes, photos or names.'), d.share ? h('div', { class: 'stack' }, h('a', { href: `/?fav=${d.share}`, target: '_blank' }, 'Open the shared list'), state.me.role === 'owner' && h('button', { onclick: set(true) }, 'Stop sharing')) : state.me.role === 'owner' ? h('button', { class: 'primary', onclick: set(false) }, 'Make a link') : h('p', { class: 'muted' }, 'The owner can make a link.')), sheet('Loved', d.places.filter((p) => p.stage === 'loved').map((p) => h('p', {}, `${p.name} · ${p.score} of 5`)))]
  } },
}

async function favourites(token) {
  const d = await api('/public/favourites/' + token)
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, `${d.book}: favourites`)), h('main', { class: 'stack' }, plate(), ...d.places.map((p) => sheet(p.name, h('p', { class: 'muted' }, [p.cuisine, p.area, '£'.repeat(p.price)].filter(Boolean).join(' · ')), h('p', {}, `Order the ${p.order}`))), !d.places.length && sheet('', h('p', {}, 'Nothing loved yet.')))))
}

const token = new URLSearchParams(location.search).get('fav')
if (token) guard(() => favourites(token))()
else phone({ root, appName: 'Tastebook', tabs }).show()
