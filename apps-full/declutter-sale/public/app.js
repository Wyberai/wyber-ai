import { $, h, api, dialog, field, input, form, swap } from '/kit.js'
import { guard, badge, money, toCents } from '/ui.js'
import { phone, sheet } from '/phone.js'

const root = $('#root')
const tone = { listed: '', 'offer in': 'warn', sold: 'good' }
const tag = () => h('div', { class: 'tags' }, h('span', {}, 'SALE'), h('span', {}, '£$€'), h('span', {}, 'SOLD'))

// Shrink the photo on the phone before it is sent.
const shrink = (file) => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => { const k = Math.min(1, 900 / Math.max(img.width, img.height)); const c = h('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) }); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src); resolve(c.toDataURL('image/jpeg', 0.75)) }; img.onerror = () => reject(new Error('That is not a picture')); img.src = URL.createObjectURL(file) })
const photo = (l) => l.photo && h('img', { src: l.photo, alt: l.title, class: 'shot' })

async function stallPage() {
  const d = await api('/public/stall')
  const offer = (l) => () => { const out = h('p', {}); const x = dialog(`Offer for ${l.title}`, h('div', {}, form([field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Your offer', input('amount', { type: 'number', step: '0.01', value: (l.price / 100).toFixed(2) })), field('Note', input('note'))], 'Send offer', async (v) => { out.textContent = (await api(`/public/stall/${l.id}/offer`, 'POST', { ...v, amount: toCents(v.amount) })).message }), out)) }
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, d.stall)), h('main', { class: 'stack' }, tag(), h('p', { class: 'muted' }, d.collect), d.listings.map((l) => sheet('', photo(l), h('div', { class: 'row between' }, h('strong', {}, l.title), h('span', { class: 'price' }, l.sold ? 'Sold' : money(l.price, d.currency))), l.about && h('p', {}, l.about), !l.sold && h('button', { class: 'primary', onclick: offer(l) }, 'Make an offer'))), !d.listings.length && sheet('', h('p', {}, 'Nothing listed yet.')))))
}

const tabs = {
  stall: { label: 'Stall', icon: '🏷', async render(state) {
    const d = await api('/sale')
    const act = (path, method, body) => guard(async () => { await api(path, method, body); await state.show() })
    const reprice = (l, what) => () => { const x = dialog(what === 'sold' ? `Sold ${l.title} for` : `New price for ${l.title}`, form([field('Amount', input('amount', { type: 'number', step: '0.01', value: (l.price / 100).toFixed(2) }))], 'Save', async (v) => { x.close(); await act(`/listings/${l.id}/${what}`, 'POST', what === 'sold' ? { amount: toCents(v.amount) } : { price: toCents(v.amount) })() })) }
    return [tag(), h('p', { class: 'made' }, `${money(d.made.n, d.currency)} made from ${d.made.c} ${d.made.c === 1 ? 'thing' : 'things'}`), ...d.listings.map((l) => sheet('', photo(l), h('div', { class: 'row between' }, h('strong', {}, l.title), badge(l.stage, tone[l.stage])), h('p', { class: 'muted' }, l.state === 'sold' ? `Sold for ${money(l.sold_for, d.currency)} on ${l.sold}` : `Asking ${money(l.price, d.currency)}${l.lowest ? `, lowest ${money(l.lowest, d.currency)}` : ''}`), ...l.offers.filter((o) => o.answer !== 'declined').map((o) => h('div', { class: 'row between' }, h('span', {}, `${o.name}: ${money(o.amount, d.currency)}${o.note ? ' · ' + o.note : ''}`), o.answer ? badge(o.answer, 'good') : h('span', { class: 'row' }, h('button', { class: 'primary', onclick: act(`/offers/${o.id}`, 'POST', { accept: true }) }, 'Accept'), h('button', { onclick: act(`/offers/${o.id}`, 'POST', { accept: false }) }, 'No')))), h('div', { class: 'row' }, l.state !== 'sold' && h('button', { onclick: reprice(l, 'price') }, 'Price'), l.state !== 'sold' && h('button', { onclick: reprice(l, 'sold') }, 'Sold'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Take down ${l.title}?`)) await act(`/listings/${l.id}`, 'DELETE')() }) }, 'Take down')))), !d.listings.length && sheet('', h('p', {}, 'List the first thing on the Add tab.'))]
  } },
  add: { label: 'Add', icon: '📷', async render(state) {
    return [sheet('List something', form([field('Photo', input('file', { type: 'file', accept: 'image/*', capture: 'environment' })), field('What is it', input('title', { required: true })), h('div', { class: 'row' }, field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Lowest (private)', input('lowest', { type: 'number', step: '0.01' }))), field('A line about it', input('about'))], 'List it', async (v) => { const file = document.querySelector('input[type=file]').files[0]; await api('/listings', 'POST', { title: v.title, about: v.about, price: toCents(v.price), lowest: v.lowest ? toCents(v.lowest) : 0, photo: file ? await shrink(file) : '' }); await state.show('stall') })), sheet('Your stall page', h('input', { value: `${location.origin}/?stall`, readonly: true, onfocus: (e) => e.target.select(), 'aria-label': 'Stall link' }), h('a', { href: '/?stall', target: '_blank' }, 'Open it'))]
  } },
}

if (new URLSearchParams(location.search).has('stall')) guard(stallPage)()
else phone({ root, appName: 'Declutter Sale', tabs }).show()
