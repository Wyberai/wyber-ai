import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
const vine = () => { const d = h('div', { class: 'vine', 'aria-hidden': 'true' }); d.innerHTML = '<svg viewBox="0 0 300 260"><path class="pane" d="M20 250V90L150 14L280 90V250Z M150 14V250 M85 52V250 M215 52V250 M20 160H280"/><path class="stem" d="M60 250C90 200 40 160 80 110S120 70 110 40"/><path class="stem" d="M240 250C200 210 260 170 215 130S200 90 215 70"/>' + [[72, 196], [58, 140], [96, 98], [230, 204], [242, 150], [212, 108]].map(([x, y], i) => `<circle class="fruit" style="--i:${i}" cx="${x}" cy="${y}" r="11"/>`).join('') + '</svg>'; return d }

async function site() {
  const s = await api('/public/cafe')
  const times = h('div', { 'aria-live': 'polite' })
  const look = async (q) => {
    const r = await api('/public/sittings?' + new URLSearchParams(q))
    const pick = (x) => swap(times, h('div', { class: 'card stack' }, h('h3', {}, `${x.sitting}, ${day(r.date)} at ${x.time}`), h('p', {}, `A table ${x.spot}`), form([field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Allergies, if any', input('allergies'))], 'Reserve', async (v) => { const b = await api('/public/tables', 'POST', { ...v, ...q, sitting: x.sitting }); location.href = `/?table=${b.token}` })))
    swap(times, r.closed ? h('p', {}, `Closed that day: ${r.closed}`) : r.sittings.length ? h('div', { class: 'row' }, r.sittings.map((x) => h('button', { type: 'button', disabled: !x.open, onclick: () => pick(x) }, x.open ? `${x.sitting} ${x.time}` : `${x.sitting} full`))) : h('p', {}, 'No sittings that day. We shut on Mondays.'))
  }
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, s.cafe), h('nav', {}, h('a', { href: '#menu' }, 'Menu'), h('a', { href: '#how' }, 'How'), h('a', { href: '#reserve' }, 'Reserve'))),
    h('main', {},
      h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'Lunch among the tomato vines'), h('p', {}, 'A cafe inside a working nursery where half the salad is picked on the way to your table.'), h('a', { class: 'cta', href: '#reserve' }, 'Reserve'), s.picks.length > 0 && h('p', { class: 'picked' }, `Picked this morning: ${s.picks.join(', ')}`)), vine()),
      h('section', { id: 'menu' }, h('h2', {}, 'On the menu'), h('div', { class: 'marquee' }, h('ul', {}, [...s.menu, ...s.menu].map(([n, p], i) => h('li', { 'aria-hidden': String(i >= s.menu.length) }, h('strong', {}, n), h('span', {}, money(p, s.currency))))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Choose a sitting', 'We lay your table', 'Stroll the nursery after'].map((x) => h('li', {}, x)))),
      h('section', { id: 'reserve', class: 'card' }, h('h2', {}, 'Choose a sitting'), form([h('div', { class: 'row' }, field('Date', input('date', { type: 'date', min: s.today, required: true })), field('How many', input('covers', { type: 'number', min: 1, max: 16, value: 2, required: true }))), h('label', { class: 'row' }, input('private', { type: 'checkbox' }), 'The private glasshouse, for eight or more')], 'Show sittings', (v) => look({ date: v.date, covers: v.covers, private: v.private ? 'yes' : 'no' })), times),
      h('footer', {}, `Ring ${s.phone} · `, h('a', { href: '/?admin' }, 'Staff sign-in')))))
}

async function tablePage(token, given) {
  const r = given ?? await api('/public/table/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, r.cafe), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, r.sitting), badge({ booked: 'reserved', seated: 'welcome', 'no-show': 'missed', cancelled: 'cancelled' }[r.state], ['booked', 'seated'].includes(r.state) ? 'good' : 'bad')), h('p', { class: 'figure' }, `${day(r.date)}, ${r.time}`), h('p', {}, `${r.covers} of you, ${r.spot}`), r.allergies && h('p', {}, `We have noted: ${r.allergies}`), r.picks.length > 0 && h('p', {}, `Picked this morning: ${r.picks.join(', ')}`), r.canCancel && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel your table?')) await tablePage(token, await api(`/public/table/${token}/cancel`, 'POST', {})) }) }, 'Cancel my table')), h('p', { class: 'muted' }, `Ring ${r.phone}`)))
}

const admin = () => shell({ root, appName: 'Glasshouse Garden Cafe', screens: {
  today: { label: 'Tables', async render(state) {
    const d = await api('/floor' + (state.date ? '?date=' + state.date : ''))
    const pick = input('date', { type: 'date', value: d.date, 'aria-label': 'Day shown' })
    pick.addEventListener('change', guard(async () => { state.date = pick.value; await state.show() }))
    const set = async (r, to) => { await api(`/reservations/${r.id}`, 'POST', { state: to }); await state.show() }
    return [head('Tables'), pick, h('div', { class: 'card' }, form([field('Picked this morning, commas between', input('picks', { value: d.picks.join(', ') }))], 'Update the board', async (v) => { await api('/picks', 'POST', v); await state.show() })),
      d.sittings.map((s) => h('section', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, `${s.sitting} ${s.time}`), badge(`${s.covers} covers${s.allergies ? `, ${s.allergies} with allergies` : ''}`, s.allergies ? 'warn' : 'good')), s.list.map((r) => h('div', { class: 'row between' }, h('span', {}, h('strong', {}, r.tbl), ` ${r.name} · ${r.covers} · ${r.phone}`, r.allergies ? h('b', {}, ` · ${r.allergies}`) : null), r.state === 'booked' ? h('span', { class: 'row' }, d.date === d.today && h('button', { class: 'primary', onclick: guard(() => set(r, 'seated')) }, `Seat ${r.name}`), d.date <= d.today && h('button', { class: 'ghost', onclick: guard(() => set(r, 'no-show')) }, 'No show'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Cancel ${r.name}?`)) await set(r, 'cancelled') }) }, 'Cancel')) : badge(r.state, r.state === 'seated' ? 'good' : 'bad'))), !s.list.length && h('p', { class: 'muted' }, 'No bookings.'))), !d.sittings.length && h('p', { class: 'muted' }, 'Closed that day of the week.')]
  } },
  closures: { label: 'Closures', owner: true, async render(state) { const d = await api('/floor'); return [head('Closures'), h('div', { class: 'card' }, form([field('Date', input('date', { type: 'date', min: d.today, required: true })), field('Why', input('why', { required: true }))], 'Close that day', async (v) => { if (confirm('This cancels every booking that day and tells them. Carry on?')) { await api('/closed', 'POST', v); await state.show() } })), d.closed.map((c) => h('div', { class: 'card' }, `${day(c.date)} · ${c.why}`))] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('table')) guard(() => tablePage(q.get('table')))()
else guard(site)()
