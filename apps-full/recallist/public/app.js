import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const tone = { due: 'warn', contacted: '', booked: 'good', lapsed: 'bad', declined: 'bad' }

const bookForm = (today, onBook) => form([field('Appointment date', input('date', { type: 'date', min: today, value: today, required: true }))], 'Book', onBook)

function openRecall(state, r, today) {
  const done = async (path, body) => { await api(`/recalls/${r.id}/${path}`, 'POST', body); d.close(); await state.show() }
  const d = dialog(r.name, h('div', { class: 'stack' }, h('p', {}, `${r.serviceName} · due ${r.due} · ${r.attempts} attempt(s)`), h('p', {}, [r.phone && h('a', { href: 'tel:' + r.phone }, r.phone), ' ', r.email]), h('a', { href: '/?me=' + r.token, target: '_blank' }, 'Their page'),
    r.stage === 'booked' ? h('div', { class: 'row' }, h('p', {}, `Booked for ${r.booked}`), r.booked <= today && h('button', { class: 'primary', onclick: guard(() => done('attended', {})) }, 'They came: set the next recall')) : [
      form([h('div', { class: 'row' }, field('How', select('how', [['call', 'Call'], ['text', 'Text'], ...(r.email ? [['email', 'Email']] : [])], 'call')), field('What happened', select('outcome', [['no answer', 'No answer'], ['left message', 'Left message'], ['spoke', 'Spoke']], 'no answer')))], 'Record attempt', (v) => done('attempt', v)),
      bookForm(today, (v) => done('book', v))],
    form([field('Not coming back because', input('reason', { required: true }))], 'Decline', (v) => done('decline', v))))
}

const screens = {
  list: { label: 'Call list', async render(state) {
    const w = await api('/worklist')
    const slip = (r) => h('button', { class: 'slip', onclick: () => openRecall(state, r, w.today) }, h('span', { class: 'pips', 'aria-label': r.attempts + ' attempts' }, [0, 1, 2].map((i) => h('i', { class: i < r.attempts ? 'on' : '' }))), h('b', {}, r.name), h('span', {}, r.serviceName), r.stage === 'booked' ? badge('booked ' + r.booked, 'good') : badge('due ' + r.due, r.due < w.today ? 'bad' : 'warn'))
    return [head('Call list'), h('div', { class: 'stats' }, stat('To contact today', w.summary.toContact), stat('Booked', `${w.summary.booked} · ${cash(w.summary.bookedValue)}`), stat('Lapsed', `${w.summary.lapsed} · ${cash(w.summary.lapsedValue)}`)), h('div', { class: 'stack' }, w.list.map(slip), !w.list.length && h('p', { class: 'muted' }, 'Nobody to chase today.')), w.booked.length > 0 && [h('h2', {}, 'Booked in'), h('div', { class: 'stack' }, w.booked.map(slip))]]
  } },
  people: { label: 'People', async render(state) {
    const [rows, w] = await Promise.all([api('/people-list'), api('/worklist')])
    const services = w.services.map((s) => [s.id, `${s.name} (every ${s.months} months)`])
    const add = () => { const d = dialog('Add someone', form([field('Name', input('name', { required: true })), h('div', { class: 'row' }, field('Phone', input('phone')), field('Email', input('email', { type: 'email' }))), field('Service', select('service', services, services[0]?.[0])), field('Last visit', input('lastVisit', { type: 'date', max: w.today, value: w.today }))], 'Add', async (v) => { await api('/people-list', 'POST', v); d.close(); await state.show() })) }
    const open = (p) => () => { const d = dialog(p.name, h('div', { class: 'stack' }, !p.consent && badge('do not contact', 'bad'), table(['Service', 'Due', 'Stage'], p.recalls.map((r) => tr([r.service, r.due, badge(r.stage, tone[r.stage])])), 'No recalls.'), form([field('Service', select('service', services, services[0]?.[0])), field('Visited on', input('date', { type: 'date', max: w.today, value: w.today }))], 'Record a visit', async (v) => { await api(`/people-list/${p.id}/visit`, 'POST', v); d.close(); await state.show() }), h('button', { onclick: guard(async () => { await api(`/people-list/${p.id}/consent`, 'POST', { consent: !p.consent }); d.close(); await state.show() }) }, p.consent ? 'Stop contacting them' : 'They agreed to be contacted again'))) }
    return [head('People', h('button', { class: 'primary', onclick: add }, 'Add someone')), table(['Name', 'Phone', 'Email', 'Next due', ''], rows.map((p) => tr([p.name, p.phone, p.email, p.recalls[0]?.due ?? '—', !p.consent && badge('do not contact', 'bad')], open(p))), 'Nobody yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Practice'), form([field('Name', input('practice', { value: s.practice, required: true })), field('Start contacting this many days before due', input('lead', { type: 'number', value: s.lead })), field('Days between attempts', input('gap', { type: 'number', value: s.gap })), field('Attempts before lapsing', input('tries', { type: 'number', value: s.tries })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }), h('h3', {}, 'Add a service'), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Months between', input('months', { type: 'number', value: 6 })), field('Typical value', input('value', { type: 'number', value: 60 })))], 'Add', async (v) => { await api('/services', 'POST', { name: v.name, months: Number(v.months), value: toCents(v.value || 0) }); toast('Added') })), await adminCards(state.show))]
  } },
}

async function mePage(token, given) {
  const m = given ?? await api('/public/me/' + token)
  const send = async (body) => { await mePage(token, await api('/public/me/' + token, 'POST', body)); toast('Thank you') }
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, m.practice), h('h1', {}, `Hello, ${m.name.split(' ')[0]}`), m.recalls.map((r) => h('article', { class: 'card stack' }, h('b', {}, r.service), r.stage === 'booked' ? h('p', {}, `You asked for ${r.booked}. We will confirm the time.`) : ['due', 'contacted', 'lapsed'].includes(r.stage) ? [h('p', {}, `Due ${r.due}`), bookForm(m.today, (v) => send({ recall: r.id, date: v.date }))] : h('p', {}, 'Closed'))), m.consent ? h('button', { onclick: guard(() => send({ stop: true })) }, 'Please stop contacting me') : h('p', {}, 'We will not contact you again.')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Recallist', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.practice, ...s } } })
guard(() => (q.has('me') ? mePage(q.get('me')) : app.show()))()
