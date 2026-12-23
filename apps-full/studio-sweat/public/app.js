import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, adminCards, shell } from '/ui.js'

const root = $('#root')
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const tone = { open: 'good', filling: 'warn', waitlist: 'bad' }
const dayName = (d) => `${DAYS[new Date(d + 'T12:00:00Z').getUTCDay()]} ${d.slice(8)}`
const ring = (taken, mats) => h('div', { class: 'ring', style: `--p:${Math.min(100, (taken / mats) * 100)}` }, h('b', {}, `${taken}/${mats}`))

async function timetable(token) {
  const w = await api('/public/week')
  const me = token && await api('/public/me/' + token)
  const send = async (body) => { const r = await api('/public/me/' + token, 'POST', body); if (body.action !== 'cancel') toast(r.waiting ? 'You are on the waitlist' : 'Mat claimed'); else toast(r.refunded ? 'Cancelled, credit returned' : 'Cancelled'); await timetable(token) }
  const join = () => { const d = dialog('First class on us', form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Join', async (v) => { const r = await api('/public/join', 'POST', v); d.close(); location.search = '?me=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, w.studio), me ? h('div', { class: 'card stack' }, h('b', {}, `${me.name} · ${me.credits} class(es), to ${me.expires}`), h('small', {}, `Cancel more than ${me.lateHours} hours ahead to keep your credit.`), me.mats.map((x) => h('div', { class: 'row' }, h('span', {}, `${dayName(x.date)} ${x.time} ${x.name}`), badge(x.state, x.state === 'booked' ? 'good' : 'warn'), ['booked', 'waiting'].includes(x.state) && h('button', { onclick: guard(() => send({ action: 'cancel', mat: x.id })) }, 'Cancel')))) : h('button', { class: 'primary', onclick: join }, 'Join'), h('div', { class: 'classes' }, w.classes.map((c, i) => h('article', { class: 'class', style: `--i:${i}` }, ring(c.mats - c.left, c.mats), h('div', { class: 'stack' }, h('b', {}, `${dayName(c.date)} · ${c.time}`), h('span', {}, `${c.name} with ${c.teacher}`), badge(c.left ? `${c.left} mats` : 'waitlist', tone[c.stage]), me && !me.mats.some((x) => x.class === c.id && ['booked', 'waiting'].includes(x.state)) && h('button', { class: 'primary', onclick: guard(() => send({ class: c.id })) }, c.left ? 'Claim mat' : 'Join waitlist')))))))
}

const screens = {
  week: { label: 'This week', async render(state) {
    const d = await api('/studio')
    const open = (c) => async () => { const full = await api('/classes/' + c.id); const x = dialog(`${c.name} · ${c.date} ${c.time}`, h('div', { class: 'stack' }, table(['Name', '', ''], full.register.map((r) => tr([r.name, badge(r.state, r.state === 'attended' ? 'good' : r.state === 'waiting' ? 'warn' : ''), c.date === d.today && ['booked', 'attended', 'missed'].includes(r.state) ? h('div', { class: 'row' }, [true, false].map((came) => h('button', { onclick: guard(async () => { await api('/mats/' + r.id, 'POST', { came }); x.close(); await state.show(); await open(c)() }) }, came ? 'Here' : 'Missed'))) : ''])), 'No mats claimed.'), state.me.role === 'owner' && h('button', { onclick: guard(async () => { if (confirm('Cancel this class and give credits back?')) { await api(`/classes/${c.id}/off`, 'POST', {}); x.close(); await state.show() } }) }, 'Cancel class'))) }
    return [head('This week', h('a', { href: '/?timetable', target: '_blank' }, 'Timetable page')), h('div', { class: 'classes' }, d.classes.map((c, i) => h('button', { class: 'class', style: `--i:${i}`, onclick: guard(open(c)) }, ring(c.booked, c.mats), h('div', { class: 'stack' }, h('b', {}, `${dayName(c.date)} · ${c.time}`), h('span', {}, `${c.name} · ${c.teacher}`), c.waiting > 0 && badge(`${c.waiting} waiting`, 'warn')))), !d.classes.length && h('p', {}, 'Add classes to the timetable.'))]
  } },
  members: { label: 'Members', async render(state) {
    const d = await api('/studio')
    return [head('Members'), table(['Name', 'Classes left', 'Expires', 'Attended', ''], d.members.map((m) => tr([m.name, badge(String(m.usable), m.usable ? 'good' : 'bad'), m.expires, m.attended, h('div', { class: 'row' }, h('button', { onclick: guard(async () => { const n = prompt(`Classes to add for ${m.name}`, 10); if (n) { await api(`/members/${m.id}/pack`, 'POST', { credits: Number(n) }); await state.show() } }) }, 'Sell pack'), h('a', { href: '/?me=' + m.token, target: '_blank' }, 'Their page'))])), 'No members yet.')]
  } },
  timetable: { label: 'Timetable', owner: true, async render(state) {
    const d = await api('/studio')
    return [head('Weekly timetable'), table(['Day', 'Time', 'Class', 'Teacher', 'Mats'], d.slots.map((s) => tr([DAYS[s.weekday], s.time, s.name, s.teacher, s.mats])), 'Empty.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Day', select('weekday', DAYS.map((n, i) => [i, n]), 1)), field('Time', input('time', { type: 'time', value: '07:00' })), field('Class', input('name', { required: true })), field('Teacher', input('teacher', { required: true })), field('Mats', input('mats', { type: 'number', value: 12 })))], 'Add or update', async (v) => { await api('/slots', 'POST', { ...v, weekday: Number(v.weekday), mats: Number(v.mats) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Studio'), form([field('Name', input('studio', { value: s.studio, required: true })), h('div', { class: 'row' }, field('Late cancel, hours', input('lateHours', { type: 'number', value: s.lateHours })), field('Pack valid, days', input('packDays', { type: 'number', value: s.packDays })), field('Free classes on joining', input('trial', { type: 'number', value: s.trial })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Studio Sweat', screens, load: async () => { const s = await api('/settings'); return { title: s.studio, ...s } } })
guard(() => (q.has('timetable') ? timetable() : q.has('me') ? timetable(q.get('me')) : app.show()))()
