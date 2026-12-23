import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const tooth = () => { const d = h('div', { class: 'arch', 'aria-hidden': 'true' }); d.innerHTML = '<svg viewBox="0 0 200 220"><path d="M60 24c20-8 24 8 40 8s20-16 40-8c34 14 30 60 18 90-10 24-6 82-28 82-18 0-10-56-30-56s-12 56-30 56c-22 0-18-58-28-82-12-30-16-76 18-90z"/><path class="shine" d="M58 52c-8 8-10 20-6 34"/></svg>'; return d }

async function site() {
  const p = await api('/public/practice')
  const times = h('div', { class: 'times', role: 'radiogroup', 'aria-label': 'Times' })
  const treatment = select('treatment', p.treatments.map((t) => [t.id, `${t.name} · ${t.minutes} min`]), p.treatments[0].id)
  const date = input('date', { type: 'date', min: p.today })
  let time = ''
  const load = guard(async () => { time = ''; if (!date.value) return times.replaceChildren(h('p', { class: 'muted' }, 'Pick a day to see times.')); const { slots } = await api(`/public/slots?treatment=${treatment.value}&date=${date.value}`); times.replaceChildren(...(slots.length ? slots.map((s) => h('button', { type: 'button', role: 'radio', 'aria-checked': 'false', onclick: (e) => { time = s; times.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b === e.target))) } }, s)) : [h('p', { class: 'muted' }, 'Nothing free that day. Try another.')])) })
  treatment.addEventListener('change', load); date.addEventListener('change', load); load()
  const booking = h('div', {})
  booking.append(form([field('Treatment', treatment), field('Day', date), times, field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('What is wrong, or what worries you?', h('textarea', { name: 'worry', rows: 3 })), h('fieldset', {}, h('legend', {}, 'What helps you'), p.signals.map((s) => h('label', { class: 'tick' }, h('input', { type: 'checkbox', name: 'signal', value: s }), s)))], 'Ask for this time', async (v) => { if (!time) throw new Error('Choose a time first'); const r = await api('/public/visits', 'POST', { ...v, time, signals: [...booking.querySelectorAll('input[name=signal]:checked')].map((x) => x.value) }); location.href = `/?visit=${r.token}` }))
  swap(root, h('div', { class: 'site' },
    h('aside', {}, h('a', { href: '#treatments' }, 'Treatments'), h('a', { href: '#how' }, 'How it goes'), h('a', { href: '#book' }, 'Book')),
    h('section', { class: 'hero' }, h('div', {}, h('p', { class: 'eyebrow' }, p.practice), h('h1', {}, 'Calm care for nervous teeth'), h('p', {}, 'A two-chair practice that books long appointments, explains every step and stops whenever you raise a hand.'), h('a', { class: 'cta', href: '#book' }, 'Book a visit'), h('p', { class: 'muted' }, `Or call ${p.phone}`)), tooth()),
    h('section', { id: 'treatments' }, h('h2', {}, 'Treatments'), h('div', { class: 'menu' }, p.treatments.map((t, i) => h('div', { class: 'line', style: `--i:${i}` }, h('span', {}, h('strong', {}, t.name), h('small', {}, `${t.area} · ${t.minutes} minutes`)), h('b', {}, `from ${money(t.price, p.currency)}`))))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Tell us what is wrong', 'We confirm a time', 'Come in and relax'].map((s) => h('li', {}, s)))),
    h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Book a visit'), booking),
    h('footer', {}, h('a', { href: '/?admin' }, 'Practice sign-in'))))
}

async function visitPage(token) {
  const v = await api('/public/visit/' + token)
  swap(root, h('div', { class: 'site narrow stack' }, h('h1', {}, v.practice), h('div', { class: 'card stack' }, h('h2', {}, `${v.date} at ${v.time}`), h('p', {}, v.treatment), badge(v.state, v.state === 'confirmed' ? 'good' : v.state === 'cancelled' ? 'bad' : 'warn'), v.signals.map((s) => h('p', { class: 'muted' }, `✓ ${s}`)), v.canCancel ? h('button', { onclick: guard(async () => { if (!confirm('Cancel this visit?')) return; await api(`/public/visit/${token}/cancel`, 'POST', {}); await visitPage(token) }) }, 'Cancel visit') : h('p', { class: 'muted' }, `To change it, call ${v.phone}.`)), h('p', { class: 'muted' }, 'Keep this page address to check back.'), h('a', { href: '/' }, 'Back to the practice')))
}

const visitCard = (v, state, extra) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${v.time} · chair ${v.chair} · ${v.name}`), badge(v.state, v.state === 'seen' ? 'good' : v.state === 'missed' ? 'bad' : 'warn')), h('p', {}, `${v.date} · ${v.treatment_name}`), v.worry && h('p', { class: 'worry' }, v.worry), v.signals.length > 0 && h('p', { class: 'muted' }, v.signals.join(' · ')), h('div', { class: 'row' }, extra.map(([label, what]) => h('button', { class: what === 'cancel' ? 'ghost' : 'primary', onclick: guard(async () => { if (what === 'cancel' && !confirm('Cancel this visit?')) return; await api(`/visits/${v.id}`, 'POST', { what }); await state.show() }) }, label))))
const actions = (v, today) => v.state === 'asked' ? [['Confirm', 'confirm'], ['Cancel', 'cancel']] : v.state === 'confirmed' ? [...(v.date <= today ? [['Seen', 'seen'], ['Did not come', 'missed']] : []), ['Cancel', 'cancel']] : []

const admin = () => shell({ root, appName: 'Larkspur Dental', screens: {
  diary: { label: 'Diary', async render(state) {
    const d = await api('/diary' + (state.date ? `?date=${state.date}` : ''))
    const date = input('date', { type: 'date', value: d.date, 'aria-label': 'Day' })
    date.addEventListener('change', () => { state.date = date.value; state.show() })
    return [head('Diary', date), d.day.map((v) => visitCard(v, state, actions(v, d.today))), !d.day.length && h('p', { class: 'muted' }, 'Nothing booked this day.')]
  } },
  asked: { label: 'To confirm', async render(state) {
    const d = await api('/diary')
    return [head('To confirm'), d.asked.map((v) => visitCard(v, state, actions(v, d.today))), !d.asked.length && h('p', { class: 'muted' }, 'All confirmed.'), h('h2', {}, 'Recalls due'), d.recalls.map((r) => h('p', {}, `${r.name} · ${r.treatment} due ${r.due} · ${r.email}`)), !d.recalls.length && h('p', { class: 'muted' }, 'None due.')]
  } },
  prices: { label: 'Treatments', async render(state) {
    const d = await api('/diary')
    const own = state.me.role === 'owner'
    return [head('Treatments'), h('div', { class: 'card' }, d.treatments.map((t) => h('div', { class: 'row between' }, `${t.name} · ${t.minutes} min · ${money(t.price, d.currency)}`, own && h('button', { class: 'ghost', 'aria-label': `Remove ${t.name}`, onclick: guard(async () => { if (confirm(`Remove ${t.name}?`)) { await api(`/treatments/${t.id}`, 'DELETE'); await state.show() } }) }, 'Remove')))), own && h('div', { class: 'card' }, form([field('Name', input('name', { required: true })), field('Area', select('area', [['General', 'General'], ['Cosmetic', 'Cosmetic'], ['Children', 'Children']], 'General')), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Minutes', input('minutes', { type: 'number', value: 45 }))], 'Save treatment', async (v) => { await api('/treatments', 'POST', { ...v, price: toCents(v.price) }); await state.show() }))]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('visit')) guard(() => visitPage(q.get('visit')))()
else guard(site)()
