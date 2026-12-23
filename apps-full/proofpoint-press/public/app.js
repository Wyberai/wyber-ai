import { $, h, api, toast, dialog, field, input, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, when, adminCards, shell } from '/ui.js'

const root = $('#root')
let current = null
const tone = { uploaded: '', commented: 'warn', revising: 'warn', approved: 'good' }

function shrink(file) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => { const scale = Math.min(1, 1100 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); let q = 0.85, data = c.toDataURL('image/jpeg', q); while (data.length > 180000 && q > 0.25) { q -= 0.1; data = c.toDataURL('image/jpeg', q) } URL.revokeObjectURL(img.src); resolve(data) }
    img.onerror = () => reject(new Error('Could not read that image'))
    img.src = URL.createObjectURL(file)
  })
}
// Pins are placed in thousandths of the artwork so they stay put at any size.
const artwork = (data, pins, onPin) => h('div', { class: 'art' }, h('img', { src: data, alt: 'Artwork', onclick: onPin && ((e) => { const r = e.target.getBoundingClientRect(); onPin(Math.round((e.clientX - r.left) / r.width * 1000), Math.round((e.clientY - r.top) / r.height * 1000)) }) }), pins.map((p, i) => h('span', { class: 'pin' + (p.done ? ' done' : ''), style: `left:${p.x / 10}%;top:${p.y / 10}%`, title: p.body }, i + 1)))

async function proofScreen(state) {
  const p = await api('/proofs/' + current)
  const ver = p.versions[0]
  const pins = p.pins.filter((x) => x.v === ver?.v)
  const upload = h('input', { type: 'file', accept: 'image/jpeg,image/png', 'aria-label': 'Upload a version', onchange: guard(async (e) => { await api(`/proofs/${p.id}/versions`, 'POST', { data: await shrink(e.target.files[0]) }); await state.show() }) })
  return [head(p.job, h('button', { onclick: guard(async () => { current = null; await state.show() }) }, '‹ Jobs')), h('div', { class: 'row' }, badge(p.stage, tone[p.stage]), h('span', {}, `${p.client} · due ${p.due}`), h('a', { href: '/?proof=' + p.token, target: '_blank' }, 'Client page')), p.stage === 'approved' ? h('div', { class: 'stamp' }, `APPROVED v${p.approved} · ${p.signed} · ${when(p.signed_at)}`) : h('label', { class: 'drop' }, ver ? 'Upload the next version' : 'Upload version 1', upload),
    ver && h('div', { class: 'split' }, artwork(ver.data, pins), h('div', { class: 'stack' }, h('h2', {}, `Comments on v${ver.v}`), pins.map((x, i) => h('div', { class: 'card' }, h('b', {}, `${i + 1}. ${x.who}`), h('p', {}, x.body), x.done ? badge(x.done, 'good') : form([field('What was done', input('how', { required: true }))], 'Resolve', async (v) => { await api(`/proofs/${p.id}/resolve`, 'POST', { pin: x.id, how: v.how }); await state.show() }))), !pins.length && h('p', { class: 'muted' }, 'None yet.'))),
    p.versions.length > 1 && h('details', { class: 'card' }, h('summary', {}, 'Earlier versions'), h('div', { class: 'thumbs' }, p.versions.slice(1).map((v) => h('figure', {}, h('img', { src: v.data, alt: 'v' + v.v }), h('figcaption', {}, `v${v.v} · ${v.date}`)))))]
}

const screens = {
  jobs: { label: 'Jobs', async render(state) {
    if (current) return proofScreen(state)
    const d = await api('/proofs')
    const add = () => { const x = dialog('New proof', form([field('Job', input('job', { required: true })), h('div', { class: 'row' }, field('Client', input('client', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Needed by', input('due', { type: 'date', value: d.today })))], 'Create', async (v) => { const r = await api('/proofs', 'POST', v); x.close(); current = r.id; await state.show() })) }
    return [head('Jobs', h('button', { class: 'primary', onclick: add }, 'New proof')), table(['Due', 'Job', 'Client', 'Version', 'Open comments', 'Stage'], d.proofs.map((p) => tr([p.late ? badge(p.due, 'bad') : p.due, p.job, p.client, p.version || '—', p.open, badge(p.stage, tone[p.stage])], guard(async () => { current = p.id; await state.show() }))), 'No proofs yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: state.data.shop, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function proofPage(token, given) {
  const p = given ?? await api('/public/proof/' + token)
  const open = p.stage !== 'approved' && p.version
  const post = async (body) => proofPage(token, await api('/public/proof/' + token, 'POST', { version: p.version.v, ...body }))
  const add = guard(async (x, y) => { const body = prompt('What needs changing here?'); if (body) await post({ x, y, body }) })
  swap(root, h('div', { class: 'page stack' }, h('p', {}, p.shop), h('h1', {}, p.job), !p.version ? h('p', {}, 'The artwork is being prepared.') : [h('p', {}, open ? `Version ${p.version.v}. Tap the artwork to leave a comment.` : ''), artwork(p.version.data, p.pins, open ? add : null), p.pins.map((x, i) => h('p', {}, `${i + 1}. ${x.body}`, x.done && badge(x.done, 'good')))], p.stage === 'approved' && h('div', { class: 'stamp' }, `APPROVED v${p.approved} · ${p.signed}`), open && !p.open && h('div', { class: 'card' }, form([h('label', {}, input('checked', { type: 'checkbox' }), ' I have checked spelling, colours, sizes and quantities'), field('Your full name', input('name', { required: true }))], `Approve version ${p.version.v} for print`, (v) => post({ action: 'approve', checked: !!v.checked, name: v.name })))))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Proofpoint Press', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('proof') ? proofPage(q.get('proof')) : app.show()))()
