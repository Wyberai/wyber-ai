import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
// Each piece is drawn as a small seascape in its own colour until you hang a photograph.
const art = (hue) => h('div', { class: 'art', style: `--h:${hue}`, 'aria-hidden': 'true' })

async function site(medium) {
  const s = await api('/public/gallery')
  const buy = h('div', { id: 'buy', 'aria-live': 'polite' })
  const take = (w) => { swap(buy, h('div', { class: 'card stack' }, h('h3', {}, `${w.title}, ${money(w.price, s.currency)}`), form([field('Delivery', select('delivery', [['collect', 'I will collect'], ['deliver', `Deliver (${money(s.delivery, s.currency)})`]])), field('Address, if delivering', input('address')), w.price >= s.spreadFrom && field('Pay in', select('months', [1, 3, 6, 10].map((n) => [n, n === 1 ? 'One payment' : `${n} monthly instalments, no interest`]))), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Reserve for three days', async (v) => { const r = await api('/public/reserve', 'POST', { ...v, work: w.id }); location.href = `/?sale=${r.token}` }))); buy.scrollIntoView({ behavior: 'smooth' }) }
  const wall = s.works.filter((w) => !medium || w.medium === medium)
  const names = ['Winter Light', 'Tide Lines', 'Clay and Salt', 'New Voices', 'Printmakers Room', 'Harbour Studies', 'Open Studio', 'Members Evening']
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'side', 'aria-label': 'Sections' }, h('strong', {}, s.gallery), h('a', { href: '#wall' }, 'The wall'), h('a', { href: '#on' }, 'What is on'), h('a', { href: '#how' }, 'How'), h('a', { href: `tel:${s.phone}` }, s.phone)),
    h('main', {},
      h('section', { class: 'hero' }, h('div', { class: 'mosaic' }, [205, 32, 172, 350, 225].map((x) => art(x))), h('h1', {}, 'Art made within sight of the sea'), h('p', {}, 'A two room gallery showing coastal makers, with interest free payments on larger pieces.'), h('a', { class: 'cta', href: '#on' }, 'Reserve a visit')),
      h('div', { class: 'marquee', 'aria-hidden': 'true' }, h('div', {}, names.concat(names).map((n) => h('span', {}, n)))),
      h('section', { id: 'wall' }, h('h2', {}, 'The wall'), h('div', { class: 'row' }, ['', ...s.media].map((m) => h('button', { class: (medium ?? '') === m ? 'primary' : '', 'aria-pressed': String((medium ?? '') === m), onclick: guard(() => site(m || undefined)) }, m || 'Everything'))), h('div', { class: 'works' }, wall.map((w) => h('figure', {}, art(w.hue), h('figcaption', {}, h('strong', {}, w.title), h('span', {}, `${w.maker} · ${w.medium} · ${w.size}`), h('span', {}, money(w.price, s.currency))), w.state === 'wall' ? h('button', { onclick: () => take(w) }, `Reserve ${w.title}`) : badge(w.state === 'sold' ? 'sold' : 'held', 'warn')))), !wall.length && h('p', {}, 'New work is being hung.'), buy),
      h('section', { id: 'on' }, h('h2', {}, 'Coming up'), s.events.map((e) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${e.title} · ${day(e.date)}`), badge(e.left ? `${e.left} places` : 'full', e.left ? 'good' : 'warn')), e.left > 0 && h('details', {}, h('summary', {}, `Come to ${e.title}`), form([field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('People', input('people', { type: 'number', min: 1, max: 6, value: 2 }))], 'Put us on the list', async (v) => { await api('/public/visit', 'POST', { ...v, event: e.id }); await site(medium) })))), !s.events.length && h('p', {}, 'The next opening is being planned.')),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['See what is on', 'Visit or reserve', 'Delivery arranged'].map((x) => h('li', {}, x)))),
      h('footer', {}, h('a', { href: '/?admin' }, 'Gallery sign-in')))))
}

async function salePage(token) {
  const s = await api('/public/sale/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, s.gallery), art(s.work.hue), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, s.work.title), badge({ held: 'held for you', paying: 'paying', paid: 'paid', done: 'yours', lapsed: 'released' }[s.state], s.state === 'lapsed' ? 'bad' : 'good')), h('p', {}, `${s.work.maker} · ${s.work.medium} · ${s.work.size}`), h('p', {}, `${money(s.total, s.currency)}${s.months > 1 ? ` in ${s.months} instalments of ${money(s.instalment, s.currency)}` : ''} · paid ${money(s.paid, s.currency)}`), s.state === 'held' && h('p', {}, `Pay at the gallery or ring ${s.phone} by ${day(s.until)}.`), h('p', {}, s.delivery === 'deliver' ? `Delivery to ${s.address}` : 'To collect from the gallery'), s.sent && h('p', {}, `Left us on ${day(s.sent)}`))))
}

const admin = () => shell({ root, appName: 'Driftwood Gallery', screens: {
  sales: { label: 'Sales', async render(state) {
    const d = await api('/office')
    const post = async (s, body) => { await api(`/sales/${s.id}`, 'POST', body); await state.show() }
    return [head('Sales'), d.sales.map((s) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${s.title} · ${s.name}`), badge(s.state, s.state === 'paid' ? 'good' : 'warn')), h('p', { class: 'muted' }, `${s.phone} · ${s.email} · ${money(s.paid, d.currency)} of ${money(s.total, d.currency)} · ${s.delivery === 'deliver' ? s.address : 'collect'}${s.state === 'held' ? ` · held until ${s.until}` : ''}`), s.paid < s.total && form([field(`Payment for ${s.title}`, input('amount', { type: 'number', step: '0.01', required: true }))], 'Record', (v) => post(s, { what: 'payment', amount: toCents(v.amount) })), h('div', { class: 'row' }, s.state === 'paid' && h('button', { onclick: guard(() => post(s, { what: 'sent' })) }, 'Handed over'), s.state === 'held' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Release this piece?')) await post(s, { what: 'release' }) }) }, 'Release')))), !d.sales.length && h('p', { class: 'muted' }, 'No open sales.')]
  } },
  wall: { label: 'Wall', async render(state) {
    const d = await api('/office')
    const save = (path, extra = (v) => v) => async (v) => { await api(path, 'POST', extra(v)); await state.show() }
    return [head('Wall'), d.works.map((w) => h('div', { class: 'card row between' }, `${w.title} · ${w.maker} · ${money(w.price, d.currency)}`, badge(w.state, w.state === 'sold' ? 'good' : ''))), d.makers.length ? h('div', { class: 'card' }, h('h2', {}, 'Hang a piece'), form([field('Maker', select('maker', d.makers.map((m) => [m.id, m.name]))), field('Title', input('title', { required: true })), h('div', { class: 'row' }, field('Medium', select('medium', d.media.map((m) => [m, m]))), field('Price', input('price', { type: 'number', step: '0.01', required: true }))), field('Size', input('size', { required: true })), field('Colour of the drawing, 0 to 359', input('hue', { type: 'number', min: 0, max: 359, value: 200 }))], 'Hang it', save('/works', (v) => ({ ...v, price: toCents(v.price) })))) : h('p', { class: 'muted' }, 'Add a maker first.'), h('div', { class: 'card' }, h('h2', {}, 'New date'), form([field('Event', input('title', { required: true })), h('div', { class: 'row' }, field('Date', input('date', { type: 'date', min: d.today, required: true })), field('Places', input('places', { type: 'number', min: 1, value: 20 })))], 'Add date', save('/events'))), d.events.map((e) => h('p', {}, `${day(e.date)} · ${e.title} · ${e.guests.map((g) => `${g.name} (${g.people})`).join(', ') || 'no one yet'}`))]
  } },
  makers: { label: 'Makers', owner: true, async render(state) { const d = await api('/office'); return [head('Makers'), d.makers.map((m) => h('div', { class: 'card row between' }, `${m.name} · keeps ${m.share}% · ${m.pieces} sold · owed ${money(m.due, d.currency)}`, m.pieces ? h('button', { onclick: guard(async () => { if (!confirm(`Mark ${money(m.due, d.currency)} paid to ${m.name}?`)) return; await api(`/makers/${m.id}/settle`, 'POST', {}); await state.show() }) }, 'Paid them') : null)), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Maker', input('name', { required: true })), field('Their share %', input('share', { type: 'number', min: 1, max: 100, value: 60 })))], 'Add maker', async (v) => { await api('/makers', 'POST', v); await state.show() }))] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('sale')) guard(() => salePage(q.get('sale')))()
else guard(() => site())()
