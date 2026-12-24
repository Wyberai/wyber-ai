import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
let timer

async function site() {
  const s = await api('/public/board')
  const counts = s.dishes.map((d) => [d, h('input', { type: 'number', min: 0, max: d.left, value: 0, disabled: !d.left, 'aria-label': d.name })])
  const sum = h('p', { class: 'figure', 'aria-live': 'polite' }, money(0, s.currency))
  for (const [, box] of counts) box.addEventListener('input', () => { sum.textContent = money(counts.reduce((n, [d, b]) => n + d.price * Number(b.value || 0), 0), s.currency) })
  const names = s.dishes.filter((d) => d.left).map((d) => d.boat ? `${d.name} off the ${d.boat}` : d.name)
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'rail', 'aria-label': 'Sections' }, h('strong', {}, s.shack), h('a', { href: '#board' }, 'Board'), h('a', { href: '#how' }, 'How'), h('a', { href: `tel:${s.phone}` }, 'Ring')),
    h('main', {},
      h('section', { class: 'centre' }, h('h1', {}, 'Eat it on the wall'), h('p', {}, 'A hatch by the slipway selling what the two boats brought in until it is gone.'), h('a', { class: 'cta', href: '#board' }, s.open ? 'Preorder' : 'Shut today'), h('div', { class: 'marquee', 'aria-hidden': 'true' }, h('div', {}, [...names, ...names].map((n) => h('span', {}, n))))),
      h('section', { id: 'board' }, h('h2', {}, "Today's board"), h('div', { class: 'grid' }, counts.map(([d, box]) => h('label', { class: d.left ? 'tile' : 'tile gone' }, h('strong', {}, d.name), h('span', {}, `${money(d.price, s.currency)} · ${d.left ? `${d.left} left` : 'sold out'}`), h('small', {}, d.allergens === 'none' ? 'no listed allergens' : d.allergens), box))), s.open && s.slots.length ? h('div', { class: 'card stack' }, sum, form([field('Pickup time', select('slot', s.slots.map((x) => [x, x]))), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true }))], 'Order ahead', async (v) => { const r = await api('/public/orders', 'POST', { ...v, items: Object.fromEntries(counts.map(([d, b]) => [d.name, b.value || 0])) }); location.href = `/?ticket=${r.token}` })) : h('p', {}, s.open ? 'No pickup times left today.' : 'The hatch is shut today.')),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Order ahead', 'Pick a time', 'Eat by the water'].map((x) => h('li', {}, x)))),
      h('footer', {}, h('a', { href: '/?admin' }, 'Hatch sign-in')))))
}

async function ticketPage(token, given) {
  const t = given ?? await api('/public/ticket/' + token)
  clearTimeout(timer)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, t.shack), h('div', { class: 'card stack ticket' }, h('p', { class: 'number' }, String(t.number)), badge({ queued: 'in the queue', cooking: 'on the go', ready: 'ready at the hatch', collected: 'enjoy', cancelled: 'cancelled' }[t.state], t.state === 'cancelled' ? 'bad' : 'good'), h('p', {}, `Pick up at ${t.slot}`), t.items.map((i) => h('p', {}, `${i.qty} × ${i.dish}`)), h('p', { class: 'figure' }, money(t.total, t.currency)), h('p', { class: 'muted' }, 'Pay at the hatch'), ['queued', 'cooking'].includes(t.state) && h('p', {}, t.ahead ? `${t.ahead} order${t.ahead > 1 ? 's' : ''} ahead of you` : 'You are next'), t.canCancel && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this order?')) await ticketPage(token, await api(`/public/ticket/${token}/cancel`, 'POST', {})) }) }, 'Cancel')), h('p', { class: 'muted' }, `Ring ${t.phone}`)))
  if (['queued', 'cooking'].includes(t.state)) timer = setTimeout(() => guard(() => ticketPage(token))(), 20000)
}

const admin = () => shell({ root, appName: 'Lowtide Seafood Shack', screens: {
  hatch: { label: 'Hatch', async render(state) {
    const d = await api('/hatch')
    const move = async (t, to) => { await api(`/tickets/${t.id}`, 'POST', { state: to }); await state.show() }
    const next = { queued: ['cooking', 'Cook'], cooking: ['ready', 'Ready'], ready: ['collected', 'Collected'] }
    return [head('Hatch'), h('div', { class: 'row between' }, badge(d.open ? 'hatch open' : 'hatch shut', d.open ? 'good' : 'bad'), h('button', { onclick: guard(async () => { await api('/open', 'POST', { open: !d.open }); await state.show() }) }, d.open ? 'Shut the hatch' : 'Open the hatch'), h('button', { class: 'ghost', onclick: guard(state.show) }, 'Refresh'), h('span', {}, `Taken today ${money(d.taken, d.currency)}`)),
      d.tickets.map((t) => h('div', { class: 'card row between' }, h('span', {}, h('strong', {}, `#${t.number} · ${t.slot} · ${t.name}`), ` ${t.items.map((i) => `${i.qty} ${i.dish}`).join(', ')} · ${money(t.total, d.currency)} · ${t.phone}`), next[t.state] ? h('span', { class: 'row' }, h('button', { class: 'primary', onclick: guard(() => move(t, next[t.state][0])) }, `${next[t.state][1]} #${t.number}`), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Cancel #${t.number}?`)) await move(t, 'cancelled') }) }, 'Cancel')) : badge('collected', 'good'))), !d.tickets.length && h('p', { class: 'muted' }, 'No orders yet today.')]
  } },
  catch: { label: 'Catch', async render(state) { const d = await api('/hatch'); return [head('What came in'), d.dishes.map((x) => h('div', { class: 'card' }, form([h('div', { class: 'row' }, h('strong', {}, `${x.name} · ${x.left} left`), field(`${x.name} portions`, input('portions', { type: 'number', min: 0, value: x.portions })), field('Boat', input('boat', { value: x.boat })))], `Chalk up ${x.name}`, async (v) => { await api('/board', 'POST', { dish: x.name, ...v }); await state.show() })))] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('ticket')) guard(() => ticketPage(q.get('ticket')))()
else guard(site)()
