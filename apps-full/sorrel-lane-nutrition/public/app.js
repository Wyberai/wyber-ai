import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const plate = () => h('div', { class: 'plate', 'aria-hidden': 'true' }, ['🥕', '🥬', '🫘', '🍳', '🍎', '🌾'].map((e, i) => h('span', { style: `--i:${i}` }, e)))

async function site() {
  const s = await api('/public/practice')
  const out = h('div', { 'aria-live': 'polite' })
  const names = Object.keys(s.services)
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, s.practice), h('nav', {}, h('a', { href: '#help' }, 'Help'), h('a', { href: '#how' }, 'How'), h('a', { href: '#start' }, 'Start'))),
    h('main', {},
      h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'Food advice that fits your week'), h('p', {}, 'A registered nutritionist who changes two things at a time and never sells supplements.'), h('a', { class: 'cta', href: '#start' }, 'Book a review')), plate()),
      h('section', { id: 'help' }, h('h2', {}, 'Ways we help'), h('div', { class: 'grid' }, names.map((n) => h('article', { class: 'tile' }, h('h3', {}, n), h('b', {}, money(s.services[n], s.currency)))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Food diary', 'One clear plan', 'Check in after two weeks'].map((x) => h('li', {}, x))), h('p', { class: 'muted' }, 'Food advice does not replace your doctor. If you have or think you have an eating disorder, please speak to your GP first.')),
      h('section', { id: 'start', class: 'card' }, h('h2', {}, 'Start your diary'), form([field('What would you like?', select('service', names.map((n) => [n, n]))), field('What would you like to change?', h('textarea', { name: 'goal', rows: 2, required: true })), field('Conditions and medicines, or write none', input('health', { required: true })), field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { type: 'tel', required: true })), h('label', { class: 'row' }, input('adult', { type: 'checkbox', required: true }), 'I am 18 or over')], 'Start', async (v) => { const r = await api('/public/clients', 'POST', { ...v, adult: !!v.adult }); swap(out, h('p', {}, h('a', { href: `/?diary=${r.token}` }, 'Open your food diary'))) }), out),
      h('footer', {}, `${s.registration} · ${s.phone} · `, h('a', { href: '/?admin' }, 'Practice sign-in')))))
}

async function diaryPage(token, given) {
  const c = given ?? await api('/public/diary/' + token)
  const post = async (body) => diaryPage(token, await api('/public/diary/' + token, 'POST', body))
  const p = c.plan
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, c.practice), h('div', { class: 'card' }, h('h2', {}, c.name), h('p', {}, `Aim: ${c.goal}`)),
    p && h('div', { class: 'card stack' }, h('h2', {}, 'Your two changes'), p.note && h('p', {}, p.note), ['first', 'second'].map((k) => h('div', {}, h('label', { class: 'row tick' }, h('input', { type: 'checkbox', checked: !!p.today?.[k], onchange: guard((e) => post({ what: 'tick', first: !!p.today?.first, second: !!p.today?.second, [k]: e.target.checked })) }), p[k]), h('progress', { max: 14, value: p[`${k}Count`], 'aria-label': p[k] }), h('span', { class: 'muted' }, ` ${p[`${k}Count`]} of ${p.days} days`))), h('p', { class: 'muted' }, `Tick what you managed today. Check in ${day(p.due)}.`)),
    c.state !== 'finished' && h('div', { class: 'card' }, h('h2', {}, 'Food diary'), form([h('div', { class: 'row' }, field('Day', input('date', { type: 'date', value: c.today, max: c.today })), field('Meal', select('meal', c.meals.map((m) => [m, m]))), field('How you felt, 1 to 5', input('feel', { type: 'number', min: 1, max: 5, value: 3, required: true }))), field('What did you have?', input('ate', { required: true }))], 'Add to diary', (v) => post({ what: 'meal', ...v }))),
    c.diary.length > 0 && h('div', { class: 'card' }, c.diary.map((m) => h('div', { class: 'row between entry' }, h('span', {}, `${day(m.date)} · ${m.meal} · ${m.ate} · felt ${m.feel}`), c.state !== 'finished' && h('button', { class: 'ghost', 'aria-label': `Remove ${m.ate}`, onclick: guard(() => post({ what: 'unmeal', meal: m.id })) }, '×')))),
    c.past.map((x) => h('div', { class: 'card' }, h('strong', {}, `${day(x.start)}: ${x.first} + ${x.second}`), h('p', {}, x.outcome))), h('p', { class: 'muted' }, `Ring ${c.phone}`)))
}

const admin = () => shell({ root, appName: 'Sorrel Lane Nutrition', screens: {
  clients: { label: 'Clients', async render(state) {
    const d = await api('/practice')
    const post = async (cid, body) => { await api(`/clients/${cid}`, 'POST', body); await state.show() }
    return [head('Clients'), d.clients.map((c) => { const p = c.plan; const due = p && d.today >= p.due; return h('details', { class: 'card', open: state.open === c.id, ontoggle: (e) => { if (e.target.open) state.open = c.id } }, h('summary', {}, `${c.name} · ${c.service} `, badge(c.state, c.state === 'finished' ? '' : 'good'), due ? badge('check in due', 'warn') : null), h('p', { class: 'muted' }, `${c.phone} · ${c.email} · ${money(d.prices[c.service], d.currency)}`), h('p', {}, `Aim: ${c.goal}`), h('p', {}, `Health: ${c.health}`),
      c.diary.slice(0, 15).map((m) => h('p', { class: 'muted' }, `${day(m.date)} · ${m.meal} · ${m.ate} · ${m.feel}/5`)),
      p && h('p', {}, `Running: ${p.first} (${p.firstCount}/${p.days}) and ${p.second} (${p.secondCount}/${p.days})`),
      c.past.map((x) => h('p', { class: 'muted' }, `${day(x.start)} · ${x.first} + ${x.second} · ${x.outcome}`)),
      c.state !== 'finished' && !p && form([field('First change', input('first', { required: true })), field('Second change', input('second', { required: true })), field('Note', input('note'))], 'Send plan', (v) => post(c.id, { what: 'plan', ...v })),
      due && form([field('How it went and what next', input('outcome', { required: true }))], 'Record check in', (v) => post(c.id, { what: 'checkin', ...v })),
      c.state !== 'finished' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Finish with ${c.name}?`)) await post(c.id, { what: 'finish' }) }) }, 'Finish')) }), !d.clients.length && h('p', { class: 'muted' }, 'No clients yet.')]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('diary')) guard(() => diaryPage(q.get('diary')))()
else guard(site)()
