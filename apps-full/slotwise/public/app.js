import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'

const root = $('#root')
const pad = (n) => String(n).padStart(2, '0')
const clock = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`
const minutes = (t) => { const [a, b] = t.split(':').map(Number); return a * 60 + b }
const date = (iso) => new Date(iso + 'T12:00:00')
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const addDays = (s, n) => { const d = date(s); d.setDate(d.getDate() + n); return iso(d) }
const nice = (s, o = { weekday: 'long', day: 'numeric', month: 'long' }) => date(s).toLocaleDateString(undefined, o)
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
let currency = 'USD'
const money = (c) => new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(c / 100)
const guard = (fn) => async (...args) => { try { await fn(...args) } catch (e) { toast(e.message, true) } }

// ── Day and time picker, used to book and to change a booking ───────────
function picker(info, serviceId, staffId, onPick) {
  const times = h('div', { class: 'times', 'aria-live': 'polite' })
  const strip = h('div', { class: 'days' })
  let chosen = info.today
  const load = guard(async (d) => {
    chosen = d
    for (const b of strip.children) b.classList.toggle('on', b.dataset.day === d)
    times.replaceChildren(h('p', { class: 'muted' }, 'Checking…'))
    const free = await api(`/public/slots?service=${serviceId}&date=${d}&staff=${staffId ?? ''}`)
    if (chosen !== d) return
    times.replaceChildren(...(free.length
      ? free.map((s, i) => h('button', { style: `animation-delay:${Math.min(i, 20) * 15}ms`, title: 'With ' + s.staff, onclick: () => onPick(d, s) }, clock(s.start)))
      : [h('p', { class: 'muted' }, 'No free times this day. Try another.')]))
  })
  for (let i = 0; i < Math.min(info.daysAhead, 28); i++) {
    const d = addDays(info.today, i)
    strip.append(h('button', { 'data-day': d, 'aria-label': nice(d), onclick: () => load(d) }, nice(d, { weekday: 'short' }), h('br'), nice(d, { day: 'numeric', month: 'short' })))
  }
  load(chosen)
  return h('div', { class: 'stack' }, strip, times)
}

// ── Public booking ──────────────────────────────────────────────────────
async function booking() {
  const info = await api('/public')
  currency = info.currency
  document.title = 'Book at ' + info.business
  const pick = {}
  const page = (step, title, ...content) => swap(root, h('div', { class: 'book' },
    h('header', { class: 'row between' }, h('strong', {}, info.business), h('a', { href: '/?desk', class: 'muted' }, 'Staff')),
    h('div', { class: 'steps', 'aria-label': `Step ${step} of 4` }, [1, 2, 3, 4].map((n) => h('i', { class: n <= step ? 'on' : '' }))),
    h('h1', {}, title), ...content))
  const back = (fn) => h('div', {}, h('button', { class: 'ghost', onclick: fn }, '← Back'))
  const choice = (i, left, right, onclick) => h('button', { class: 'choice', style: `animation-delay:${i * 50}ms`, onclick }, h('span', {}, left), h('span', { class: 'muted' }, right))

  const services = () => page(1, 'What can we do for you?', ...info.services.map((s, i) => choice(i, h('strong', {}, s.name), `${s.minutes} min · ${money(s.price)}`, () => { pick.service = s; people() })))
  const people = () => page(2, 'Who would you like?', back(services),
    choice(0, h('strong', {}, 'Anyone free'), 'Most times to choose from', () => { pick.staff = null; when() }),
    ...info.staff.filter((p) => p.services.includes(pick.service.id)).map((p, i) => choice(i + 1, h('strong', {}, p.name), '', () => { pick.staff = p; when() })))
  const when = () => page(3, 'When suits you?', back(people), picker(info, pick.service.id, pick.staff?.id, (d, slot) => details(d, slot)))
  const details = (d, slot) => page(4, 'Your details', back(when),
    h('div', { class: 'card' }, h('strong', {}, pick.service.name), h('div', {}, `${nice(d)} at ${clock(slot.start)} with ${slot.staff}`), h('div', { class: 'muted' }, money(pick.service.price) + ', paid at the visit')),
    form([
      field('Your name', input('name', { required: true, autocomplete: 'name' })),
      field('Email', input('email', { required: true, type: 'email', autocomplete: 'email' })),
      field('Phone', input('phone', { type: 'tel', autocomplete: 'tel' })),
      field('Anything we should know?', h('textarea', { name: 'note', rows: 2 })),
    ], 'Book it', async (values) => {
      const made = await api('/public/book', 'POST', { ...values, serviceId: pick.service.id, staffId: slot.staffId, date: d, start: slot.start })
      done(made)
    }))
  const done = (made) => page(4, 'You are booked', h('div', { class: 'card stack' },
    h('p', {}, `${made.service} with ${made.staff}, ${nice(made.date)} at ${clock(made.start)}.`),
    h('p', { class: 'muted' }, `Keep this link to change or cancel, up to ${info.cancelHours} hours before.`),
    h('a', { href: '/?manage=' + made.token }, 'Manage my booking')), back(services))
  services()
}

async function manage(token) {
  const [info, b] = await Promise.all([api('/public'), api('/public/manage/' + token)])
  currency = info.currency
  const act = async (body, message) => { await api('/public/manage/' + token, 'POST', body); toast(message); await manage(token) }
  swap(root, h('div', { class: 'book' },
    h('strong', {}, info.business),
    h('h1', {}, b.status === 'cancelled' ? 'This booking is cancelled' : `See you ${nice(b.date, { weekday: 'long' })}`),
    h('div', { class: 'card' }, h('strong', {}, b.service), h('div', {}, `${nice(b.date)} at ${clock(b.start)} with ${b.staff}`), h('div', { class: 'muted' }, money(b.price))),
    b.changeable
      ? h('div', { class: 'stack' }, h('h2', {}, 'Choose a new time'), picker(info, b.serviceId, null, guard((d, s) => act({ date: d, start: s.start }, 'Your booking has moved'))),
        h('div', {}, h('button', { onclick: guard(async () => { if (confirm('Cancel this booking?')) await act({ cancel: true }, 'Cancelled') }) }, 'Cancel this booking')))
      : h('p', { class: 'muted' }, b.status === 'cancelled' ? '' : 'Online changes are closed for this visit. Please call us.'),
    h('a', { href: '/' }, 'Book another visit')))
}

// ── Staff desk ──────────────────────────────────────────────────────────
function signIn(needsOwner) {
  swap(root, h('div', { class: 'auth stack' },
    h('h1', {}, needsOwner ? 'Create the owner account' : 'Staff sign-in'),
    form([
      needsOwner && field('Your name', input('name', { required: true })),
      field('Email', input('email', { type: 'email', required: true, autocomplete: 'username' })),
      field('Password', input('password', { type: 'password', required: true, minlength: 8, autocomplete: needsOwner ? 'new-password' : 'current-password' })),
    ], needsOwner ? 'Create account' : 'Sign in', async (values) => { await api(needsOwner ? '/setup' : '/login', 'POST', values); await desk() }),
    h('a', { href: '/', class: 'muted' }, '← Booking page')))
}

function changePassword() {
  const d = dialog('Change password', form([
    field('Current password', input('current', { type: 'password', required: true, autocomplete: 'current-password' })),
    field('New password', input('next', { type: 'password', required: true, minlength: 8, autocomplete: 'new-password' })),
  ], 'Change it', async (v) => { await api('/password', 'POST', v); d.close(); toast('Password changed') }))
}

let view = 'calendar'
let shown = null

async function desk() {
  const me = await api('/me')
  if (!me.user) return signIn(me.needsOwner)
  const owner = me.user.role === 'owner'
  const cat = await api('/catalogue')
  currency = cat.currency
  shown ??= cat.today
  document.title = cat.business + ' desk'
  const main = h('main', {})
  const views = { calendar: 'Calendar', clients: 'Clients', ...(owner ? { services: 'Services', team: 'Team', reports: 'Reports', messages: 'Messages', settings: 'Settings' } : { team: 'Time off' }) }
  const nav = h('nav', {}, h('h2', {}, cat.business),
    Object.entries(views).map(([key, label]) => h('button', { class: view === key ? 'on' : 'ghost', onclick: () => { view = key; desk() } }, label)),
    h('button', { class: 'ghost', onclick: changePassword }, 'Password'),
    h('button', { class: 'ghost', onclick: guard(async () => { await api('/logout', 'POST', {}); await desk() }) }, 'Sign out'))
  const content = await screens[view]({ cat, owner, main })
  main.append(...[content].flat())
  swap(root, h('div', { class: 'desk' }, nav, main))
}

const title = (text, ...actions) => h('div', { class: 'row between' }, h('h1', {}, text), h('div', { class: 'row' }, actions))
const table = (heads, rows, empty) => rows.length
  ? h('div', { class: 'card scroll' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map((x) => h('th', {}, x)))), h('tbody', {}, rows)))
  : h('p', { class: 'card muted' }, empty)
const tr = (cells, onclick) => h('tr', onclick ? { onclick, tabindex: 0, style: 'cursor:pointer', onkeydown: (e) => e.key === 'Enter' && onclick() } : {}, cells.map((c) => h('td', {}, c)))
const badge = (s) => h('span', { class: 'badge' }, s.replace('_', '-'))

function newBooking(cat, preset = {}) {
  const services = cat.services.filter((s) => s.active)
  const d = dialog('New booking', form([
    field('Client name', input('name', { required: true })),
    field('Email', input('email', { type: 'email', required: true })),
    field('Phone', input('phone')),
    field('Service', select('serviceId', services.map((s) => [s.id, `${s.name} (${s.minutes} min)`]), services[0]?.id)),
    field('With', select('staffId', cat.staff.map((s) => [s.id, s.name]), preset.staffId ?? cat.staff[0]?.id)),
    field('Date', input('date', { type: 'date', required: true, value: preset.date ?? shown })),
    field('Time', input('time', { type: 'time', required: true, step: 900, value: clock(preset.start ?? 600) })),
    field('Note', input('note')),
  ], 'Save booking', async (v) => {
    await api('/bookings', 'POST', { ...v, start: minutes(v.time) })
    d.close(); shown = v.date; await desk(); toast('Booking saved')
  }))
}

function openBooking(cat, b) {
  const actions = { booked: ['confirmed', 'arrived', 'no_show', 'cancelled'], confirmed: ['arrived', 'no_show', 'cancelled'], arrived: ['done', 'cancelled'] }[b.status] ?? []
  const words = { confirmed: 'Confirm', arrived: 'Arrived', done: 'Complete', no_show: 'No-show', cancelled: 'Cancel booking' }
  const d = dialog(b.client, h('div', { class: 'stack' },
    h('p', {}, `${b.service} · ${nice(b.date)} at ${clock(b.start)} · ${money(b.price)} `, badge(b.status)),
    h('p', { class: 'muted' }, [b.email, b.phone].filter(Boolean).join(' · ')),
    !!b.note && h('p', {}, b.note),
    h('div', { class: 'row' }, actions.map((s) => h('button', { onclick: guard(async () => { await api('/bookings/' + b.id, 'PATCH', { status: s }); d.close(); await desk() }) }, words[s]))),
    ['booked', 'confirmed'].includes(b.status) && form([
      h('div', { class: 'row' }, input('date', { type: 'date', value: b.date, 'aria-label': 'New date' }), input('time', { type: 'time', value: clock(b.start), step: 900, 'aria-label': 'New time' }), select('staffId', cat.staff.map((s) => [s.id, s.name]), b.staffId)),
    ], 'Move', async (v) => { await api('/bookings/' + b.id, 'PATCH', { date: v.date, start: minutes(v.time), staffId: v.staffId }); d.close(); shown = v.date; await desk() })))
}

const screens = {
  async calendar({ cat }) {
    const rows = await api(`/bookings?from=${shown}&to=${shown}`)
    const day = date(shown).getDay()
    const working = cat.staff.map((p) => ({ ...p, hours: cat.hours.find((x) => x.staffId === p.id && x.weekday === day) }))
    const visits = rows.filter((r) => r.status !== 'cancelled')
    const from = Math.min(540, ...working.filter((p) => p.hours).map((p) => p.hours.start), ...visits.map((v) => v.start))
    const to = Math.max(1020, ...working.filter((p) => p.hours).map((p) => p.hours.stop), ...visits.map((v) => v.start + v.minutes))
    const px = 1.3
    const top = (m) => `top:${(m - from) * px}px`
    const block = (cls, a, b) => h('div', { class: cls, style: `${top(a)};height:${(b - a) * px}px` })
    const lanes = working.map((p) => h('div', {
      class: 'lane', style: `--h:${(to - from) * px}px`,
      ondragover: (e) => { e.preventDefault(); e.currentTarget.classList.add('over') },
      ondragleave: (e) => e.currentTarget.classList.remove('over'),
      ondrop: guard(async (e) => {
        e.preventDefault()
        const [bookingId, grab] = e.dataTransfer.getData('text').split(':')
        const y = e.clientY - e.currentTarget.getBoundingClientRect().top - Number(grab)
        const start = Math.round((from + y / px) / 15) * 15
        try { await api('/bookings/' + bookingId, 'PATCH', { start, staffId: p.id }) } finally { await desk() }
      }),
      ondblclick: (e) => { if (e.target === e.currentTarget || e.target.classList.contains('hourline')) newBooking(cat, { staffId: p.id, start: Math.floor((from + (e.clientY - e.currentTarget.getBoundingClientRect().top) / px) / 15) * 15 }) },
    },
    h('h3', {}, p.name),
    Array.from({ length: Math.floor((to - from) / 60) + 1 }, (_, i) => Math.ceil(from / 60) * 60 + i * 60).filter((m) => m < to).map((m) => h('div', { class: 'hourline', style: top(m) }, clock(m))),
    p.hours ? [p.hours.start > from && block('off', from, p.hours.start), p.hours.stop < to && block('off', p.hours.stop, to)] : block('off', from, to),
    cat.timeOff.filter((t) => t.staffId === p.id && t.date === shown).map((t) => block('off', Math.max(t.start, from), Math.min(t.stop, to))),
    visits.filter((v) => v.staffId === p.id).map((v) => h('button', {
      class: 'visit ' + v.status, style: `${top(v.start)};height:${v.minutes * px}px;--c:${p.color}`,
      draggable: ['booked', 'confirmed'].includes(v.status) ? 'true' : null,
      ondragstart: (e) => e.dataTransfer.setData('text', `${v.id}:${e.offsetY}`),
      onclick: () => openBooking(cat, v),
    }, h('strong', {}, `${clock(v.start)} ${v.client}`), h('br'), `${v.service} · ${v.status.replace('_', '-')}`))))
    const go = (d) => { shown = d; desk() }
    return [
      title(nice(shown),
        h('button', { 'aria-label': 'Previous day', onclick: () => go(addDays(shown, -1)) }, '←'),
        h('button', { onclick: () => go(cat.today) }, 'Today'),
        h('button', { 'aria-label': 'Next day', onclick: () => go(addDays(shown, 1)) }, '→'),
        h('input', { type: 'date', value: shown, 'aria-label': 'Go to date', style: 'width:auto', onchange: (e) => e.target.value && go(e.target.value) }),
        h('button', { class: 'primary', onclick: () => newBooking(cat) }, 'New booking')),
      h('p', { class: 'muted' }, `${visits.length} visits · ${money(visits.filter((v) => v.status !== 'no_show').reduce((n, v) => n + v.price, 0))}. Drag a visit to move it; double-click a gap to book.`),
      h('div', { class: 'calendar' }, lanes),
    ]
  },

  async clients() {
    const list = h('div')
    const openClient = guard(async (cid) => {
      const c = await api('/clients/' + cid)
      const d = dialog(c.name, h('div', { class: 'stack' },
        form([
          field('Name', input('name', { value: c.name, required: true })),
          field('Phone', input('phone', { value: c.phone })),
          field('Notes, visible to staff only', h('textarea', { name: 'notes', rows: 3 }, c.notes)),
        ], 'Save', async (v) => { await api('/clients/' + cid, 'PATCH', v); d.close(); toast('Saved') }),
        table(['Date', 'Service', 'Status'], c.history.map((x) => tr([`${x.date} ${clock(x.start)}`, x.service, badge(x.status)])), 'No visits yet.')))
    })
    const load = guard(async (q) => {
      const rows = await api('/clients?q=' + encodeURIComponent(q))
      list.replaceChildren(table(['Name', 'Email', 'Visits', 'Spent', 'Missed', 'Latest'], rows.map((c) => tr([c.name, c.email, c.visits, money(c.spent), c.missed, c.last ?? '—'], () => openClient(c.id))), 'No clients match.'))
    })
    await load('')
    return [title('Clients'), h('input', { type: 'search', placeholder: 'Search name, email or phone', 'aria-label': 'Search clients', oninput: (e) => load(e.target.value) }), list]
  },

  async services({ cat }) {
    const edit = (s) => {
      const d = dialog(s ? s.name : 'New service', form([
        field('Name', input('name', { required: true, value: s?.name })),
        field('Length in minutes', input('minutes', { type: 'number', required: true, min: 5, step: 5, value: s?.minutes ?? 45 })),
        field('Tidy-up minutes after', input('buffer', { type: 'number', min: 0, value: s?.buffer ?? 5 })),
        field(`Price (${currency})`, input('price', { type: 'number', required: true, min: 0, step: '0.01', value: s ? s.price / 100 : 40 })),
        field('Offered', select('active', [['true', 'Yes'], ['false', 'No, hidden']], String(s ? !!s.active : true))),
      ], 'Save', async (v) => {
        await api('/services' + (s ? '/' + s.id : ''), s ? 'PATCH' : 'POST', { ...v, minutes: Number(v.minutes), buffer: Number(v.buffer), price: Math.round(Number(v.price) * 100) })
        d.close(); await desk()
      }))
    }
    return [title('Services', h('button', { class: 'primary', onclick: () => edit() }, 'New service')),
      table(['Service', 'Length', 'Tidy-up', 'Price', 'Offered'], cat.services.map((s) => tr([s.name, s.minutes + ' min', s.buffer + ' min', money(s.price), s.active ? 'Yes' : 'No'], () => edit(s))), 'Add your first service.')]
  },

  async team({ cat, owner }) {
    const edit = (p) => {
      const mine = p ? cat.hours.filter((x) => x.staffId === p.id) : []
      const d = dialog(p ? p.name : 'New person', form([
        field('Name', input('name', { required: true, value: p?.name })),
        field('Calendar colour', input('color', { type: 'color', value: p?.color ?? '#0f7c8c' })),
        h('div', { class: 'stack' }, h('strong', {}, 'Services'), cat.services.filter((s) => s.active).map((s) => h('label', { class: 'row' }, h('input', { type: 'checkbox', name: 'service', value: s.id, checked: !p || p.services.includes(s.id) }), s.name))),
        h('div', { class: 'stack' }, h('strong', {}, 'Working hours'), WEEK.map((w, i) => {
          const x = mine.find((y) => y.weekday === i)
          return h('div', { class: 'row' }, h('label', { class: 'row', style: 'width:8rem' }, h('input', { type: 'checkbox', name: 'on' + i, checked: p ? !!x : i > 0 && i < 6 }), w),
            h('input', { type: 'time', name: 'from' + i, value: clock(x?.start ?? 540), style: 'width:auto', 'aria-label': w + ' from' }),
            h('input', { type: 'time', name: 'to' + i, value: clock(x?.stop ?? 1020), style: 'width:auto', 'aria-label': w + ' to' }))
        })),
      ], 'Save', async (v, el) => {
        const hours = WEEK.flatMap((_, i) => (v['on' + i] ? [{ weekday: i, start: minutes(v['from' + i]), stop: minutes(v['to' + i]) }] : []))
        const services = [...el.querySelectorAll('[name=service]:checked')].map((x) => x.value)
        await api('/staff' + (p ? '/' + p.id : ''), p ? 'PATCH' : 'POST', { name: v.name, color: v.color, hours, services })
        d.close(); await desk()
      }))
    }
    const login = (p) => {
      const d = dialog(`Sign-in for ${p.name}`, form([
        field('Email', input('email', { type: 'email', required: true })),
        field('First password', input('password', { type: 'password', required: true, minlength: 8 })),
      ], 'Create sign-in', async (v) => { await api(`/staff/${p.id}/login`, 'POST', v); d.close(); toast('Sign-in created') }))
    }
    const off = () => {
      const d = dialog('Time off', form([
        field('Who', select('staffId', cat.staff.map((s) => [s.id, s.name]), cat.staff[0]?.id)),
        field('Date', input('date', { type: 'date', required: true, value: shown })),
        field('From', input('start', { type: 'time', required: true, value: '12:00' })),
        field('Until', input('stop', { type: 'time', required: true, value: '13:00' })),
        field('Reason', input('reason')),
      ], 'Save', async (v) => { await api('/timeoff', 'POST', { ...v, start: minutes(v.start), stop: minutes(v.stop) }); d.close(); await desk() }))
    }
    const name = (sid) => cat.staff.find((s) => s.id === sid)?.name ?? ''
    return [
      title(owner ? 'Team' : 'Time off', h('button', { onclick: off }, 'Add time off'), owner && h('button', { class: 'primary', onclick: () => edit() }, 'Add a person')),
      owner && table(['Name', 'Works', '', ''], cat.staff.map((p) => tr([p.name, cat.hours.filter((x) => x.staffId === p.id).map((x) => WEEK[x.weekday].slice(0, 3)).join(', ') || 'No days set',
        h('button', { onclick: () => edit(p) }, 'Edit'), h('div', { class: 'row' }, h('button', { onclick: () => login(p) }, 'Give sign-in'), h('button', { class: 'ghost', onclick: guard(async () => { if (!confirm(`Remove ${p.name}? Their sign-in stops working.`)) return; await api('/staff/' + p.id, 'DELETE'); await desk() }) }, 'Remove'))])), 'Add the first person.'),
      h('h2', {}, 'Coming time off'),
      table(['Who', 'Date', 'Hours', 'Reason', ''], cat.timeOff.map((t) => tr([name(t.staffId), t.date, `${clock(t.start)}–${clock(t.stop)}`, t.reason,
        h('button', { onclick: guard(async () => { await api('/timeoff/' + t.id, 'DELETE'); await desk() }) }, 'Remove')])), 'None planned.'),
    ]
  },

  async reports({ cat }) {
    const body = h('div', { class: 'stack' })
    const load = guard(async (days) => {
      const r = await api(`/reports?from=${addDays(cat.today, -days)}&to=${addDays(cat.today, days)}`)
      const best = Math.max(1, ...r.byService.map((s) => s.revenue))
      const stat = (label, value) => h('div', { class: 'card' }, h('span', { class: 'muted' }, label), h('strong', {}, value))
      const bar = (label, share, note) => h('div', {}, h('div', { class: 'row between' }, h('span', {}, label), h('span', { class: 'muted' }, note)), h('div', { class: 'bar' }, h('i', { style: `--w:${share}%` })))
      body.replaceChildren(
        h('div', { class: 'stats' }, stat('Earned', money(r.revenue)), stat('Still booked', money(r.upcomingValue)), stat('Completed visits', r.completed), stat('No-shows', r.noShows), stat('Cancelled', r.cancelled)),
        h('div', { class: 'card stack' }, h('h2', {}, 'Earned by service'), r.byService.length ? r.byService.map((s) => bar(s.name, (s.revenue / best) * 100, `${money(s.revenue)} · ${s.count}`)) : h('p', { class: 'muted' }, 'Complete a visit to see this.')),
        h('div', { class: 'card stack' }, h('h2', {}, 'How full each diary is'), r.team.map((t) => bar(t.name, t.booked, t.booked + '% of working hours'))))
    })
    await load(30)
    return [title('Reports', [7, 30, 90].map((n) => h('button', { onclick: () => load(n) }, `${n} days either side`))), body]
  },

  async messages() {
    const rows = await api('/outbox')
    return [title('Messages', h('button', { onclick: guard(async () => { const r = await api('/reminders', 'POST', {}); toast(`${r.written} reminders written`); await desk() }) }, 'Write tomorrow’s reminders')),
      h('p', { class: 'muted' }, 'Test mode: messages are recorded here and not sent.'),
      table(['When', 'To', 'Subject'], rows.map((m) => tr([new Date(m.at).toLocaleString(), m.recipient, m.subject], () => dialog(m.subject, h('p', {}, m.body)))), 'No messages yet.')]
  },

  async settings() {
    const [s, keys, hooks] = await Promise.all([api('/settings'), api('/keys'), api('/webhooks')])
    const reveal = (heading, value) => dialog(heading, h('div', { class: 'stack' }, h('input', { value, readonly: true, onfocus: (e) => e.target.select() }), h('p', { class: 'muted' }, 'Copy it now.')))
    return [title('Settings'),
      h('div', { class: 'card' }, form([
        field('Business name', input('business', { value: s.business, required: true })),
        field('Currency code', input('currency', { value: s.currency, required: true, maxlength: 3 })),
        field('Hours of notice for online changes', input('cancel_hours', { type: 'number', value: s.cancel_hours, min: 0 })),
        field('How many days ahead clients can book', input('days_ahead', { type: 'number', value: s.days_ahead, min: 1 })),
      ], 'Save', async (v) => { await api('/settings', 'PATCH', { ...v, cancel_hours: Number(v.cancel_hours), days_ahead: Number(v.days_ahead) }); toast('Saved'); await desk() })),
      h('div', { class: 'card stack' }, h('h2', {}, 'API keys and MCP'), h('p', { class: 'muted' }, `Use a key as a Bearer token on ${location.origin}/api and ${location.origin}/mcp`),
        keys.map((k) => h('div', { class: 'row between' }, k.label, h('button', { onclick: guard(async () => { await api('/keys/' + k.id, 'DELETE'); await desk() }) }, 'Revoke'))),
        form([field('New key label', input('label', { required: true }))], 'Create key', async (v) => { const r = await api('/keys', 'POST', v); await desk(); reveal('Your new key', r.key) })),
      h('div', { class: 'card stack' }, h('h2', {}, 'Webhooks'), h('p', { class: 'muted' }, 'We post each booking change to these addresses, signed.'),
        hooks.map((k) => h('div', { class: 'row between' }, k.url, h('button', { onclick: guard(async () => { await api('/webhooks/' + k.id, 'DELETE'); await desk() }) }, 'Remove'))),
        form([field('Address', input('url', { type: 'url', required: true }))], 'Add webhook', async (v) => { const r = await api('/webhooks', 'POST', v); await desk(); reveal('Signing secret', r.secret) })),
    ]
  },
}

const params = new URLSearchParams(location.search)
guard(() => (params.has('manage') ? manage(params.get('manage')) : params.has('desk') ? desk() : booking()))()
