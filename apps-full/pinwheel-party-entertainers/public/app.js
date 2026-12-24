import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long' })

async function site() {
  const s = await api('/public/company')
  const acts = h('select', { name: 'act', required: true })
  const ages = select('ages', s.ages.map((a) => [a, a]))
  const fill = () => swap(acts, Object.keys(s.acts).filter((k) => s.acts[k].includes(ages.value)).map((k) => h('option', { value: k }, k)))
  ages.addEventListener('change', fill); fill()
  const found = h('p', { class: 'figure', 'aria-live': 'polite' })
  const booking = form([h('div', { class: 'row' }, field('Age group', ages), field('Act', acts)), h('div', { class: 'row' }, field('Date', input('date', { type: 'date', min: s.today, required: true })), field('Start', input('time', { type: 'time', step: 900, value: '14:00', required: true })), field('Minutes', select('mins', [60, 90, 120, 150, 180].map((m) => [m, m])))), field('How many children', input('children', { type: 'number', min: 1, max: 60, value: 20, required: true })), found, field('Birthday child', input('child', { required: true })), field('Venue address', input('venue', { required: true })), field('Your name', input('parent', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true })), field('Allergies, worries, favourite things', input('notes')), h('label', { class: 'row' }, input('adult', { type: 'checkbox', required: true }), 'A grown-up of ours stays in the room')], 'Hold the date', async (v) => { const r = await api('/public/parties', 'POST', { ...v, adult: !!v.adult }); location.href = `/?party=${r.token}` })
  booking.addEventListener('change', async () => { const v = Object.fromEntries(new FormData(booking)); if (!v.date) return; try { const c = await api('/public/check', 'POST', v); found.textContent = c.free ? `Free: ${money(c.price, s.currency)}${c.helper ? ', with a second adult from us' : ''}` : 'Nobody free then. Try another time.' } catch (e) { found.textContent = e.message } })
  const names = Object.keys(s.acts)
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'rail', 'aria-label': 'Sections' }, h('strong', {}, s.company), h('a', { href: '#acts' }, 'Acts'), h('a', { href: '#how' }, 'How'), h('a', { href: '#check' }, 'Check a date')),
    h('main', {},
      h('section', { class: 'hero' }, h('div', {}, h('h1', {}, 'Forty children, one calm adult in charge'), h('p', {}, 'Checked and insured entertainers who bring their own speakers and leave the floor as they found it.'), h('a', { class: 'cta', href: '#check' }, 'Check a date')), h('button', { class: 'card flip', 'aria-label': 'Turn the card', onclick: (e) => e.currentTarget.classList.toggle('turned') }, h('span', { class: 'face', 'aria-hidden': 'true' }, '🎩'), h('span', { class: 'face back', 'aria-hidden': 'true' }, '🐇'))),
      h('section', { id: 'acts' }, h('h2', {}, 'Acts'), h('div', { class: 'grid' }, names.map((n) => h('article', { class: 'tile' }, h('h3', {}, n), h('p', {}, s.acts[n].join(', ')))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Tell us the age', 'Pick an act', 'We arrive early'].map((x) => h('li', {}, x)))),
      h('section', { id: 'check', class: 'card' }, h('h2', {}, 'Check a date'), booking),
      h('footer', {}, `Ring ${s.phone} · `, h('a', { href: '/?admin' }, 'Backstage sign-in')))))
}

