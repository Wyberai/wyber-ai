import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const sprig = () => { const d = h('div', { class: 'sprig', 'aria-hidden': 'true' }); d.innerHTML = '<svg viewBox="0 0 200 180"><path d="M100 175C100 120 92 80 104 20"/>' + [0, 1, 2, 3, 4].map((i) => `<ellipse cx="${100 - 30}" cy="${145 - i * 28}" rx="30" ry="12" transform="rotate(28 70 ${145 - i * 28})" style="--i:${i}"/><ellipse cx="${100 + 32}" cy="${135 - i * 28}" rx="30" ry="12" transform="rotate(-28 132 ${135 - i * 28})" style="--i:${i + .5}"/>`).join('') + '</svg>'; return d }
const slotField = (slots) => field('Time', select('slot', slots.map((s) => [`${s.date}|${s.time}`, `${day(s.date)} at ${s.time}`])))
const split = (v) => { const [date, time] = v.slot.split('|'); return { ...v, date, time } }

async function site() {
  const s = await api('/public/practice')
  const work = ['First consultation', 'Follow up', 'Sleep support', 'Digestion review', 'Tea blending', 'Workshop', 'Foraging walk', 'Repeat blend']
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'side', 'aria-label': 'Sections' }, h('strong', {}, s.practice), h('a', { href: '#help' }, 'Help with'), h('a', { href: '#how' }, 'How'), h('a', { href: '#book' }, 'Book')),
    h('main', {},
      h('section', { class: 'centre' }, sprig(), h('h1', {}, 'Plants with careful advice'), h('p', {}, 'A qualified herbalist who asks about your prescriptions first and refers you on when that is wiser.'), h('a', { class: 'cta', href: '#book' }, 'Book a consultation'), h('p', { class: 'muted' }, `First visit ${money(s.first, s.currency)}, follow up ${money(s.follow, s.currency)}`)),
      h('section', { id: 'help' }, h('h2', {}, 'What we do'), h('div', { class: 'marquee' }, h('div', {}, work.concat(work).map((w, i) => h('span', { 'aria-hidden': String(i >= work.length) }, w))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Full history first', 'A blend made for you', 'Review after a month'].map((x) => h('li', {}, x)))),
      h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Your history first'), h('p', { class: 'muted' }, 'If you have chest pain, are bleeding or feel unsafe, ring 999 or your doctor now.'), form([field('Where', select('how', s.how.map((x) => [x, x]))), slotField(s.slots), field('What is going on?', h('textarea', { name: 'history', rows: 4, required: true })), field('Medicines, including the pill and supplements', input('medicines', { placeholder: 'none' })), field('Allergies', input('allergies', { placeholder: 'none' })), h('label', { class: 'row' }, input('pregnant', { type: 'checkbox' }), 'I am pregnant or breastfeeding'), field('Your name', input('name', { required: true })), field('Date of birth', input('born', { type: 'date', required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true })), h('label', { class: 'row' }, input('consent', { type: 'checkbox', required: true }), 'You may keep my history to look after me')], 'Book', async (v) => { const x = split(v); const r = await api('/public/clients', 'POST', { ...x, medicines: /^none$/i.test(x.medicines.trim()) ? '' : x.medicines, allergies: /^none$/i.test(x.allergies.trim()) ? '' : x.allergies, pregnant: !!x.pregnant, consent: !!x.consent }); location.href = `/?client=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Practitioner sign-in')))))
}

