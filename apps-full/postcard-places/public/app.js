import { $, h, api, field, input, form, swap, toast } from '/kit.js'
import { guard, badge, money, toCents } from '/ui.js'
import { phone, sheet } from '/phone.js'

const root = $('#root')
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const stamp = () => h('div', { class: 'sky' }, h('span', {}, '✈️'), h('i', {}, '📮'))
const shrink = (file) => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => { const k = Math.min(1, 800 / Math.max(img.width, img.height)); const c = h('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) }); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src); resolve(c.toDataURL('image/jpeg', 0.75)) }; img.onerror = () => reject(new Error('That is not a picture')); img.src = URL.createObjectURL(file) })
const picture = (p) => (p.photo ? h('img', { src: p.photo, alt: p.name, class: 'photo' }) : h('div', { class: 'photo blank', 'aria-hidden': 'true' }, p.name.slice(0, 1)))

function card(p, d, state) {
  const post = (path, body = {}) => guard(async () => { await api(`/places/${p.id}/${path}`, 'POST', body); await state.show() })
  const ask = (label, value, path, key) => () => { const v = prompt(label, value); if (v !== null) post(path, { [key]: v })() }
  return sheet('', picture(p), h('div', { class: 'row between' }, h('strong', {}, p.name), badge(p.stage, p.stage === 'visited' ? 'good' : p.stage === 'booked' ? 'warn' : '')), h('p', { class: 'muted' }, [p.country, `${p.days} days`, p.cost && money(p.cost, d.currency), p.months.length && p.months.map((m) => MONTHS[m - 1]).join(' '), p.go_on && `going ${p.go_on}`, p.visited && `went ${p.visited}`].filter(Boolean).join(' · ')), p.why && h('p', {}, p.why), p.memory && h('p', { class: 'memory' }, p.memory), h('div', { class: 'row' }, h('button', { class: p.mine ? 'primary' : '', 'aria-pressed': String(p.mine), onclick: post('vote') }, `♥ ${p.votes}`), p.stage !== 'visited' && h('button', { onclick: ask('When are you going? (YYYY-MM-DD, blank to unbook)', p.go_on ?? d.today, 'book', 'date') }, 'Book'), p.stage !== 'visited' && h('button', { onclick: ask('One thing to remember', '', 'visited', 'memory') }, 'Been'), p.share ? h('button', { onclick: post('share', { off: true }) }, 'Stop sharing') : h('button', { onclick: post('share') }, 'Postcard')), p.share && h('a', { href: `/?card=${p.share}`, target: '_blank' }, 'Open the postcard link'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${p.name}?`)) { await api(`/places/${p.id}`, 'DELETE'); await state.show() } }) }, 'Remove'))
}

const tabs = {
  dreams: { label: 'Places', icon: '🗺', async render(state) {
    const d = await api('/places')
    const list = d.places.filter((p) => p.stage !== 'visited' && (!state.month || !p.months.length || p.months.includes(state.month)))
    return [stamp(), h('div', { class: 'months' }, [0, ...MONTHS.map((_, i) => i + 1)].map((m) => h('button', { class: (state.month ?? 0) === m ? 'primary' : '', onclick: () => { state.month = m; state.show() } }, m ? MONTHS[m - 1] : 'Any'))), ...list.map((p) => card(p, d, state)), !list.length && sheet('', h('p', {}, 'Nothing here yet.'))]
  } },
  add: { label: 'Add', icon: '➕', async render(state) {
    const box = h('div', {})
    box.append(form([field('Place', input('name', { required: true })), field('Country', input('country')), field('Why you want to go', input('why')), h('fieldset', {}, h('legend', {}, 'Best months'), MONTHS.map((m, i) => h('label', { class: 'tick' }, h('input', { type: 'checkbox', name: 'month', value: i + 1 }), m))), h('div', { class: 'row' }, field('Days', input('days', { type: 'number', value: 3, min: 1 })), field('Rough cost', input('cost', { type: 'number', step: '1' }))), field('Photo (optional)', input('file', { type: 'file', accept: 'image/*' }))], 'Keep it', async (v) => { const file = box.querySelector('input[type=file]').files[0]; await api('/places', 'POST', { name: v.name, country: v.country, why: v.why, days: v.days, cost: toCents(v.cost || 0), months: [...box.querySelectorAll('input[name=month]:checked')].map((x) => Number(x.value)), photo: file ? await shrink(file) : '' }); toast('Kept'); await state.show() }))
    return [sheet('A new place', box)]
  } },
  been: { label: 'Been', icon: '📮', async render(state) {
    const d = await api('/places')
    const been = d.places.filter((p) => p.stage === 'visited')
    return [sheet('', h('p', { class: 'muted' }, `${been.length} visited · ${new Set(been.map((p) => p.country).filter(Boolean)).size} countries`)), ...been.map((p) => card(p, d, state))]
  } },
}

async function postcard(token) {
  const p = await api('/public/postcard/' + token)
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, `A postcard from ${p.who}`)), h('main', { class: 'stack' }, stamp(), sheet('', picture(p), h('h2', {}, `${p.name}${p.country ? `, ${p.country}` : ''}`), h('p', {}, p.memory || p.why), h('p', { class: 'muted' }, p.state === 'visited' ? `Visited ${p.visited}` : p.go_on ? `Going ${p.go_on}` : 'One day')))))
}

const token = new URLSearchParams(location.search).get('card')
if (token) guard(() => postcard(token))()
else phone({ root, appName: 'Postcard Places', tabs }).show()
