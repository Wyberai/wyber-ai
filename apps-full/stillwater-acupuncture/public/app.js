import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long' })
const ripple = () => h('div', { class: 'pool', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('b'))
function picker(onPick) {
  const times = h('div', { class: 'row', 'aria-live': 'polite' })
  const look = async (q) => { const list = await api('/public/free?date=' + q.date); swap(times, list.length ? list.map((t) => h('button', { type: 'button', onclick: guard(() => onPick({ ...q, time: t })) }, t)) : h('p', {}, 'Nothing free that day.')) }
  return { times, look }
}

async function site() {
  const s = await api('/public/clinic')
  const next = h('div', { 'aria-live': 'polite' })
  const flags = Object.entries(s.flags).map(([k, label]) => [k, label, h('input', { type: 'checkbox' })])
  const p = picker((q) => swap(next, h('div', { class: 'card stack' }, h('h3', {}, `First session, ${day(q.date)} at ${q.time}`), form([field('Your name', input('name', { required: true })), field('Date of birth', input('born', { type: 'date', required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('What would you like help with?', h('textarea', { name: 'aim', rows: 3, required: true })), h('fieldset', {}, h('legend', {}, 'Tick any that apply'), flags.map(([, label, box]) => h('label', { class: 'row' }, box, label)))], 'Book the session', async (v) => { const r = await api('/public/patients', 'POST', { ...v, ...q, flags: flags.filter(([, , b]) => b.checked).map(([k]) => k) }); swap(next, h('div', { class: 'card' }, r.checkFirst && h('p', {}, `Because of what you ticked, we will talk it through before any needles. Ring ${s.phone} if you would rather do that now.`), h('a', { href: `/?me=${r.token}` }, 'Open your page'))) }))))
  const kinds = Object.keys(s.kinds)
  swap(root, h('div', { class: 'site' },
    h('main', {},
      h('section', { class: 'hero' }, h('div', {}, h('h1', {}, 'Unhurried treatment, clear expectations'), h('p', {}, 'A registered acupuncturist who sets a review point and stops if it is not helping.'), h('a', { class: 'cta', href: '#book' }, 'Book a session')), h('div', { class: 'mosaic' }, ripple(), h('span', {}, 'Full consultation'), h('span', {}, 'Gentle treatment'), h('span', {}, 'Honest review'))),
      h('section', { id: 'sessions' }, h('h2', {}, 'Sessions'), h('div', { class: 'marquee' }, h('ul', {}, [...kinds, ...kinds].map((k, i) => h('li', { 'aria-hidden': String(i >= kinds.length) }, h('strong', {}, k), h('span', {}, money(s.kinds[k], s.currency))))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['We talk before any needle', 'You score how you are each time', 'After four, we decide together'].map((x) => h('li', {}, x))), h('p', { class: 'muted' }, 'Acupuncture does not replace your doctor. New or severe symptoms need medical attention.')),
      h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Find a time'), form([field('Date', input('date', { type: 'date', min: s.today, required: true }))], 'Show times', p.look), p.times, next),
      h('footer', {}, `${s.registration} · ${s.phone} · `, h('a', { href: '/?admin' }, 'Clinic sign-in'))),
    h('nav', { class: 'dock', 'aria-label': 'Sections' }, h('strong', {}, s.clinic), h('a', { href: '#sessions' }, 'Sessions'), h('a', { href: '#how' }, 'How'), h('a', { href: '#book' }, 'Book'))))
}

async function mePage(token, given) {
  const p = given ?? await api('/public/me/' + token)
  const post = async (body) => mePage(token, await api('/public/me/' + token, 'POST', body))
  const booked = p.sessions.find((s) => s.state === 'booked')
  const again = picker((q) => post({ what: 'book', ...q }))
  const scores = p.sessions.filter((s) => s.score !== null).reverse()
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, p.clinic), h('div', { class: 'card stack' }, h('h2', {}, p.name), h('p', {}, `Aim: ${p.aim}`), p.stopped ? badge('course ended', 'warn') : h('p', {}, `${p.done} session${p.done === 1 ? '' : 's'} so far. Review after ${p.reviewAfter}.`), scores.length > 0 && h('div', { class: 'chart', role: 'img', 'aria-label': `Your scores: ${scores.map((s) => s.score).join(', ')}` }, scores.map((s) => h('i', { style: `height:${8 + s.score * 8}px`, title: `${day(s.date)}: ${s.score}` }, String(s.score))))),
    booked ? h('div', { class: 'card stack' }, h('h2', {}, 'Booked'), h('p', {}, `${booked.kind} · ${day(booked.date)} at ${booked.time} · ${money(booked.price, p.currency)}`), form([field('How bad is it today, 0 to 10?', input('score', { type: 'number', min: 0, max: 10, value: booked.score ?? '', required: true }))], 'Save score', (v) => post({ what: 'score', session: booked.id, ...v })), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this session?')) await post({ what: 'cancel', session: booked.id }) }) }, 'Cancel session'))
      : p.stopped ? h('div', { class: 'card' }, h('p', {}, `We agreed to stop. Ring ${p.phone} if things change.`)) : p.done >= p.reviewAfter ? h('div', { class: 'card' }, h('p', {}, 'Your review is due before any more sessions.')) : h('div', { class: 'card stack' }, h('h2', {}, 'Book the next one'), form([field('Session', select('kind', p.kinds.map((k) => [k, k]))), field('Date', input('date', { type: 'date', min: p.today, required: true }))], 'Show times', again.look), again.times),
    p.reviews.map((r) => h('div', { class: 'card' }, h('strong', {}, `Review ${day(r.date)}: ${r.outcome}`), h('p', {}, r.note))),
    p.sessions.filter((s) => s.state === 'done').map((s) => h('div', { class: 'card' }, h('strong', {}, `${day(s.date)} · ${s.kind}`), s.advice && h('p', {}, s.advice), h('p', { class: 'muted' }, s.paid ? 'Paid' : `${money(s.price, p.currency)} to pay`))), h('p', { class: 'muted' }, `Ring ${p.phone}`)))
}

const admin = () => shell({ root, appName: 'Stillwater Acupuncture', screens: {
  diary: { label: 'Diary', async render(state) {
    const d = await api('/clinic')
    const post = async (pid, body) => { await api(`/patients/${pid}`, 'POST', body); await state.show() }
    return [head('Diary'), d.diary.map((s) => h('details', { class: 'card', open: state.open === s.id, ontoggle: (e) => { if (e.target.open) state.open = s.id } }, h('summary', {}, `${day(s.date)} ${s.time} · ${s.name} · ${s.kind} `, s.flags.length && !s.cleared ? badge('check first', 'bad') : null, s.score !== null ? badge(`score ${s.score}`) : null), h('p', { class: 'muted' }, s.phone),
      s.flags.length > 0 && h('p', { class: 'flag' }, s.flags.join(', ')), s.cleared && h('p', { class: 'muted' }, `Checked ${s.cleared}`),
      s.flags.length && !s.cleared ? form([field('What you checked and decided', input('note', { required: true }))], 'Record check', (v) => post(s.patient, { what: 'clear', ...v })) : s.date <= d.today && form([field('Treatment notes (private)', h('textarea', { name: 'notes', rows: 3, required: true })), field('Advice for the patient', input('advice'))], 'Finish session', (v) => post(s.patient, { what: 'done', session: s.id, ...v })),
      h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this session?')) await post(s.patient, { what: 'cancel', session: s.id }) }) }, 'Cancel'))), !d.diary.length && h('p', { class: 'muted' }, 'Nothing booked.')]
  } },
  patients: { label: 'Patients', async render(state) {
    const d = await api('/clinic')
    const post = async (pid, body) => { await api(`/patients/${pid}`, 'POST', body); await state.show() }
    return [head('Patients'), d.patients.map((p) => h('details', { class: 'card', open: state.open === p.id, ontoggle: (e) => { if (e.target.open) state.open = p.id } }, h('summary', {}, `${p.name} · ${p.done} done `, p.due ? badge('review due', 'warn') : null, p.stopped ? badge('ended') : null), h('p', {}, p.aim),
      p.sessions.filter((s) => s.state === 'done').map((s) => h('div', { class: 'row between' }, h('span', {}, `${day(s.date)} · score ${s.score ?? 'none'} · ${s.notes}`), s.paid ? badge('paid', 'good') : h('button', { onclick: guard(() => post(p.id, { what: 'paid', session: s.id })) }, `Paid: ${p.name}`))),
      p.reviews.map((r) => h('p', { class: 'muted' }, `${day(r.date)} · ${r.outcome} · ${r.note}`)),
      p.done > 0 && form([field('Review outcome', select('outcome', d.outcomes.map((o) => [o, o]))), field('What you agreed', input('note', { required: true }))], 'Record review', (v) => post(p.id, { what: 'review', ...v })))), !d.patients.length && h('p', { class: 'muted' }, 'No patients yet.')]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('me')) guard(() => mePage(q.get('me')))()
else guard(site)()
