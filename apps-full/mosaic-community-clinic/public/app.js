import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })

async function site() {
  const s = await api('/public/clinic')
  const result = h('div', { 'aria-live': 'assertive' })
  const work = ['Individual counselling', 'Couples sessions', 'Young people', 'Bereavement group', 'Anxiety course', 'Online session', 'Evening slot', 'Low cost place']
  const pounds = (n) => n / 100
  swap(root, h('div', { class: 'site' },
    h('main', {},
      h('p', { class: 'help', role: 'note' }, s.help),
      h('section', { class: 'stacked' }, h('div', { class: 'tiles', 'aria-hidden': 'true' }, Array.from({ length: 9 }, (_, i) => h('i', { style: `--i:${i}` }))), h('h1', {}, 'Same week counselling, honest fees'), h('p', {}, 'A counselling service with sliding fees, registered practitioners and no long silence after you write.'), h('a', { class: 'cta', href: '#ask' }, 'Request a session')),
      h('div', { class: 'marquee', 'aria-hidden': 'true' }, h('div', {}, work.concat(work).map((w) => h('span', {}, w)))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['A short first call', 'Matched counsellor', 'Review at six sessions'].map((x) => h('li', {}, x)))),
      h('section', { id: 'ask', class: 'card' }, h('h2', {}, 'Request a session'), h('p', { class: 'muted' }, `One to one ${money(s.bands.one[0], s.currency)} to ${money(s.bands.one[1], s.currency)}, couples ${money(s.bands.couple[0], s.currency)} to ${money(s.bands.couple[1], s.currency)}. You choose.${s.lowOpen ? '' : ' Low cost places are full this month.'}`), form([field('Looking for', select('kind', s.kinds.map((k) => [k, k]))), field('Fee you can manage, per session', input('fee', { type: 'number', min: 15, max: 90, value: 35, required: true })), h('label', { class: 'row' }, input('evenings', { type: 'checkbox' }), 'Evenings only'), field('In a few words, what brings you?', h('textarea', { name: 'about', rows: 4, required: true })), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true })), field('How may we contact you safely?', input('safe', { required: true, placeholder: 'text first, no voicemail' }))], 'Send', async (v) => { const r = await api('/public/requests', 'POST', { ...v, fee: Math.round(v.fee * 100), evenings: !!v.evenings }); swap(result, h('div', { class: 'card' }, r.urgent && h('p', { class: 'error' }, r.help), h('p', {}, 'Thank you. We will be in touch this week. '), h('a', { href: `/?me=${r.token}` }, 'Your private page'))) }), result),
      h('footer', {}, h('a', { href: '/?admin' }, 'Practitioner sign-in'))),
    h('nav', { class: 'dock', 'aria-label': 'Sections' }, h('a', { href: '#how' }, 'How'), h('a', { href: '#ask' }, 'Request'), h('a', { href: `tel:${s.phone}` }, 'Ring'))))
}

async function mePage(token, given) {
  const p = given ?? await api('/public/me/' + token)
  const post = async (body) => mePage(token, await api('/public/me/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, p.clinic), h('p', { class: 'help' }, p.help), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, p.name), badge({ new: 'we will ring this week', matched: `with ${p.counsellor}`, closed: 'closed' }[p.state], p.state === 'closed' ? '' : 'good')), h('p', {}, `${p.kind} · ${money(p.fee, p.currency)} a session`)),
    p.sessions.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Your sessions'), p.sessions.map((s) => h('div', { class: 'row between' }, `${day(s.date)} ${s.time} · ${s.how}`, s.canCancel ? h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this session?')) await post({ what: 'cancel', session: s.id }) }) }, 'Cancel') : badge(s.state, s.state === 'attended' ? 'good' : '')))),
    p.state !== 'closed' && h('div', { class: 'card' }, form([field('Change your fee', input('fee', { type: 'number', min: p.band[0] / 100, max: p.band[1] / 100, value: p.fee / 100 }))], 'Update', (v) => post({ what: 'fee', fee: Math.round(v.fee * 100) }))),
    p.state !== 'closed' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Stop counselling and close your file?')) await post({ what: 'leave' }) }) }, 'Stop here'), h('p', { class: 'muted' }, `Ring ${p.phone} about anything.`)))
}

function card(p, state, d) {
  const post = async (body) => { await api(`/people/${p.id}`, 'POST', body); await state.show() }
  if (p.hidden) return h('div', { class: 'card row between' }, `${p.name} · with ${p.counsellor_name}`, badge('private'))
  const [lo] = [p.fee]
  return h('details', { class: 'card', open: state.open === p.id, ontoggle: (e) => { if (e.target.open) state.open = p.id } }, h('summary', {}, `${p.name} · ${p.kind} `, badge(p.state === 'new' ? 'waiting' : `with ${p.counsellor_name}`, p.state === 'new' ? 'warn' : 'good'), p.urgent ? badge('urgent', 'bad') : null), h('p', {}, p.about), h('p', { class: 'muted' }, `${p.phone} · ${p.contact} · safe contact: ${p.safe} · ${money(lo, d.currency)}${p.evenings ? ' · evenings' : ''}`), p.review && h('p', {}, `Review: ${p.review}`),
    p.state === 'new' && h('button', { class: 'primary', onclick: guard(() => post({ what: 'take' })) }, `Take on ${p.name}`),
    p.state === 'matched' && p.mine && [p.sessions.map((s) => h('div', { class: 'stack session' }, h('div', { class: 'row between' }, `${day(s.date)} ${s.time} · ${s.how} · ${money(s.fee, d.currency)}`, badge(s.state)), s.note && h('p', {}, s.note), s.state === 'booked' && s.date <= d.today && form([field('Private note', h('textarea', { name: 'note', rows: 3 })), field('Result', select('result', [['attended', 'Attended'], ['missed', 'Missed']]))], 'Save session', (v) => post({ what: 'mark', session: s.id, ...v })), !s.paid && s.state !== 'booked' && s.state !== 'cancelled' && h('button', { class: 'ghost', onclick: guard(() => post({ what: 'paid', session: s.id })) }, 'Fee received'))),
      form([h('div', { class: 'row' }, field('Date', input('date', { type: 'date', min: d.today, value: d.today })), field('Time', input('time', { type: 'time', required: true })), field('How', select('how', [['In person', 'In person'], ['Online', 'Online']])))], 'Book session', (v) => post({ what: 'session', ...v })),
      p.attended >= 6 && !p.review && form([field('Six session review: what did you agree?', input('review', { required: true }))], 'Save review', (v) => post({ what: 'review', ...v }))],
    (p.state === 'new' || p.mine) && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Close this file?')) await post({ what: 'close' }) }) }, 'Close file'))
}

const admin = () => shell({ root, appName: 'Mosaic Community Clinic', screens: {
  people: { label: 'Caseload', async render(state) { const d = await api('/caseload'); return [head('Caseload'), d.people.map((p) => card(p, state, d)), !d.people.length && h('p', { class: 'muted' }, 'No one waiting.')] } },
  week: { label: 'Diary', async render() { const d = await api('/caseload'); const list = d.people.flatMap((p) => (p.sessions ?? []).filter((s) => s.state === 'booked').map((s) => ({ ...s, name: p.name }))).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)); return [head('Diary'), list.map((s) => h('div', { class: 'card row between' }, `${day(s.date)} ${s.time} · ${s.name}`, badge(s.how))), !list.length && h('p', { class: 'muted' }, 'No sessions booked.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('me')) guard(() => mePage(q.get('me')))()
else guard(site)()