async function partyPage(token, given) {
  const p = given ?? await api('/public/party/' + token)
  const post = async (body) => partyPage(token, await api('/public/party/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, p.company), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, `${p.child}'s party`), badge({ held: 'date held', confirmed: 'confirmed', cancelled: 'cancelled' }[p.state], p.state === 'cancelled' ? 'bad' : p.state === 'held' ? 'warn' : 'good')), h('p', {}, `${p.ref} · ${p.act} for ${p.children} ${p.ages.toLowerCase()}`), h('p', {}, `${day(p.date)}, ${p.start} to ${p.end} · ${p.venue}`), h('p', { class: 'figure' }, money(p.price, p.currency)), p.paid ? badge('paid', 'good') : h('p', { class: 'muted' }, 'Pay on the day or before'), h('p', {}, `We arrive at ${p.arrive}${p.performer ? `. ${p.performer} is coming.` : ''}${p.helper ? ' We bring a second adult.' : ''}`), h('p', { class: 'muted' }, 'Please clear a space about three metres square, and have a grown-up in the room.')),
    p.state !== 'cancelled' && h('div', { class: 'card stack' }, form([field('Allergies, worries, favourite things', input('notes', { value: p.notes }))], 'Save', (v) => post({ what: 'notes', ...v })), p.canChange && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel the party booking?')) await post({ what: 'cancel' }) }) }, 'Cancel booking')), h('p', { class: 'muted' }, `Ring ${p.phone}`)))
}

function performerForm(p, d, state) {
  const boxes = d.acts.map((a) => [a, h('input', { type: 'checkbox', checked: p?.acts.includes(a) })])
  return form([field('Name', input('name', { required: true, value: p?.name ?? '' })), h('fieldset', {}, h('legend', {}, 'Acts'), h('div', { class: 'row' }, boxes.map(([a, b]) => h('label', { class: 'row' }, b, a)))), h('div', { class: 'row' }, field('Background check until', input('check_until', { type: 'date', required: true, value: p?.check_until ?? '' })), field('Insured until', input('insured_until', { type: 'date', required: true, value: p?.insured_until ?? '' })))], p ? `Save ${p.name}` : 'Add entertainer', async (v) => { await api('/performers', 'POST', { ...v, id: p?.id, acts: boxes.filter(([, b]) => b.checked).map(([a]) => a) }); await state.show() })
}

const admin = () => shell({ root, appName: 'Pinwheel Party Entertainers', screens: {
  parties: { label: 'Parties', async render(state) {
    const d = await api('/backstage')
    const post = async (pid, body) => { await api(`/parties/${pid}`, 'POST', body); await state.show() }
    return [head('Parties'), d.parties.map((p) => { const who = d.performers.find((x) => x.id === p.performer); return h('details', { class: 'card', open: state.open === p.id, ontoggle: (e) => { if (e.target.open) state.open = p.id } }, h('summary', {}, `${day(p.date)} ${p.time} · ${p.child} · ${p.act} `, badge(p.state, p.state === 'confirmed' ? 'good' : 'warn'), h('span', {}, who?.name ?? 'nobody')), h('p', { class: 'muted' }, `${p.ref} · ${p.parent} · ${p.phone} · ${p.venue}`), h('p', {}, `${p.children} ${p.ages.toLowerCase()} · ${p.mins} minutes · arrive ${p.arrive}${p.helper ? ' · second adult' : ''} · ${money(p.price, d.currency)}${p.paid ? ' paid' : ''}`), p.notes && h('p', {}, p.notes),
      p.cover.length ? form([field('Entertainer', select('performer', p.cover.map((c) => [c.id, c.name]), p.performer))], 'Assign', (v) => post(p.id, { what: 'assign', ...v })) : h('p', { class: 'muted' }, 'Nobody cleared and free.'),
      h('div', { class: 'row' }, p.state === 'held' && h('button', { class: 'primary', onclick: guard(() => post(p.id, { what: 'confirm' })) }, `Confirm ${p.ref}`), !p.paid && h('button', { onclick: guard(() => post(p.id, { what: 'paid' })) }, `Paid: ${p.ref}`), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel and tell the family?')) await post(p.id, { what: 'cancel' }) }) }, 'Cancel'))) }), !d.parties.length && h('p', { class: 'muted' }, 'No parties yet.')]
  } },
  team: { label: 'Team', owner: true, async render(state) { const d = await api('/backstage'); return [head('Team'), d.performers.map((p) => h('details', { class: 'card' }, h('summary', {}, `${p.name} · ${p.acts.join(', ')} `, p.expiring ? badge('check expiring', 'bad') : badge('cleared', 'good')), performerForm(p, d, state))), h('div', { class: 'card' }, h('h2', {}, 'New entertainer'), performerForm(null, d, state))] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('party')) guard(() => partyPage(q.get('party')))()
else guard(site)()
