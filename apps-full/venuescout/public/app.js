import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { 'open dates': 'good', 'few dates': 'warn', booked: 'bad', held: 'warn', offered: 'warn', confirmed: 'good', declined: 'bad', lapsed: 'bad', withdrawn: 'bad', cancelled: 'bad' }
const lights = () => h('div', { class: 'lights' }, h('b'), h('b'), h('span', {}, '🪩'))

async function findPage(q = {}) {
  const params = new URLSearchParams(Object.entries(q).filter(([, v]) => v))
  const d = await api('/public/rooms?' + params)
  const date = input('date', { type: 'date', value: q.date ?? '', min: d.today }), guests = input('guests', { type: 'number', value: q.guests ?? '', min: 1 })
  const layout = select('layout', [['standing', 'Standing'], ['seated', 'Seated']], q.layout ?? 'standing'), step = input('step_free', { type: 'checkbox', checked: !!q.step_free })
  const ask = (r) => () => { if (!q.date || !q.guests) return toast('Choose a night and how many first', 'bad'); const x = dialog(`${r.name}, ${q.date}`, form([h('p', {}, `${money(r.fee, d.currency)} for the night. We hold it ${d.holdDays} days while they answer.`), field('What is the occasion?', input('occasion', { required: true })), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Ask to book', async (v) => { const e = await api('/public/enquire', 'POST', { ...v, room: r.id, date: q.date, guests: Number(q.guests), layout: q.layout ?? 'standing' }); x.close(); location.search = '?enquiry=' + e.token })) }
  swap(root, h('div', { class: 'page stack' }, lights(), h('h1', {}, d.site), h('p', {}, 'Find the room for the night.'), h('div', { class: 'card row' }, field('Night', date), field('Guests', guests), field('Layout', layout), h('label', { class: 'row' }, step, 'Step-free'), h('button', { class: 'primary', onclick: guard(() => findPage({ date: date.value, guests: guests.value, layout: layout.value, step_free: step.checked ? '1' : '' })) }, 'Search')), h('div', { class: 'rooms' }, d.rooms.map((r) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, r.name), badge(r.stage, tone[r.stage])), h('small', {}, `${r.area} · ${r.seated} seated, ${r.standing} standing · until ${r.ends}${r.step_free ? ' · step-free' : ''}`), h('p', {}, r.about), h('b', {}, r.fee != null ? money(r.fee, d.currency) : `from ${money(r.weekday, d.currency)}`), h('button', { class: 'primary', onclick: ask(r) }, 'Enquire'))), !d.rooms.length && h('p', {}, 'Nothing fits that night. Try another, or fewer guests.'))))
}
async function enquiryPage(token, given) {
  const e = given ?? await api('/public/enquiry/' + token)
  swap(root, h('div', { class: 'page stack' }, lights(), h('div', { class: 'card stack' }, h('p', {}, e.site), h('h1', {}, e.ref), badge(e.state, tone[e.state]), h('b', {}, `${e.room}, ${e.date}`), h('p', {}, `${e.guests} ${e.layout} · finish by ${e.ends}`), h('p', {}, `Fee ${money(e.fee, e.currency)}; deposit ${money(e.deposit, e.currency)} ${e.deposit_in ? 'received' : 'to confirm'}`), e.hold_until && ['held', 'offered'].includes(e.state) && h('p', {}, `Held until ${e.hold_until}`), e.reply && h('p', {}, e.reply), e.canWithdraw && h('button', { onclick: guard(async () => { if (confirm('Withdraw the enquiry?')) await enquiryPage(token, await api(`/public/enquiry/${token}/withdraw`, 'POST', {})) }) }, 'Withdraw'))))
}
async function hostPage(token, given) {
  const d = given ?? await api('/public/host/' + token)
  const send = async (body) => hostPage(token, await api('/public/host/' + token, 'POST', body))
  const answer = (e, action) => () => { const x = dialog(`${action === 'offer' ? 'Accept' : 'Decline'} ${e.ref}`, form([field(action === 'offer' ? 'Anything to tell them' : 'Why not?', input('reply', { required: action === 'decline' }))], action === 'offer' ? 'Accept' : 'Decline', async (v) => { await send({ action, enquiry: e.id, reply: v.reply }); x.close() })) }
  const date = input('date', { type: 'date', value: d.today, min: d.today })
  swap(root, h('div', { class: 'page stack' }, h('p', {}, d.site), h('h1', {}, d.name), h('div', { class: 'card' }, h('h2', {}, 'Enquiries'), table(['Night', 'Who', 'Guests', 'For', 'State', ''], d.enquiries.map((e) => tr([e.date, e.name, `${e.guests} ${e.layout}`, e.occasion, badge(e.state, tone[e.state]), e.state === 'held' ? h('div', { class: 'row' }, h('button', { class: 'primary', onclick: answer(e, 'offer') }, 'Accept'), h('button', { onclick: answer(e, 'decline') }, 'Decline')) : ''])), 'No enquiries yet.')), h('div', { class: 'card stack' }, h('h2', {}, 'Nights you are not free'), h('div', { class: 'row' }, d.blocked.map((x) => h('button', { onclick: guard(() => send({ action: 'free', date: x })) }, `${x} ✕`))), h('div', { class: 'row' }, field('Night', date), h('button', { onclick: guard(() => send({ action: 'block', date: date.value })) }, 'Block it')))))
}

const screens = {
  desk: { label: 'Bookings', async render(state) {
    const d = await api('/desk')
    const post = (path) => guard(async () => { await api(path, 'POST', {}); await state.show() })
    return [head('Bookings', h('a', { href: '/?find', target: '_blank' }, 'Search page')), table(['Night', 'Ref', 'Room', 'Who', 'Guests', 'State', 'Fee', ''], d.enquiries.map((e) => tr([e.date, e.ref, e.room_name, `${e.name}, ${e.email}`, `${e.guests} ${e.layout}`, badge(e.state === 'held' || e.state === 'offered' ? `${e.state} to ${e.hold_until}` : e.state, tone[e.state]), money(e.fee, d.currency), h('div', { class: 'row' }, e.state === 'offered' && h('button', { class: 'primary', onclick: post(`/enquiries/${e.id}/deposit`) }, `Deposit ${money(e.deposit, d.currency)}`), e.state === 'confirmed' && !e.balance_in && h('button', { onclick: post(`/enquiries/${e.id}/balance`) }, `Balance ${money(e.fee - e.deposit, d.currency)}`), ['held', 'offered', 'confirmed'].includes(e.state) && h('button', { onclick: guard(async () => { if (confirm('Cancel it?')) await post(`/enquiries/${e.id}/cancel`)() }) }, 'Cancel'))])), 'No enquiries.')]
  } },
  rooms: { label: 'Rooms', owner: true, async render(state) {
    const d = await api('/desk')
    return [head('Rooms'), table(['Room', 'Area', 'Seated', 'Standing', 'Week / weekend', 'Dates', 'Host page'], d.rooms.map((r) => tr([`${r.name}${r.listed ? '' : ' (hidden)'}`, r.area, r.seated, r.standing, `${money(r.weekday, d.currency)} / ${money(r.weekend, d.currency)}`, badge(r.stage, tone[r.stage]), h('a', { href: '/?host=' + r.token, target: '_blank' }, 'Open')])), 'No rooms.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Room', input('name', { required: true })), field('Area', input('area', { required: true })), field('Seated', input('seated', { type: 'number', value: 30 })), field('Standing', input('standing', { type: 'number', value: 50 })), field('Weekday fee', input('weekday', { type: 'number', step: '0.01', required: true })), field('Weekend fee', input('weekend', { type: 'number', step: '0.01', required: true }))), h('div', { class: 'row' }, field('Ends by', input('ends', { type: 'time', value: '23:00' })), field('Host email', input('host_email', { type: 'email', required: true })), h('label', { class: 'row' }, input('step_free', { type: 'checkbox' }), 'Step-free'), h('label', { class: 'row' }, input('hidden', { type: 'checkbox' }), 'Hide')), field('About', input('about', { required: true }))], 'Add or update room', async (v) => { await api('/rooms', 'POST', { ...v, seated: Number(v.seated), standing: Number(v.standing), weekday: toCents(v.weekday), weekend: toCents(v.weekend), step_free: !!v.step_free, hidden: !!v.hidden }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Site'), form([field('Name', input('site', { value: s.site, required: true })), h('div', { class: 'row' }, field('Hold, days', input('holdDays', { type: 'number', value: s.holdDays })), field('Deposit %', input('depositPercent', { type: 'number', value: s.depositPercent })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Venuescout', screens, load: async () => { const s = await api('/settings'); return { title: s.site, ...s } } })
guard(() => (q.has('find') ? findPage() : q.has('enquiry') ? enquiryPage(q.get('enquiry')) : q.has('host') ? hostPage(q.get('host')) : app.show()))()
