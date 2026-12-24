import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { asked: 'warn', query: 'bad', approved: 'warn', ready: 'good', collected: 'good', refused: 'bad' }
const moon = () => h('div', { class: 'sky' }, h('div', { class: 'moon' }), Array.from({ length: 16 }, (_, i) => h('s', { style: `--x:${(i * 37) % 100};--y:${(i * 29) % 70};--i:${i}` })), h('div', { class: 'owl' }, '🦉'))

async function homePage() {
  const d = await api('/public/about')
  swap(root, h('div', { class: 'page stack' }, moon(), h('h1', {}, d.pharmacy), h('p', {}, d.open), h('div', { class: 'card stack' }, h('h2', {}, 'Repeat prescriptions'), h('p', {}, 'Ask at the counter for your private link, then order your repeats from your phone. In an emergency ring your local emergency number.'))))
}
async function mePage(token) {
  swap(root, h('div', { class: 'page stack' }, moon(), h('div', { class: 'card' }, form([field('Your date of birth', input('born', { type: 'date', required: true }))], 'Show my medicines', async (v) => mine(token, v.born)))))
}
async function mine(token, born, body = {}) {
  const d = await api('/public/me/' + token, 'POST', { born, ...body })
  const boxes = d.repeats.map((r) => [r, r.blocked ? null : h('input', { type: 'checkbox' })])
  swap(root, h('div', { class: 'page stack' }, h('p', {}, `${d.pharmacy} · ${d.open}`), h('h1', {}, d.name), boxes.map(([r, box]) => h('label', { class: 'card stack' }, h('div', { class: 'row' }, box, h('b', {}, r.medicine), r.state && badge(r.state === 'query' ? 'please ring us' : r.state, tone[r.state])), h('small', {}, r.directions), h('small', {}, `${r.left} repeat(s) left · next due ${r.due}${r.early && !r.blocked ? ' (early: the pharmacist will check)' : ''}`), r.blocked && !r.state && h('small', { class: 'warn' }, r.blocked))), !d.repeats.length && h('p', {}, 'Nothing on repeat.'), boxes.some(([, b]) => b) && h('button', { class: 'primary', onclick: guard(async () => { await mine(token, born, { action: 'ask', repeats: boxes.filter(([, b]) => b?.checked).map(([r]) => r.id) }); toast('Sent to the pharmacist') }) }, 'Order these')))
}

const screens = {
  counter: { label: 'Counter', async render(state) {
    const d = await api('/counter')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const decide = (q, decision) => () => { if (decision === 'approve' && !q.early) return guard(() => post(`/requests/${q.id}/decide`, { decision }))(); const x = dialog(`${q.name}: ${q.medicine}`, form([field(decision === 'approve' ? 'Why is early all right?' : 'Why?', input('note', { required: true }))], decision, async (v) => { await post(`/requests/${q.id}/decide`, { decision, note: v.note }); x.close() })) }
    const give = (q) => () => { const x = dialog(`Hand over to ${q.name}`, form([field('Ask for their date of birth and type it', input('born', { type: 'date', required: true }))], 'Hand over', async (v) => { await post(`/requests/${q.id}/collect`, v); x.close() })) }
    return [head('Counter', h('a', { href: '/?home', target: '_blank' }, 'Public page')), h('div', { class: 'queue' }, d.queue.map((q) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, q.name), badge(q.state, tone[q.state]), q.early && ['asked', 'query'].includes(q.state) ? badge('early', 'bad') : null), h('b', {}, q.medicine), h('small', {}, `${q.directions} · ${q.days} days · ${q.left} repeat(s) left`), q.allergies.toLowerCase() !== 'none' && badge(`allergies: ${q.allergies}`, 'bad'), q.others.length > 0 && h('small', {}, `Also takes: ${q.others.join(', ')}`), q.note && h('small', {}, `${q.pharmacist}: ${q.note}`), h('div', { class: 'row' }, ['asked', 'query'].includes(q.state) && d.pharmacist && h('button', { class: 'primary', onclick: decide(q, 'approve') }, 'Approve'), q.state === 'asked' && d.pharmacist && h('button', { onclick: decide(q, 'query') }, 'Query'), ['asked', 'query'].includes(q.state) && d.pharmacist && h('button', { class: 'danger', onclick: decide(q, 'refuse') }, 'Refuse'), ['asked', 'query'].includes(q.state) && !d.pharmacist && h('small', {}, 'Waiting for a pharmacist'), q.state === 'approved' && h('button', { class: 'primary', onclick: guard(() => post(`/requests/${q.id}/ready`)) }, 'Ready'), q.state === 'ready' && h('button', { class: 'primary', onclick: give(q) }, 'Collected'))))), !d.queue.length && h('p', { class: 'muted' }, 'Nothing waiting.')]
  } },
  patients: { label: 'Patients', async render(state) {
    const d = await api('/patients')
    const c = await api('/counter')
    const add = (p) => () => { const x = dialog(`Repeat for ${p.name}`, form([field('Medicine and strength', input('medicine', { required: true })), field('Directions', input('directions', { required: true })), h('div', { class: 'row' }, field('Days supply', input('days', { type: 'number', value: 28 })), field('Repeats', input('left', { type: 'number', value: 6 })), field('Review by', input('review_by', { type: 'date', required: true })))], 'Add', async (v) => { await api(`/patients/${p.id}/repeats`, 'POST', { ...v, days: Number(v.days), left: Number(v.left) }); x.close(); await state.show() })) }
    return [head('Patients'), h('div', { class: 'queue' }, d.map((p) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('b', {}, p.name), h('small', {}, p.born), h('a', { href: '/?me=' + p.link, target: '_blank' }, 'patient link')), h('small', {}, `Allergies: ${p.allergies}`), p.repeats.map((r) => h('div', { class: 'row' }, h('span', {}, r.medicine), h('small', {}, r.stopped ? 'stopped' : `${r.left} left, review ${r.review_by}`), c.pharmacist && !r.stopped && h('button', { onclick: guard(async () => { if (confirm(`Stop ${r.medicine}?`)) { await api(`/repeats/${r.id}/stop`, 'POST', {}); await state.show() } }) }, 'Stop'))), c.pharmacist && h('button', { onclick: add(p) }, 'Add repeat')))), h('h2', {}, 'Register'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Date of birth', input('born', { type: 'date', required: true })), field('Email', input('email', { type: 'email', required: true }))), field('Allergies (write none if none)', input('allergies', { required: true }))], 'Add patient', async (v) => { await api('/patients', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Pharmacy'), form([field('Name', input('pharmacy', { value: s.pharmacy, required: true })), field('Opening times', input('open', { value: s.open })), field('Pharmacists among your staff (names, commas)', input('pharmacists', { value: s.pharmacists })), field('Days early before a note is needed', input('early', { type: 'number', value: s.early }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Nightowl Pharmacy', screens, load: async () => { const s = await api('/settings'); return { title: s.pharmacy, ...s } } })
guard(() => (q.has('home') ? homePage() : q.has('me') ? mePage(q.get('me')) : app.show()))()
