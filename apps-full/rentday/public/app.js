import { $, h, api, field, input, form, swap } from '/kit.js'
import { guard, badge, money, toCents } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const root = $('#root')
const house = () => h('div', { class: 'street' }, h('div', { class: 'house' }, h('i'), h('b'), h('b')), h('span', {}, '🔑'))
const shrink = (file) => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => { const k = Math.min(1, 700 / Math.max(img.width, img.height)); const c = h('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) }); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src); resolve(c.toDataURL('image/jpeg', 0.72)) }; img.onerror = () => reject(new Error('That is not a picture')); img.src = URL.createObjectURL(file) })
const tone = { upcoming: '', raised: 'warn', settled: 'good' }
const repair = (r, buttons) => sheet('', h('div', { class: 'row between' }, h('strong', {}, r.what), badge(r.state === 'settled' ? 'fixed' : r.urgent ? 'urgent' : 'raised', r.state === 'settled' ? 'good' : r.urgent ? 'bad' : 'warn')), h('p', { class: 'muted' }, r.date), r.photo && h('img', { src: r.photo, alt: r.what, class: 'photo' }), r.updates.map((u) => h('p', {}, `${u.date} · ${u.by_}: ${u.note}`)), buttons)

async function tenantPage(token, given) {
  const d = given ?? await api('/public/tenant/' + token)
  const post = async (body) => tenantPage(token, await api('/public/tenant/' + token, 'POST', body))
  const box = h('div', {})
  box.append(form([field('What is wrong', input('text', { required: true })), h('label', { class: 'row' }, input('urgent', { type: 'checkbox' }), 'Urgent: no heat, water or a safety risk'), field('Photo (optional)', input('file', { type: 'file', accept: 'image/*' }))], 'Report it', async (v) => { const file = box.querySelector('input[type=file]').files[0]; await post({ what: 'repair', text: v.text, urgent: !!v.urgent, photo: file ? await shrink(file) : '' }) }))
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, d.home)), h('main', { class: 'stack' }, house(), h('p', { class: 'huge' }, d.arrears ? `${money(d.arrears, d.currency)} due` : 'Up to date'), h('p', { class: 'muted centre' }, d.howtopay), sheet('I have paid', form([field('Amount', input('amount', { type: 'number', step: '0.01', required: true, value: ((d.arrears || d.rent) / 100).toFixed(2) })), field('Reference', input('ref'))], 'Tell the landlord', async (v) => post({ what: 'paid', amount: toCents(v.amount), ref: v.ref }))), ...d.payments.filter((p) => p.state !== 'confirmed').map((p) => h('p', { class: p.state === 'rejected' ? 'error' : 'muted' }, `${money(p.amount, d.currency)} on ${p.date}: ${p.state === 'claimed' ? 'waiting to be confirmed' : 'not received, please check'}`)), sheet('Rent', d.charges.slice(0, 8).map((c) => h('div', { class: 'row between' }, `${c.date} · ${money(c.amount, d.currency)}`, badge(c.stage, tone[c.stage])))), sheet('Something broken?', box), ...d.repairs.map((r) => repair(r, r.state !== 'settled' && h('button', { onclick: guard(async () => { const text = prompt('Add a note'); if (text) await post({ what: 'note', repair: r.id, text }) }) }, 'Add a note'))))))
}

const tabs = {
  rent: { label: 'Rent', icon: '🔑', async render(state) {
    const d = await api('/book')
    const own = state.me.role === 'owner'
    const answer = (p, okay) => guard(async () => { await api(`/payments/${p.id}/answer`, 'POST', { ok: okay }); await state.show() })
    return [house(), ...d.lets.map((l) => sheet(l.home, h('div', { class: 'row between' }, h('span', {}, `${l.tenant} · ${money(l.rent, d.currency)} on day ${l.day}`), badge(l.arrears ? `${money(l.arrears, d.currency)} due` : 'up to date', l.arrears ? 'bad' : 'good')), l.payments.filter((p) => p.state === 'claimed').map((p) => h('div', { class: 'row between' }, h('span', {}, `Says paid ${money(p.amount, d.currency)} ${p.ref}`), own && h('span', { class: 'row' }, h('button', { class: 'primary', onclick: answer(p, true) }, 'Received'), h('button', { class: 'ghost', onclick: answer(p, false) }, 'Not received')))), l.charges.slice(0, 3).map((c) => h('div', { class: 'row between' }, h('small', {}, c.date), badge(c.stage, tone[c.stage]))), h('div', { class: 'row' }, h('a', { href: `/?t=${l.token}`, target: '_blank' }, 'Tenant’s page'), own && h('button', { onclick: () => { const x = prompt('Amount received', (l.rent / 100).toFixed(2)); if (x) guard(async () => { await api(`/lets/${l.id}/payments`, 'POST', { amount: toCents(x) }); await state.show() })() } }, 'Record payment')))), !d.lets.length && sheet('', h('p', {}, 'Add a let on the Lets tab.'))]
  } },
  fix: { label: 'Repairs', icon: '🔧', async render(state) {
    const d = await api('/book')
    const list = d.lets.flatMap((l) => l.repairs.map((r) => ({ ...r, home: l.home }))).sort((a, b) => (a.state === 'settled') - (b.state === 'settled') || b.urgent - a.urgent)
    const note = (r, settled) => guard(async () => { const text = prompt(settled ? 'What was done? (optional)' : 'Update for the tenant'); if (text === null) return; await send(`/repairs/${r.id}`, 'POST', { note: text, settled }); await state.show() })
    return [...list.map((r) => repair({ ...r, what: `${r.home}: ${r.what}` }, r.state !== 'settled' && h('div', { class: 'row' }, h('button', { onclick: note(r, false) }, 'Update'), h('button', { class: 'primary', onclick: note(r, true) }, 'Fixed')))), !list.length && sheet('', h('p', {}, 'No repairs reported.'))]
  } },
  lets: { label: 'Lets', icon: '🏠', async render(state) {
    const d = await api('/book')
    if (state.me.role !== 'owner') return [sheet('', h('p', {}, 'The landlord manages lets.'))]
    return [sheet('Add a let', form([field('Address or room', input('home', { required: true })), field('Tenant', input('tenant', { required: true })), h('div', { class: 'row' }, field('Monthly rent', input('rent', { type: 'number', step: '0.01', required: true })), field('Due on day', input('day', { type: 'number', min: 1, max: 28, value: 1 }))), field('Started', input('start', { type: 'date', required: true, value: d.today }))], 'Add', async (v) => { await api('/lets', 'POST', { ...v, rent: toCents(v.rent) }); await state.show() })), ...d.lets.map((l) => h('div', { class: 'card row between' }, `${l.home} · ${l.tenant}`, h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`End the let at ${l.home} and delete its records?`)) { await api(`/lets/${l.id}`, 'DELETE'); await state.show() } }) }, 'End let')))]
  } },
}

const token = new URLSearchParams(location.search).get('t')
if (token) guard(() => tenantPage(token))()
else phone({ root, appName: 'Rentday', tabs }).show()