async function clientPage(token, given) {
  const c = given ?? await api('/public/client/' + token)
  const post = async (body) => clientPage(token, await api('/public/client/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, c.practice), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, c.name), badge({ booked: 'booked', care: 'in our care', referred: 'see your doctor' }[c.state], c.state === 'referred' ? 'bad' : 'good')), c.date && h('p', {}, `${c.how}, ${day(c.date)} at ${c.time}`), c.state === 'referred' && h('p', { class: 'error' }, c.referral)),
    c.blends.map((b) => h('div', { class: 'card stack' }, h('h2', {}, b.herbs), h('p', {}, b.directions), h('p', { class: 'muted' }, `${money(b.price, c.currency)} · review from ${day(b.review)}${b.sent ? ` · sent ${day(b.sent)}` : ' · being made'}`), b.asked ? badge('repeat asked for', 'warn') : b.repeats > 0 && b.sent ? h('button', { onclick: guard(() => post({ what: 'repeat', blend: b.id })) }, `Ask for a repeat (${b.repeats} left)`) : null)),
    c.state !== 'booked' && c.blends.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'How are you?'), c.checkins.map((x) => h('p', {}, `${day(x.date)} · ${x.score}/10 ${x.note}`)), form([field('Today out of ten', input('score', { type: 'number', min: 1, max: 10, required: true })), field('Anything to say', input('note'))], 'Save', (v) => post({ what: 'checkin', ...v }))),
    h('div', { class: 'card' }, form([field('Has a prescription changed? List your medicines', input('medicines', { value: c.medicines, required: true }))], 'Update', (v) => post({ what: 'medicines', ...v }))),
    c.slots.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Book a review'), form([slotField(c.slots)], 'Book review', (v) => post({ what: 'follow', ...split(v) }))), h('p', { class: 'muted' }, `Stop and ring ${c.phone} if anything disagrees with you.`)))
}

function card(c, state, d) {
  const post = async (body) => { await api(`/clients/${c.id}`, 'POST', body); await state.show() }
  const picked = new Set()
  return h('details', { class: 'card', open: state.open === c.id, ontoggle: (e) => { if (e.target.open) state.open = c.id } }, h('summary', {}, `${c.name} · ${c.date ? `${day(c.date)} ${c.time}` : c.how} `, badge(c.state, c.state === 'referred' ? 'bad' : 'good'), c.flags.length ? badge(`${c.flags.length} to check`, 'warn') : null, c.reviewDue ? badge('review due', 'warn') : null), h('p', { class: 'muted' }, `${c.phone} · ${c.email} · born ${c.born}`), h('p', {}, c.history), c.flags.map((f) => h('p', { class: 'error' }, f)), c.blends.map((b) => h('p', {}, `${b.date} · ${b.herbs} · ${b.directions}${b.checked ? ` · checked: ${b.checked}` : ''}${b.asked ? ' · repeat asked' : ''}`)), c.checkins.map((x) => h('p', { class: 'muted' }, `${x.date} · ${x.score}/10 ${x.note}`)),
    c.state !== 'referred' && form([h('fieldset', {}, h('legend', {}, 'Herbs'), d.herbs.map((x) => h('label', { class: 'herb', title: x.caution }, h('input', { type: 'checkbox', onchange: (e) => { if (e.target.checked) picked.add(x.name); else picked.delete(x.name) } }), x.name, x.caution ? h('small', {}, x.caution) : null))), field('Directions', input('directions', { required: true })), field('How you checked any cautions', input('checked')), h('div', { class: 'row' }, field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Weeks', input('weeks', { type: 'number', min: 1, max: 12, value: 4 })), field('Repeats allowed', input('repeats', { type: 'number', min: 0, max: 6, value: 1 })))], 'Write blend', (v) => post({ what: 'blend', ...v, herbs: [...picked], price: toCents(v.price) })),
    c.blends.some((b) => !b.sent || b.asked) && c.state !== 'referred' && h('button', { onclick: guard(() => post({ what: 'sent' })) }, 'Blend sent'),
    c.state === 'referred' ? h('button', { onclick: guard(async () => { if (confirm('Has their doctor cleared this?')) await post({ what: 'lift' }) }) }, 'Lift referral') : form([field('Refer to a doctor, saying why', input('referral', { required: true }))], 'Refer', (v) => post({ what: 'refer', ...v })))
}

const admin = () => shell({ root, appName: 'Pennyroyal Herbalist', screens: {
  clients: { label: 'Clients', async render(state) { const d = await api('/dispensary'); return [head('Clients'), d.clients.map((c) => card(c, state, d)), !d.clients.length && h('p', { class: 'muted' }, 'No clients yet.')] } },
  herbs: { label: 'Dispensary', async render(state) { const d = await api('/dispensary'); return [head('Dispensary'), d.herbs.map((x) => h('div', { class: 'card' }, h('strong', {}, x.name), h('p', { class: 'muted' }, x.caution || 'No caution recorded'))), state.user?.role !== 'staff' && h('div', { class: 'card' }, form([field('Herb', input('name', { required: true })), field('Caution', input('caution'))], 'Save herb', async (v) => { await api('/herbs', 'POST', v); await state.show() }))] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('client')) guard(() => clientPage(q.get('client')))()
else guard(site)()
