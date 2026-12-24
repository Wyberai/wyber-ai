import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const plus = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const area = (name, label, value = '') => { const t = h('textarea', { name, rows: 3, 'aria-label': label, required: true }); t.value = value; return t }
const dog = () => { const d = h('div', { class: 'dog', 'aria-hidden': 'true' }); d.innerHTML = '<svg viewBox="0 0 200 120"><path class="tail" d="M44 62Q20 50 24 26"/><path d="M45 60h80l12-26 22-2 6 14 18 4-4 12-24 6-6 40h-10l-4-28H76l-8 28H58l-2-30z"/><path class="ear" d="M140 34l-10 22 16-6z"/></svg>'; return d }

async function site() {
  const f = await api('/public/house')
  const names = ['Overnight stay', 'Day care', 'Weekend stay', 'Holiday week', 'Puppy day', 'Senior quiet stay', 'Pick up service', 'Bath before home']
  swap(root, h('div', { class: 'site' },
    h('section', { class: 'giant' }, h('p', { class: 'eyebrow' }, f.house), h('h1', {}, 'No kennels, just a house with a big garden'), h('p', {}, 'A home boarder taking four dogs at most, with a fenced orchard and someone in all day.'), h('a', { class: 'cta', href: '#meet' }, 'Ask about dates'), dog()),
    h('section', { id: 'stays' }, h('h2', {}, 'Ways to stay'), h('div', { class: 'marquee' }, h('div', {}, names.concat(names).map((n, i) => h('span', { 'aria-hidden': String(i >= names.length) }, n)))), h('p', {}, `Nights ${money(f.night, f.currency)} · day care ${money(f.daycare, f.currency)}`)),
    h('section', { id: 'space' }, h('h2', {}, 'Space in the next four weeks'), h('div', { class: 'month' }, f.busy.map((b) => h('span', { class: b.free ? '' : 'full' }, h('b', {}, b.date.slice(8)), b.free ? `${b.free} free` : 'full')))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Meet first', 'Trial afternoon', 'Daily photo while you are away'].map((x) => h('li', {}, x)))),
    h('section', { id: 'meet', class: 'card' }, h('h2', {}, 'Meet us first'), form([h('div', { class: 'row two' }, field('Dog’s name', input('dog', { required: true })), field('Size', select('size', f.sizes.map((s) => [s, s])))), field('Food and routine', area('food', 'Food and routine')), field('Your vet', input('vet', { required: true })), field('Day to visit', select('meet', f.meets.map((d) => [d, day(d)]))), field('Your name', input('owner', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Arrange a visit', async (v) => { const r = await api('/public/dogs', 'POST', v); location.href = `/?dog=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'House sign-in'), h('span', {}, f.phone))))
}

async function dogPage(token, given) {
  const d = given ?? await api('/public/dog/' + token)
  const post = async (body) => dogPage(token, await api('/public/dog/' + token, 'POST', body))
  const kind = select('kind', [['stay', 'Overnight'], ['day', 'Day care']])
  const leave = field('Going home', input('leave', { type: 'date', min: plus(d.today, 2) }))
  kind.addEventListener('change', () => { leave.hidden = kind.value === 'day' })
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, d.name), h('div', { class: 'row' }, badge(d.state === 'welcome' ? 'welcome here' : d.state === 'meet' ? `meeting ${day(d.meet)}` : 'not this house', d.state === 'welcome' ? 'good' : 'warn'), d.vaccinated && badge(`vaccinated to ${d.vaccinated}`, d.vaccinated < d.today ? 'bad' : '')),
    d.state === 'welcome' && h('div', { class: 'card' }, h('h2', {}, 'Ask for dates'), form([field('Kind', kind), field('Arriving', input('arrive', { type: 'date', min: plus(d.today, 1), required: true })), leave], 'Ask', (v) => post({ what: 'ask', ...v }))),
    d.stays.map((s) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, s.kind === 'day' ? `Day care ${day(s.arrive)}` : `${day(s.arrive)} to ${day(s.leave)}`), badge(s.state === 'asked' ? 'waiting for us' : s.state, s.state === 'booked' ? 'good' : s.state === 'declined' ? 'bad' : '')), h('p', {}, `${money(s.price, d.currency)}${s.paid ? ' · paid' : ''}`), s.diary.map((n) => h('div', { class: 'note' }, h('strong', {}, day(n.date)), h('p', {}, `${n.note} ${n.ate ? '(ate up)' : '(left some food)'}`), n.photo && h('img', { src: n.photo, alt: `${d.name} on ${day(n.date)}` }))), ['asked', 'booked'].includes(s.state) && s.arrive > plus(d.today, 2) && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this stay?')) await post({ what: 'cancel', stay: s.id }) }) }, 'Cancel'))),
    h('details', { class: 'card' }, h('summary', {}, 'Food, routine and vet'), form([field('Food and routine', area('food', 'Food and routine', d.food)), field('Vet', input('vet', { value: d.vet }))], 'Save', (v) => post({ what: 'details', ...v }))), h('p', { class: 'muted' }, `Questions: ${d.phone}.`)))
}

const shrink = async (file) => { const img = await createImageBitmap(file); const k = Math.min(1, 900 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.75) }

const admin = () => shell({ root, appName: 'Bramblewood Dog Stay', screens: {
  house: { label: 'House', async render(state) {
    const d = await api('/home')
    const post = (sid, what) => guard(async () => { await api(`/stays/${sid}`, 'POST', { what }); await state.show() })
    const note = (s) => { const file = h('input', { type: 'file', accept: 'image/*', 'aria-label': `Photo of ${s.name}` }); return form([field('Note home', input('note', { required: true })), h('label', { class: 'row' }, input('ate', { type: 'checkbox', checked: true }), 'Ate their food'), file], 'Send note', async (v) => { await api(`/stays/${s.id}/note`, 'POST', { note: v.note, ate: !!v.ate, photo: file.files[0] ? await shrink(file.files[0]) : '' }); await state.show() }) }
    return [head('House'), h('div', { class: 'month card' }, d.week.map((w) => h('span', { class: w.dogs >= d.most ? 'full' : '' }, h('b', {}, w.date.slice(8)), `${w.dogs}/${d.most}`))), d.stays.map((s) => h('details', { class: 'card stack', open: state.open === s.id, ontoggle: (e) => { if (e.target.open) state.open = s.id } }, h('summary', {}, `${s.name} (${s.size}) · ${s.kind === 'day' ? day(s.arrive) : `${day(s.arrive)} to ${day(s.leave)}`} `, badge(s.here ? 'here now' : s.state, s.state === 'asked' ? 'warn' : 'good')), h('p', {}, s.food), h('p', { class: 'muted' }, `Vet: ${s.vet} · ${s.phone} · ${money(s.price, d.currency)}`), h('div', { class: 'row' }, s.state === 'asked' && h('button', { class: 'primary', onclick: post(s.id, 'confirm') }, 'Confirm'), h('button', { onclick: post(s.id, 'paid') }, s.paid ? 'Paid ✓' : 'Mark paid'), s.here && h('button', { onclick: post(s.id, 'home') }, 'Gone home'), h('button', { class: 'ghost', onclick: () => { if (confirm('Decline this stay?')) post(s.id, 'decline')() } }, 'Decline')), s.here && note(s))), !d.stays.length && h('p', { class: 'muted' }, 'No stays asked or booked.')]
  } },
  dogs: { label: 'Dogs', async render(state) {
    const d = await api('/home')
    return [head('Dogs'), d.dogs.map((x) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${x.name} · ${x.size} · ${x.owner}`), badge(x.state === 'meet' ? `meet ${x.meet}` : x.state, x.state === 'welcome' ? 'good' : 'warn')), h('small', { class: 'muted' }, x.email), x.state !== 'no' && form([field('Vaccinations valid until', input('vaccinated', { type: 'date', value: x.vaccinated ?? '', required: true }))], x.state === 'welcome' ? 'Update' : 'Welcome them', async (v) => { await api(`/dogs/${x.id}`, 'POST', { what: 'welcome', vaccinated: v.vaccinated }); await state.show() }), x.state === 'meet' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Turn ${x.name} down?`)) { await api(`/dogs/${x.id}`, 'POST', { what: 'no' }); await state.show() } }) }, 'Not for us'))), !d.dogs.length && h('p', { class: 'muted' }, 'No dogs yet.')]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { const d = await api('/home'); return [head('Admin'), h('div', { class: 'card' }, form([field('Price a night', input('night', { type: 'number', value: d.night / 100 })), field('Price for day care', input('daycare', { type: 'number', value: d.daycare / 100 }))], 'Save prices', async (v) => { await api('/settings', 'PATCH', { night: String(toCents(v.night)), daycare: String(toCents(v.daycare)) }); await state.show() })), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('dog')) guard(() => dogPage(q.get('dog')))()
else guard(site)()
