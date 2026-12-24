import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const often = (w) => w === 1 ? 'every week' : `every ${w} weeks`
const flip = () => h('button', { class: 'flip', 'aria-label': 'Before and after cleaning', onclick: (e) => e.currentTarget.classList.toggle('turned') }, h('span', { class: 'pane dirty' }, h('b', {}, 'Before')), h('span', { class: 'pane clean' }, h('b', {}, 'After')))

async function site() {
  const s = await api('/public/firm')
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'side', 'aria-label': 'Sections' }, h('strong', {}, s.firm), h('a', { href: '#prices' }, 'Guide prices'), h('a', { href: '#how' }, 'How'), h('a', { href: '#join' }, 'Join'), h('a', { href: `tel:${s.phone}` }, s.phone)),
    h('main', {},
      h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'Glass you stop noticing'), h('p', {}, 'Pure water pole cleaning on a regular round, paid after the job and only when the glass is done.'), h('a', { class: 'cta', href: '#join' }, 'Join the round')), flip()),
      h('section', { id: 'prices' }, h('h2', {}, 'Guide prices'), h('ul', { class: 'rows' }, Object.entries(s.properties).map(([name, p]) => h('li', {}, h('strong', {}, name), h('span', {}, `from ${money(p, s.currency)}`)))), h('p', { class: 'muted' }, 'Your fixed price comes after we have seen the windows.')),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Send a photo', 'Fixed price', 'We text the day before'].map((x) => h('li', {}, x)))),
      h('section', { id: 'join', class: 'card' }, h('h2', {}, 'Describe your windows'), form([field('Property', select('property', Object.keys(s.properties).map((p) => [p, p]))), field('How often', select('weeks', s.every.map((w) => [w, often(w)]))), field('Windows: how many, anything awkward', h('textarea', { name: 'look', rows: 3, required: true })), field('Your name', input('name', { required: true })), field('Address', input('address', { required: true })), field('Postcode', input('postcode', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Get a fixed price', async (v) => { const r = await api('/public/customers', 'POST', v); location.href = `/?round=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Van sign-in')))))
}

async function roundPage(token, given) {
  const c = given ?? await api('/public/round/' + token)
  const post = async (body) => roundPage(token, await api('/public/round/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, c.firm), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, c.address), badge({ asked: 'being priced', priced: 'price ready', round: 'on the round', left: 'left' }[c.state], c.state === 'left' ? 'bad' : 'good')), h('p', {}, `${c.property} · ${often(c.weeks)}`), c.price && h('p', { class: 'figure' }, money(c.price, c.currency)), c.state === 'round' && h('p', {}, `Next clean ${day(c.due)}`), c.owing > 0 && h('p', { class: 'error' }, `${money(c.owing, c.currency)} to pay`),
      c.state === 'priced' && h('button', { class: 'primary', onclick: guard(() => post({ what: 'join' })) }, 'Yes, put me on the round'), c.state === 'round' && h('div', { class: 'row' }, h('button', { onclick: guard(async () => { if (confirm('Skip the next clean?')) await post({ what: 'skip' }) }) }, 'Skip next'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Leave the round?')) await post({ what: 'leave' }) }) }, 'Leave the round'))),
    c.state !== 'left' && h('div', { class: 'card stack' }, form([field('Change how often', select('weeks', c.every.map((w) => [w, often(w)]), c.weeks))], 'Change', (v) => post({ what: 'often', ...v })), form([field('Gate codes, dogs, anything to know', input('access', { value: c.access }))], 'Save note', (v) => post({ what: 'access', ...v }))),
    c.visits.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Visits'), c.visits.map((x) => h('div', { class: 'row between' }, `${day(x.date)} · ${x.result}${x.note ? ` · ${x.note}` : ''}`, x.result === 'done' ? badge(x.paid ? 'paid' : money(x.price, c.currency), x.paid ? 'good' : 'warn') : null))), h('p', { class: 'muted' }, `Not happy with a pane? Ring ${c.phone} within two days.`)))
}

const admin = () => shell({ root, appName: 'Skyline Window Cleaning', screens: {
  today: { label: 'Today', async render(state) {
    const d = await api('/van')
    const post = async (c, body) => { await api(`/customers/${c.id}`, 'POST', body); await state.show() }
    const whole = (path, ask, say) => h('button', { onclick: guard(async () => { if (ask && !confirm(ask)) return; const r = await api(path, 'POST', {}); await state.show(); alert(say(r)) }) }, path.endsWith('rain') ? 'Rain day' : 'Text tomorrow')
    return [head('Today', whole('/van/remind', null, (r) => `${r.sent} reminders queued`), whole('/van/rain', 'Move all of today\'s cleans?', (r) => `${r.moved} moved to ${r.to}`)), d.round.map((c) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${c.address}, ${c.postcode}`), badge(money(c.price, d.currency))), h('p', { class: 'muted' }, `${c.name} · ${c.phone}${c.access ? ` · ${c.access}` : ''}${c.owing ? ` · owes ${money(c.owing, d.currency)}` : ''}`), h('button', { class: 'primary', onclick: guard(() => post(c, { what: 'clean', result: 'done' })) }, `Done: ${c.address}`), form([field(`Could not do ${c.address} because`, input('note', { required: true }))], 'Missed', (v) => post(c, { what: 'clean', result: 'missed', ...v })))), !d.round.length && h('p', { class: 'muted' }, 'Nothing due today.')]
  } },
  customers: { label: 'Customers', async render(state) {
    const d = await api('/van')
    const post = async (c, body) => { await api(`/customers/${c.id}`, 'POST', body); await state.show() }
    return [head('Customers'), d.customers.map((c) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${c.name} · ${c.address}`), badge(c.state === 'round' ? `${c.area} · ${day(c.due)}` : c.state, c.state === 'round' ? 'good' : 'warn')), h('p', { class: 'muted' }, `${c.property} · ${often(c.weeks)} · ${c.look}`), c.owing > 0 && h('button', { onclick: guard(() => post(c, { what: 'paid' })) }, `Record ${money(c.owing, d.currency)} paid`), form([field(`Price for ${c.address}`, input('price', { type: 'number', step: '0.01', value: c.price ? c.price / 100 : '', required: true }))], 'Save price', (v) => post(c, { what: 'price', price: toCents(v.price) })))), !d.customers.length && h('p', { class: 'muted' }, 'No customers yet.')]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('round')) guard(() => roundPage(q.get('round')))()
else guard(site)()
