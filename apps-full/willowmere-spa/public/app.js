import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
const ripples = () => h('div', { class: 'pool', 'aria-hidden': 'true' }, Array.from({ length: 4 }, (_, i) => h('i', { style: `--i:${i}` })))

async function site() {
  const s = await api('/public/spa')
  const ritual = select('ritual', s.rituals.map((r) => [r.id, r.name])), date = input('date', { type: 'date', min: s.from, max: s.to, value: s.from }), slot = h('select', { name: 'start', 'aria-label': 'Time', required: true })
  const load = guard(async () => { const r = await api(`/public/times?ritual=${ritual.value}&date=${date.value}`); slot.replaceChildren(...r.times.map((t) => h('option', { value: t.start }, t.label))); if (!r.times.length) slot.replaceChildren(h('option', { value: '' }, 'Nothing free that day')) })
  ritual.addEventListener('change', load); date.addEventListener('change', load); load()
  const card = (r, hidden) => h('button', { class: 'ritual', tabindex: hidden ? '-1' : '0', 'aria-hidden': String(!!hidden), onclick: () => { ritual.value = r.id; load(); document.getElementById('book').scrollIntoView({ behavior: 'smooth' }) } }, h('strong', {}, r.name), h('span', {}, `${r.minutes} minutes`), h('b', {}, money(r.price, s.currency)))
  swap(root, h('div', { class: 'site' },
    h('aside', {}, h('strong', {}, s.spa), h('a', { href: '#rituals' }, 'Rituals'), h('a', { href: '#how' }, 'Your visit'), h('a', { href: '#book' }, 'Reserve'), h('span', {}, s.phone)),
    h('main', {},
      h('section', { class: 'centre' }, ripples(), h('h1', {}, 'Two hours with nothing to answer'), h('p', {}, 'A quiet day spa in a walled garden with a warm pool and phones left in the locker.'), h('a', { class: 'cta', href: '#book' }, 'Reserve your time')),
      h('section', { id: 'rituals' }, h('h2', {}, 'Rituals'), h('div', { class: 'marquee' }, h('div', {}, s.rituals.map((r) => card(r)), s.rituals.map((r) => card(r, true))))),
      h('section', { id: 'how' }, h('h2', {}, 'Your visit'), h('ol', { class: 'steps' }, ['Choose a ritual', 'Arrive early for the pool', 'Leave slowly'].map((x) => h('li', {}, x)))),
      h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Reserve your time'), form([field('Ritual', ritual), field('Date', date), field('Time', slot), field('Anything your therapist should know', input('health', { maxlength: 600 })), h('label', { class: 'row' }, input('pregnant', { type: 'checkbox' }), 'I am pregnant'), field('Gift voucher code', input('voucher', { autocomplete: 'off' })), field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Reserve', async (v) => { if (!v.start) throw new Error('Pick a day with a free time'); const r = await api('/public/visits', 'POST', { ...v, pregnant: !!v.pregnant }); location.href = `/?visit=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Team sign-in')))))
}

async function visitPage(token, given) {
  const v = given ?? await api('/public/visit/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, v.spa), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, v.ritual), badge(v.state, v.state === 'cancelled' ? 'bad' : 'good')), h('p', {}, `${day(v.date)} at ${v.time} · ${v.minutes} minutes`), h('p', {}, `Come from ${v.arrive} for the pool.`), h('p', {}, v.due ? `${money(v.due, v.currency)} to pay on the day.` : 'Paid by voucher.'), v.state === 'booked' && (v.late ? h('p', { class: 'muted' }, `Within 48 hours: to change, ring ${v.phone}.`) : h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel your visit?')) await visitPage(token, await api('/public/visit/' + token, 'POST', {})) }) }, 'Cancel')))))
}

const admin = () => shell({ root, appName: 'Willowmere Spa', screens: {
  diary: { label: 'Diary', async render(state) {
    if (!state.date) { const t = new Date(); t.setDate(t.getDate() + 1); state.date = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}` }
    const d = await api('/day/' + state.date)
    const pick = input('date', { type: 'date', value: d.date, 'aria-label': 'Day', onchange: (e) => { state.date = e.target.value; state.show() } })
    const post = (v, what) => guard(async () => { await api(`/visits/${v.id}`, 'POST', { what }); await state.show() })
    return [head('Diary'), pick, d.visits.map((v) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${v.time} · room ${v.room} · ${v.ritual} · ${v.name}`), badge(v.state, v.state === 'done' ? 'good' : 'warn')), h('p', {}, `${v.who} · ${v.minutes} min · ${money(v.due, d.currency)} to pay`), (v.pregnant === 1 || v.health) && h('p', { class: 'error' }, [v.pregnant ? 'Pregnant.' : '', v.health].join(' ')), v.state === 'booked' && h('div', { class: 'row' }, v.date <= d.today && h('button', { onclick: post(v, 'done') }, 'Done'), h('button', { class: 'ghost', onclick: () => { if (confirm('Cancel this visit?')) post(v, 'cancel')() } }, 'Cancel')))), !d.visits.length && h('p', { class: 'muted' }, 'Nothing booked that day.')]
  } },
  vouchers: { label: 'Vouchers', async render(state) {
    const d = await api('/vouchers')
    return [head('Gift vouchers'), h('div', { class: 'card' }, form([field('For', input('for', { required: true })), field('Amount', input('amount', { type: 'number', min: 5, value: 100 }))], 'Make voucher', async (v) => { const r = await api('/vouchers', 'POST', { for: v.for, amount: toCents(v.amount) }); alert(`Voucher code: ${r.code}`); await state.show() })), d.vouchers.map((v) => h('div', { class: 'card row between' }, `${v.code} · ${v.for_}`, `${money(v.balance, d.currency)} of ${money(v.amount, d.currency)}`))]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { const d = await api('/vouchers'); return [head('Admin'), h('div', { class: 'card' }, h('h2', {}, 'Who works when'), d.therapists.map((t) => form([field(`${t.name} (0 is Sunday)`, input('days', { value: t.days }))], 'Save', async (v) => { await api(`/therapists/${t.id}`, 'POST', v); await state.show() }))), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('visit')) guard(() => visitPage(q.get('visit')))()
else guard(site)()
