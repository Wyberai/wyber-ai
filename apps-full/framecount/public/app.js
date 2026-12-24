import { $, h, api, toast, dialog, field, input, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', current = null
const tone = { booked: '', shot: 'warn', editing: 'warn', proofing: '', delivered: 'good' }

// Shrink in the browser so only a small preview is ever sent.
function shrink(file) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => { const scale = Math.min(1, 900 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); let quality = 0.75, data = c.toDataURL('image/jpeg', quality); while (data.length > 170000 && quality > 0.2) { quality -= 0.1; data = c.toDataURL('image/jpeg', quality) } URL.revokeObjectURL(img.src); resolve(data) }
    img.onerror = () => reject(new Error('Could not read ' + file.name))
    img.src = URL.createObjectURL(file)
  })
}

async function shootScreen(state) {
  const s = await api('/shoots/' + current)
  const post = async (what, body = {}) => { await api(`/shoots/${s.id}/${what}`, 'POST', body); await state.show() }
  const upload = h('input', { type: 'file', accept: 'image/jpeg,image/png', multiple: true, 'aria-label': 'Add photos', onchange: guard(async (e) => { for (const file of e.target.files) await api(`/shoots/${s.id}/frames`, 'POST', { name: file.name, data: await shrink(file) }); await state.show() }) })
  return [head(s.title, h('button', { onclick: guard(async () => { current = null; await state.show() }) }, '‹ Shoots')), h('div', { class: 'row' }, badge(s.stage, tone[s.stage]), h('span', {}, `${s.client} · ${s.date} · ${s.frames} frames · ${s.picks}/${s.included} picked`), s.extras > 0 && h('b', {}, `${s.extras} extra · ${money(s.extraCost, currency)}`), s.expired && badge('gallery expired', 'bad')),
    s.expires && h('p', {}, h('a', { href: '/?g=' + s.token, target: '_blank' }, 'Client gallery'), ` · PIN ${s.pin} · open until ${s.expires}`),
    h('div', { class: 'row' }, s.stage === 'booked' && h('button', { class: 'primary', onclick: guard(() => post('shot')) }, 'Mark as shot'), ['shot', 'editing'].includes(s.stage) && h('label', { class: 'drop' }, 'Add photos', upload), s.stage === 'editing' && h('button', { class: 'primary', onclick: guard(() => post('publish')) }, 'Publish gallery'), s.expires && s.stage === 'proofing' && h('button', { onclick: guard(() => post('extend')) }, 'Extend and reset PIN tries')),
    s.picked && s.stage !== 'delivered' && h('div', { class: 'card' }, form([field('Download link for the finished files', input('link', { type: 'url', required: true }))], 'Deliver', (v) => post('deliver', v))),
    h('div', { class: 'sheet' }, s.photos.map((p) => h('figure', { class: p.pick ? 'picked' : '' }, h('img', { src: p.data, alt: p.name, loading: 'lazy' }), h('figcaption', {}, p.name, p.comment && h('em', {}, ' “' + p.comment + '”')))))]
}

const screens = {
  shoots: { label: 'Shoots', async render(state) {
    if (current) return shootScreen(state)
    const d = await api('/shoots')
    const add = () => { const x = dialog('New shoot', form([field('Title', input('title', { required: true })), h('div', { class: 'row' }, field('Client', input('client', { required: true })), field('Email', input('email', { type: 'email', required: true }))), h('div', { class: 'row' }, field('Date', input('date', { type: 'date', value: d.today })), field('Photos included', input('included', { type: 'number', value: 30 })), field('Price per extra', input('extra', { type: 'number', step: '0.01', value: 10 })))], 'Create', async (v) => { const r = await api('/shoots', 'POST', { ...v, included: Number(v.included), extra: toCents(v.extra || 0) }); x.close(); current = r.id; await state.show() })) }
    return [head('Shoots', h('button', { class: 'primary', onclick: add }, 'New shoot')), table(['Date', 'Shoot', 'Client', 'Stage', 'Frames', 'Picks'], d.shoots.map((s) => tr([s.date, s.title, s.client, badge(s.picked && s.stage === 'proofing' ? 'picks in' : s.stage, s.picked && s.stage === 'proofing' ? 'warn' : tone[s.stage]), s.frames, `${s.picks}/${s.included}`], guard(async () => { current = s.id; await state.show() }))), 'No shoots yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Studio'), form([field('Name', input('studio', { value: state.data.studio, required: true })), field('Galleries stay open, days', input('days', { type: 'number', value: state.data.days })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

function galleryGate(token) {
  swap(root, h('div', { class: 'page card stack' }, h('h1', {}, 'Your gallery'), form([field('PIN from your email', input('pin', { inputmode: 'numeric', required: true, autocomplete: 'off' }))], 'Open', async (v) => gallery(token, v.pin, await api('/public/g/' + token, 'POST', { pin: v.pin, action: 'open' })))))
}
function gallery(token, pin, g) {
  currency = g.currency
  const send = async (body) => gallery(token, pin, await api('/public/g/' + token, 'POST', { pin, ...body }))
  const open = g.stage === 'proofing' && !g.picked
  swap(root, h('div', { class: 'page stack' }, h('p', {}, g.studio), h('h1', {}, g.title), g.link && h('a', { class: 'primary', href: g.link, rel: 'noreferrer', target: '_blank' }, 'Download finished photos'), h('div', { class: 'tally' }, h('b', {}, `${g.picks} of ${g.included} chosen`), g.extras > 0 && h('span', {}, ` · ${g.extras} extra: ${money(g.extraCost, currency)}`), open && h('button', { class: 'primary', onclick: guard(async () => { if (confirm(`Send your ${g.picks} choices? They cannot be changed afterwards.`)) await send({ action: 'send' }) }) }, 'Send my choices'), g.picked && badge('choices sent ' + g.picked, 'good')),
    h('div', { class: 'sheet' }, g.photos.map((p) => h('figure', { class: p.pick ? 'picked' : '' }, h('img', { src: p.data, alt: p.name }), h('figcaption', {}, p.name, open && h('div', { class: 'row' }, h('button', { class: p.pick ? 'primary' : '', onclick: guard(() => send({ action: 'pick', frame: p.id })) }, p.pick ? '♥ Chosen' : '♡ Choose'), h('button', { onclick: guard(async () => { const comment = prompt('A note about this photo', p.comment); if (comment != null) await send({ action: 'comment', frame: p.id, comment }) }) }, 'Note')), p.comment && h('em', {}, p.comment)))))))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Framecount', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.studio, ...s } } })
guard(async () => (q.has('g') ? galleryGate(q.get('g')) : app.show()))()
