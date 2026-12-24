import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const list = (c) => Object.entries(c ?? {}).map(([k, n]) => `${n} × ${k}`).join(', ')

async function site() {
  const s = await api('/public/laundry')
  const dates = h('div', {})
  const pick = (r) => { const x = s.rounds.find((y) => y.round === Number(r)); swap(dates, field('First collection', select('date', x.dates.map((d) => [d, day(d)])))) }
  pick(s.rounds[0].round)
  const round = select('round', s.rounds.map((r) => [r.round, r.label]))
  round.addEventListener('change', () => pick(round.value))
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, s.laundry), h('nav', {}, h('a', { href: '#prices' }, 'Prices'), h('a', { href: '#how' }, 'How'), h('a', { href: '#book' }, 'Collect'))),
    h('main', {},
      h('section', { class: 'giant' }, h('h1', {}, 'Linen back folded like new'), h('p', {}, 'A commercial laundry with a soft spot for small customers and a van that keeps its times.'), h('a', { class: 'cta', href: '#book' }, 'Arrange collection')),
      h('section', { id: 'prices' }, h('h2', {}, 'By the piece'), h('ul', { class: 'rows' }, s.prices.map((p) => h('li', {}, h('span', {}, p.item), h('b', {}, money(p.pence, s.currency)))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Book a collection', 'Washed separately', 'Returned in two days'].map((x) => h('li', {}, x)))),
      h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Book a collection'), form([field('For', select('kind', s.kinds.map((k) => [k, k]))), field('Round', round), dates, h('label', { class: 'row' }, input('weekly', { type: 'checkbox' }), 'Collect every week'), field('Your name', input('name', { required: true })), field('Address', input('address', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Arrange it', async (v) => { const r = await api('/public/accounts', 'POST', { ...v, weekly: !!v.weekly }); location.href = `/?linen=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Laundry sign-in')))))
}

async function linenPage(token, given) {
  const a = given ?? await api('/public/linen/' + token)
  const post = async (body) => linenPage(token, await api('/public/linen/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, a.laundry), h('div', { class: 'card stack' }, h('h2', {}, a.name), h('p', {}, `${a.address} · ${a.round}${a.weekly ? ' · every week' : ''}`), a.stopped && badge('collections stopped', 'bad')),
    a.bags.map((b) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `Collect ${day(b.collect)}, back ${day(b.back)}`), badge({ due: 'booked', washing: 'in the wash', packed: 'packed', delivered: 'delivered' }[b.state], b.state === 'delivered' ? 'good' : 'warn')), b.counted && h('p', {}, `Counted in: ${list(b.counted)}`), b.returned && h('p', {}, `Coming back: ${list(b.returned)}`), b.note && h('p', { class: 'error' }, b.note), b.total > 0 && h('p', {}, money(b.total, a.currency)))),
    a.invoices.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Invoices'), a.invoices.map((i) => h('p', {}, `${i.ref} · ${day(i.date)} · ${money(i.total, a.currency)} · ${i.paid ? 'paid' : 'to pay'}`))),
    a.dates.length > 0 && h('div', { class: 'card' }, form([field('Another collection', select('date', a.dates.map((d) => [d, day(d)])))], 'Add it', (v) => post({ what: 'book', ...v }))),
    !a.stopped && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Stop future collections?')) await post({ what: 'stop' }) }) }, 'Stop collections'), h('p', { class: 'muted' }, `Ring ${a.phone}`)))
}

const counts = (items, start) => h('div', { class: 'counts' }, items.map((k) => field(k, input(`n:${k}`, { type: 'number', min: 0, value: start?.[k] ?? '' }))))
const read = (v) => Object.fromEntries(Object.entries(v).filter(([k]) => k.startsWith('n:')).map(([k, n]) => [k.slice(2), n === '' ? 0 : n]))

const admin = () => shell({ root, appName: 'Bluebell Laundry House', screens: {
  van: { label: 'Van and wash', async render(state) {
    const d = await api('/house')
    const post = async (b, body) => { await api(`/bags/${b.id}`, 'POST', body); await state.show() }
    return [head('Van and wash'), d.bags.map((b) => h('details', { class: 'card', open: state.open === b.id, ontoggle: (e) => { if (e.target.open) state.open = b.id } }, h('summary', {}, `${day(b.collect)} · ${b.name} · ${b.address} `, badge(b.state, b.state === 'due' ? 'warn' : '')), h('p', { class: 'muted' }, `${b.kind} · ${b.phone} · back ${day(b.back)}`),
      b.state === 'due' && b.collect <= d.today && [form([counts(d.items)], 'Count and collect', (v) => post(b, { what: 'collect', counts: read(v) })), h('button', { class: 'ghost', onclick: guard(() => post(b, { what: 'miss' })) }, 'Nobody in')],
      b.state === 'washing' && form([counts(Object.keys(b.counted), b.counted), field('Note if anything is missing or damaged', input('note'))], 'Pack', (v) => post(b, { what: 'pack', counts: read(v), note: v.note })),
      b.state === 'packed' && h('button', { class: 'primary', onclick: guard(() => post(b, { what: 'deliver' })) }, `Delivered to ${b.name}`))), !d.bags.length && h('p', { class: 'muted' }, 'Nothing on the rounds.')]
  } },
  money: { label: 'Invoices', async render(state) { const d = await api('/house'); return [head('Invoices'), d.unbilled.map((u) => h('div', { class: 'card row between' }, `${u.name} · ${u.bags} delivered · ${money(u.total, d.currency)}`, h('button', { onclick: guard(async () => { await api('/invoices', 'POST', { account: u.id }); await state.show() }) }, `Invoice ${u.name}`))), d.invoices.map((i) => h('div', { class: 'card row between' }, `${i.ref} · ${i.name} · ${money(i.total, d.currency)}`, i.paid ? badge('paid', 'good') : h('button', { onclick: guard(async () => { await api(`/invoices/${i.id}/paid`, 'POST', {}); await state.show() }) }, `${i.ref} paid`))), !d.unbilled.length && !d.invoices.length && h('p', { class: 'muted' }, 'Nothing to invoice.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('linen')) guard(() => linenPage(q.get('linen')))()
else guard(site)()
