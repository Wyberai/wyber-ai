import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)

// Each seat is a satellite around its licence.
const orbit = (l) => h('div', { class: 'orbit', title: `${l.used} of ${l.seats} seats` }, h('b', {}, `${l.used}/${l.seats}`), h('div', { class: 'ring' }, Array.from({ length: Math.min(l.seats, 16) }, (_, i) => h('i', { class: i < Math.round(l.used / l.seats * Math.min(l.seats, 16)) ? 'on' : '', style: `--a:${i / Math.min(l.seats, 16) * 360}deg` }))))

const screens = {
  licences: { label: 'Licences', async render(state) {
    const d = await api('/desk')
    currency = d.currency
    const boss = state.me.role === 'owner'
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const add = () => { const x = dialog('New licence', form([h('div', { class: 'row' }, field('Software', input('name', { required: true })), field('Vendor', input('vendor', { required: true }))), h('div', { class: 'row' }, field('Seats', input('seats', { type: 'number', value: 5 })), field('Cost per renewal', input('cost', { type: 'number', step: '0.01', required: true })), field('Every, months', input('months', { type: 'number', value: 12 }))), h('div', { class: 'row' }, field('Next renewal', input('renews', { type: 'date', required: true })), field('Notice to cancel, days', input('notice', { type: 'number', value: 30 })))], 'Add', async (v) => { await api('/licences', 'POST', { ...v, seats: Number(v.seats), months: Number(v.months), notice: Number(v.notice), cost: toCents(v.cost) }); x.close(); await state.show() })) }
    const live = d.licences.filter((l) => l.state === 'active')
    return [head('Licences', boss && h('button', { class: 'primary', onclick: add }, 'New licence')), h('div', { class: 'stats' }, stat('A year', cash(live.reduce((a, l) => a + l.yearly, 0))), stat('Paid for, unused', live.reduce((a, l) => a + l.unused, 0)), stat('Decide now', live.filter((l) => l.status === 'renewing').length)),
      d.requests.map((r) => h('div', { class: 'card row' }, h('b', {}, `${r.person_name} asks for ${r.licence_name}`), h('span', {}, r.why), boss && h('button', { class: 'primary', onclick: guard(() => post('/requests/' + r.id, { approve: true })) }, 'Approve'), boss && h('button', { onclick: guard(async () => { const answer = prompt('Why not?'); if (answer) await post('/requests/' + r.id, { approve: false, answer }) }) }, 'Decline'))),
      h('div', { class: 'system' }, d.licences.map((l) => h('article', { class: 'card stack ' + l.status }, orbit(l), h('b', {}, l.name), h('small', {}, `${l.vendor} · ${cash(l.yearly)} a year`), l.status === 'retired' ? badge('retired') : [badge(l.status === 'renewing' ? `decide: renews ${l.renews}` : `renews ${l.renews}`, l.status === 'renewing' ? 'warn' : ''), h('div', {}, l.holders.map((p) => h('button', { class: 'holder', title: 'Release seat', onclick: guard(async () => { if (confirm(`Take ${l.name} from ${p.name}?`)) await post(`/licences/${l.id}/release`, { person: p.id }) }) }, p.name + ' ×'))), l.used < l.seats && d.people.length > 0 && h('div', { class: 'row' }, select('to-' + l.id, d.people.filter((p) => !l.holders.some((x) => x.id === p.id)).map((p) => [p.id, p.name]), d.people.find((p) => !l.holders.some((x) => x.id === p.id))?.id), h('button', { onclick: guard(() => post(`/licences/${l.id}/assign`, { person: $(`select[name="to-${l.id}"]`).value })) }, 'Assign')), boss && h('div', { class: 'row' }, h('button', { onclick: guard(async () => { const seats = prompt('Renew with how many seats?', l.seats); if (seats) await post(`/licences/${l.id}/renew`, { seats: Number(seats) }) }) }, 'Renew'), h('button', { onclick: guard(async () => { if (confirm(`Retire ${l.name}? All seats are removed.`)) await post(`/licences/${l.id}/retire`) }) }, 'Retire'))])))]
  } },
  assets: { label: 'Equipment', async render(state) {
    const d = await api('/desk')
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    const actions = (a) => a.state === 'retired' ? '' : h('div', { class: 'row' }, a.holder ? h('button', { onclick: guard(async () => { const condition = prompt('Condition on return', 'Good'); if (condition) await post('/assets/' + a.tag, { action: 'take', condition }) }) }, 'Take back') : [select('g-' + a.tag, d.people.map((p) => [p.id, p.name]), d.people[0]?.id), h('button', { onclick: guard(() => post('/assets/' + a.tag, { action: 'give', person: $(`select[name="g-${a.tag}"]`).value })) }, 'Give'), h('button', { onclick: guard(async () => { const condition = prompt('Why retire it?'); if (condition) await post('/assets/' + a.tag, { action: 'retire', condition }) }) }, 'Retire')], h('button', { onclick: guard(async () => { const log = await api(`/assets/${a.tag}/history`); dialog(a.tag, h('ul', {}, log.map((x) => h('li', {}, `${x.at} ${x.what}`)))) }) }, 'History'))
    return [head('Equipment'), d.collect.length > 0 && h('div', { class: 'card collect' }, h('b', {}, 'Collect from leavers'), d.collect.map((c) => h('div', {}, `${c.tag} ${c.kind} from ${c.name}, left ${c.left_on}`))), table(['Tag', 'Item', 'Holder', 'State', ''], d.assets.map((a) => tr([a.tag, a.kind, a.holder_name ?? '', badge(a.state, a.state === 'in stock' ? 'good' : ''), actions(a)])), 'Nothing listed.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Tag', input('tag', { required: true })), field('Item', input('kind', { required: true })), field('Serial', input('serial')))], 'Add equipment', (v) => post('/assets', v)))]
  } },
  people: { label: 'People', async render(state) {
    const d = await api('/desk')
    const boss = state.me.role === 'owner'
    return [head('People'), table(['Name', 'Email', ''], d.people.map((p) => tr([p.name, p.email, h('div', { class: 'row' }, h('a', { href: '/?me=' + p.token, target: '_blank' }, 'Their page'), boss && h('button', { onclick: guard(async () => { if (!confirm(`${p.name} is leaving?`)) return; const r = await api(`/team/${p.id}/leave`, 'POST', {}); toast(`${r.freed} seat(s) freed, ${r.collect.length} item(s) to collect`); await state.show() }) }, 'Leaver'))])), 'Nobody yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Add person', async (v) => { await api('/team', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: state.data.company, required: true })), field('Currency code', input('currency', { value: state.data.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function mePage(token, given) {
  const m = given ?? await api('/public/me/' + token)
  swap(root, h('div', { class: 'page stack' }, h('p', {}, m.company), h('h1', {}, m.name), h('div', { class: 'card' }, h('h2', {}, 'Your software'), h('p', {}, m.software.join(', ') || 'None yet.'), h('h2', {}, 'Your equipment'), h('p', {}, m.kit.map((k) => `${k.kind} (${k.tag})`).join(', ') || 'None.')), m.available.length > 0 && h('div', { class: 'card' }, form([field('Ask for', select('licence', m.available.map((l) => [l.id, l.name]), m.available[0].id)), field('What you need it for', input('why', { required: true }))], 'Request', async (v) => mePage(token, await api('/public/me/' + token, 'POST', v)))), m.requests.map((r) => h('p', {}, `${r.date} ${r.name} `, badge(r.state, r.state === 'assigned' ? 'good' : r.state === 'declined' ? 'bad' : 'warn'), ' ', r.answer))))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Orbit Desk', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.company, ...s } } })
guard(() => (q.has('me') ? mePage(q.get('me')) : app.show()))()
