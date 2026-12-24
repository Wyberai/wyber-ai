import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })
const court = () => h('div', { class: 'mosaic', 'aria-hidden': 'true' }, Array.from({ length: 8 }, (_, i) => h('i', { style: `--i:${i}` }, h('b'))))

async function site() {
  const s = await api('/public/court')
  swap(root, h('div', { class: 'site' },
    h('main', {},
      h('section', { class: 'hero' }, h('div', {}, h('h1', {}, 'Later living with your own front door'), h('p', {}, 'Forty flats around a planted court, with a warden on site and lunch for anyone who wants company.'), h('a', { class: 'cta', href: '#visit' }, 'Arrange a viewing')), court()),
      h('section', { id: 'homes' }, h('h2', {}, 'Homes'), h('ul', { class: 'rows' }, s.types.map((t) => h('li', {}, h('strong', {}, t.type), h('span', {}, `from ${money(t.from, s.currency)} a month`), badge(t.free ? `${t.free} free now` : 'waiting list', t.free ? 'good' : 'warn')))), h('p', {}, Object.entries(s.extras).map(([n, p]) => `${n} ${money(p, s.currency)}`).join(' · '))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Come for lunch', 'View the flats', 'Move when you are ready'].map((x) => h('li', {}, x)))),
      h('section', { id: 'visit', class: 'card' }, h('h2', {}, 'Come for lunch'), form([field('Day', select('visit', s.visits.map((d) => [d, day(d)]))), field('Home you have in mind', select('type', s.types.map((t) => [t.type, t.type]))), field('Name of the person moving', input('name', { required: true })), h('div', { class: 'row' }, field('Their age', input('age', { type: 'number', min: 18, max: 120, required: true })), field('How many for lunch', input('guests', { type: 'number', min: 1, max: 3, value: 2 }))), field('Anything you cannot eat', input('diet')), field('Family contact (optional)', input('kin')), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Book lunch', async (v) => { const r = await api('/public/people', 'POST', v); location.href = `/?home=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Warden sign-in'))),
    h('aside', {}, h('strong', {}, s.court), h('a', { href: '#homes' }, 'Homes'), h('a', { href: '#how' }, 'How'), h('a', { href: '#visit' }, 'Lunch'), h('a', { href: `tel:${s.phone}` }, s.phone))))
}

async function myPage(token, given) {
  const p = given ?? await api('/public/person/' + token)
  const post = async (body) => myPage(token, await api('/public/person/' + token, 'POST', body))
  const picked = new Set(p.extras)
  swap(root, h('div', { class: 'narrow stack big' }, h('h1', {}, p.court), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, p.name), badge({ visit: 'coming to lunch', waiting: 'on the waiting list', offered: 'an offer for you', accepted: 'moving in', resident: p.home, declined: 'declined', left: 'moved on' }[p.state], p.state === 'resident' ? 'good' : 'warn')), p.visit && h('p', {}, `Lunch on ${day(p.visit)} at 12.30`), p.home && h('p', {}, `${p.home} · ${p.type} · ${money(p.monthly, p.currency)} a month`),
      p.state === 'offered' && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(async () => { if (confirm('Accept this home?')) await post({ what: 'accept' }) }) }, 'Yes please'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Turn it down?')) await post({ what: 'decline' }) }) }, 'No thank you'))),
    p.state === 'resident' && h('button', { class: 'well', disabled: p.well, onclick: guard(() => post({ what: 'well' })) }, p.well ? 'Thank you, we know you are well today' : 'I am well today'),
    p.menu.length > 0 && h('div', { class: 'card stack' }, h('h2', {}, 'Lunch'), p.menu.map((m) => h('div', { class: 'stack meal' }, h('strong', {}, day(m.date)), h('div', { class: 'row' }, [m.main, m.other].map((c) => h('button', { class: m.choice === c ? 'primary' : '', 'aria-pressed': String(m.choice === c), disabled: !m.open, onclick: guard(() => post({ what: 'lunch', date: m.date, choice: m.choice === c ? '' : c })) }, c)))))),
    ['accepted', 'resident'].includes(p.state) && h('div', { class: 'card stack' }, h('h2', {}, 'Extras'), Object.entries(p.prices).map(([n, price]) => h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: picked.has(n), onchange: guard((e) => { if (e.target.checked) picked.add(n); else picked.delete(n); return post({ what: 'extras', extras: [...picked] }) }) }), `${n} · ${money(price, p.currency)} a month`))), h('p', {}, `The warden: ${p.phone}. In an emergency ring 999.`)))
}

const admin = () => shell({ root, appName: 'Maple Court Residences', screens: {
  today: { label: 'Today', async render(state) {
    const d = await api('/warden')
    const residents = d.people.filter((p) => p.state === 'resident')
    return [head('Today'), h('h2', {}, `Not yet heard from: ${residents.filter((p) => !p.well).length}`), residents.map((p) => h('div', { class: 'card row between' }, `${p.home} · ${p.name}`, p.well ? badge(p.well === 'self' ? 'said so' : `seen by ${p.well}`, 'good') : h('button', { onclick: guard(async () => { await api(`/people/${p.id}`, 'POST', { what: 'well' }); await state.show() }) }, 'Seen and well'))), !residents.length && h('p', { class: 'muted' }, 'No residents yet.'), h('h2', {}, `Lunch: ${d.lunch.length + d.visitors.reduce((n, v) => n + v.guests, 0)} covers`), d.lunch.map((l) => h('p', {}, `${l.choice} · ${l.name} (${l.home})${l.diet ? ` · ${l.diet}` : ''}`)), d.visitors.map((v) => h('p', {}, `Visitors: ${v.name}, ${v.guests}${v.diet ? ` · ${v.diet}` : ''}`)), h('div', { class: 'card' }, h('h2', {}, 'Set the menu'), form([field('Date', input('date', { type: 'date', min: d.today, value: d.today })), h('div', { class: 'row' }, field('Main', input('main', { required: true })), field('Alternative', input('other', { required: true })))], 'Save menu', async (v) => { await api('/menu', 'POST', v); await state.show() }))]
  } },
  people: { label: 'People', async render(state) {
    const d = await api('/warden')
    const post = async (p, body) => { await api(`/people/${p.id}`, 'POST', body); await state.show() }
    return [head('People'), d.people.map((p) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${p.name} · ${p.age} · ${p.type}`), badge(p.state, p.state === 'resident' ? 'good' : 'warn')), h('p', { class: 'muted' }, `${p.phone} · ${p.email}${p.kin ? ` · family ${p.kin}` : ''}${p.visit ? ` · lunch ${p.visit}` : ''}${p.monthly ? ` · ${money(p.monthly, d.currency)} a month` : ''}`), h('div', { class: 'row' }, p.state === 'visit' && h('button', { onclick: guard(() => post(p, { what: 'wait' })) }, 'Waiting list'), p.state === 'accepted' && h('button', { onclick: guard(() => post(p, { what: 'move' })) }, 'Moved in'), p.state === 'resident' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`${p.name} has left?`)) await post(p, { what: 'leave' }) }) }, 'Left')), p.freeHomes.length ? form([field(`Home for ${p.name}`, select('home', p.freeHomes.map((c) => [c, c])))], 'Offer', (v) => post(p, { what: 'offer', ...v })) : null)), !d.people.length && h('p', { class: 'muted' }, 'No enquiries yet.')]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('home')) guard(() => myPage(q.get('home')))()
else guard(site)()
