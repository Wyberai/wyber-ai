import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { listed: 'good', 'on job': 'warn', paused: 'bad', asked: 'warn', accepted: 'good', out: 'warn', returned: 'good', claim: 'bad', closed: 'good', declined: 'bad', cancelled: 'bad' }
const clapper = () => h('div', { class: 'clapper' }, h('i'), h('b'), h('span', {}, 'SCENE 1 · TAKE 1'))
const itemCard = (i, currency, ...more) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, i.name), badge(i.stage, tone[i.stage])), h('small', {}, `${i.kind} · ${i.owner}, ${i.area}`), h('small', {}, i.includes), h('b', {}, `${money(i.day_rate, currency)} a day`), h('small', {}, `replacement ${money(i.value, currency)}`), ...more)

async function browsePage() {
  const d = await api('/public/kit')
  swap(root, h('div', { class: 'page stack' }, clapper(), h('h1', {}, d.site), h('p', {}, 'Production kit from people nearby. A week costs three days.'), h('div', { class: 'gear' }, d.items.map((i) => itemCard(i, d.currency))), h('div', { class: 'card' }, h('h2', {}, 'Join to hire or lend'), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Area', input('area', { required: true })))], 'Join', async (v) => { const r = await api('/public/join', 'POST', v); location.search = '?me=' + r.token }))))
}
async function mePage(token, given) {
  const d = given ?? await api('/public/me/' + token)
  const send = async (body) => mePage(token, await api('/public/me/' + token, 'POST', body))
  const act = (body) => guard(() => send(body))
  const ask = (i) => () => { const x = dialog(`Hire ${i.name}`, form([h('div', { class: 'row' }, field('From', input('starts', { type: 'date', value: d.today, min: d.today })), field('Until', input('ends', { type: 'date', value: d.today, min: d.today }))), field('What is it for?', input('purpose', { required: true }))], 'Ask the owner', async (v) => { await send({ action: 'ask', item: i.id, ...v }); x.close() })) }
  const handover = (r, action) => () => { const x = dialog(action === 'out' ? 'Hand over' : 'Take back', form([field('Condition now, and what is in the case', input('note', { required: true })), action === 'in' ? field('Claim for damage or loss', input('claim', { type: 'number', step: '0.01', value: 0 })) : null], 'Record', async (v) => { await send({ action, hire: r.id, note: v.note, claim: toCents(v.claim || 0) }); x.close() })) }
  swap(root, h('div', { class: 'page stack' }, h('p', {}, d.site), h('h1', {}, d.name), badge(d.verified ? 'ID checked' : 'ID not checked yet: you can lend, not hire', d.verified ? 'good' : 'warn'), h('div', { class: 'card' }, h('h2', {}, 'Requests for your kit'), table(['Ref', 'Item', 'Who', 'Days', 'Fee', 'State', ''], d.requests.map((r) => tr([r.ref, r.item_name, `${r.renter_name}: ${r.purpose}`, `${r.starts} to ${r.ends}`, money(r.fee, d.currency), badge(r.state, tone[r.state]), h('div', { class: 'row' }, r.state === 'asked' && [h('button', { class: 'primary', onclick: act({ action: 'accept', hire: r.id }) }, 'Accept'), h('button', { onclick: act({ action: 'decline', hire: r.id }) }, 'Decline')], r.state === 'accepted' && r.starts <= d.today && h('button', { class: 'primary', onclick: handover(r, 'out') }, 'Hand over'), r.state === 'out' && h('button', { class: 'primary', onclick: handover(r, 'in') }, 'Take back'))])), 'No requests.')), h('div', { class: 'card' }, h('h2', {}, 'You are hiring'), table(['Ref', 'Item', 'From', 'Days', 'Fee + service', 'State', ''], d.hiring.map((r) => tr([r.ref, r.item_name, r.owner_name, `${r.starts} to ${r.ends}`, `${money(r.fee, d.currency)} + ${money(r.service, d.currency)}`, badge(r.state, tone[r.state]), ['asked', 'accepted'].includes(r.state) ? h('button', { onclick: act({ action: 'cancel', hire: r.id }) }, 'Cancel') : r.claim ? `claim ${money(r.claim, d.currency)}` : ''])), 'Nothing yet.')), h('h2', {}, 'Hire something'), h('div', { class: 'gear' }, d.browse.map((i) => itemCard(i, d.currency, h('button', { class: 'primary', disabled: !d.verified, onclick: ask(i) }, 'Ask to hire')))), h('div', { class: 'card stack' }, h('h2', {}, 'Your kit'), table(['Item', 'A day', 'State'], d.mine.map((i) => tr([i.name, money(i.day_rate, d.currency), badge(i.stage, tone[i.stage])])), 'Nothing listed.'), form([h('div', { class: 'row' }, field('Item', input('name', { required: true })), field('Kind', input('kind', { value: 'Camera' })), field('A day', input('day_rate', { type: 'number', step: '0.01', required: true })), field('Replacement value', input('value', { type: 'number', step: '0.01', required: true }))), field('What is included', input('includes', { required: true })), h('label', { class: 'row' }, input('paused', { type: 'checkbox' }), 'Paused')], 'Save item', (v) => send({ action: 'list', ...v, day_rate: toCents(v.day_rate), value: toCents(v.value), paused: !!v.paused })))))
}

const screens = {
  hires: { label: 'Hires', async render(state) {
    const d = await api('/hq')
    const settle = (x) => () => { const n = input('amount', { type: 'number', step: '0.01', value: (x.claim / 100).toFixed(2) }); const box = dialog(`Claim on ${x.ref}`, form([h('p', {}, `Out: ${x.out_note}`), h('p', {}, `Back: ${x.in_note}`), field('Agreed amount', n)], 'Decide', async () => { await api(`/hires/${x.id}/settle`, 'POST', { amount: toCents(n.value) }); box.close(); await state.show() })) }
    return [head('Hires', h('a', { href: '/?kit', target: '_blank' }, 'Public page')), stat('Service fees earned', money(d.earned, d.currency)), table(['Ref', 'Item', 'Owner', 'Renter', 'Days', 'Fee', 'State', ''], d.hires.map((x) => tr([x.ref, x.item_name, x.owner_name, x.renter_name, `${x.starts} to ${x.ends}`, money(x.fee, d.currency), badge(x.late ? 'late' : x.state, x.late ? 'bad' : tone[x.state]), x.state === 'claim' && state.me.role === 'owner' ? h('button', { class: 'primary', onclick: settle(x) }, `Claim ${money(x.claim, d.currency)}`) : ''])), 'No hires yet.')]
  } },
  members: { label: 'Members', async render(state) {
    const d = await api('/hq')
    const post = (path, body = {}) => guard(async () => { await api(path, 'POST', body); await state.show() })
    return [head('Members'), table(['Name', 'Email', 'Area', 'ID', ''], d.members.map((m) => tr([m.name, m.email, m.area, m.banned ? badge('closed', 'bad') : m.verified ? badge(`checked ${m.verified}`, 'good') : badge('to check', 'warn'), h('div', { class: 'row' }, !m.verified && h('button', { class: 'primary', onclick: post(`/members/${m.id}/verify`) }, 'ID seen'), state.me.role === 'owner' && h('button', { onclick: post(`/members/${m.id}/ban`, { on: !m.banned }) }, m.banned ? 'Reopen' : 'Close'))])), 'No members.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Site'), form([field('Name', input('site', { value: s.site, required: true })), h('div', { class: 'row' }, field('Service fee %', input('service', { type: 'number', value: s.service })), field('Days charged per week', input('weekDays', { type: 'number', value: s.weekDays })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Gearshare Film', screens, load: async () => { const s = await api('/settings'); return { title: s.site, ...s } } })
guard(() => (q.has('kit') ? browsePage() : q.has('me') ? mePage(q.get('me')) : app.show()))()
