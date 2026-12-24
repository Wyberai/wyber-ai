import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
const area = (name, label, value = '') => { const t = h('textarea', { name, rows: 5, 'aria-label': label, required: true }); t.value = value; return t }
const candle = () => h('div', { class: 'candle', 'aria-hidden': 'true' }, h('i'), h('b'))

async function site() {
  const d = await api('/public/home')
  const said = h('p', { role: 'status', class: 'said' })
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, d.home), h('a', { href: `tel:${d.phone.replace(/\s/g, '')}` }, `Any hour: ${d.phone}`)),
    h('section', { class: 'mosaic' }, h('div', { class: 'tile words' }, h('h1', {}, 'Unhurried help at a hard time'), h('p', {}, 'A family funeral director with printed prices, a quiet room and someone awake at any hour.'), h('a', { class: 'cta', href: '#speak' }, 'Speak to us')), h('div', { class: 'tile' }, candle())),
    h('section', { id: 'prices' }, h('h2', {}, 'Our prices'), h('div', { class: 'tilts' }, d.prices.filter((p) => p.main).map((p) => h('div', { class: 'tilt' }, h('strong', {}, p.name), h('b', {}, money(p.price, d.currency))))), h('ul', { class: 'extras' }, d.prices.filter((p) => !p.main).map((p) => h('li', {}, h('span', {}, p.name), h('span', {}, money(p.price, d.currency)))))),
    h('section', { id: 'how' }, h('h2', {}, 'What happens'), h('ol', { class: 'steps' }, ['Call at any hour', 'We explain the choices', 'Arrange at your pace'].map((x) => h('li', {}, x)))),
    h('section', { id: 'speak', class: 'card' }, h('h2', {}, 'Ask us to ring you'), h('p', {}, `If someone has just died, please ring ${d.phone} now. This form is for when you would rather we rang you.`), form([field('Your name', input('name', { required: true })), field('Your phone', input('phone', { type: 'tel', required: true })), field('Anything you would like us to know', input('message', { maxlength: 600 })), h('label', { class: 'row' }, input('urgent', { type: 'checkbox' }), 'Someone has just died')], 'Ask for a call', async (v) => { const r = await api('/public/calls', 'POST', { ...v, urgent: !!v.urgent }); said.textContent = r.urgent ? `We have your message. Please also ring ${r.ring} so we can speak now.` : 'Thank you. We will ring you, gently and soon.' }), said),
    h('footer', {}, h('a', { href: '/?admin' }, 'Staff sign-in'))))
}

async function familyPage(token, given) {
  const f = given ?? await api('/public/family/' + token)
  const post = async (body) => familyPage(token, await api('/public/family/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, f.home), h('div', { class: 'card stack' }, h('h2', {}, `In memory of ${f.remembering}`), h('p', {}, f.date ? `${f.service || 'Service'} · ${day(f.date)} at ${f.time}` : 'No date chosen yet. There is no rush.')),
    h('div', { class: 'card stack' }, h('h2', {}, 'Your estimate'), f.lines.map((l) => h('div', { class: 'row between' }, l.name, h('span', {}, money(l.amount, f.currency)))), h('div', { class: 'row between' }, h('strong', {}, 'Total'), h('strong', {}, money(f.total, f.currency)))),
    h('div', { class: 'card stack' }, h('h2', {}, 'Still to do'), f.tasks.map((t) => h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!t.done, disabled: t.whose !== 'family', onchange: guard(() => post({ what: 'task', task: t.id })) }), `${t.what}${t.whose === 'us' ? ' (we do this)' : ''}`))),
    f.wording && h('div', { class: 'card stack' }, h('h2', {}, 'Wording to check'), h('p', { class: 'wording' }, f.wording), f.approved ? badge(`you approved this on ${day(f.approved)}`, 'good') : h('button', { class: 'primary', onclick: guard(() => post({ what: 'approve', wording: f.wording })) }, 'This is right')), h('p', { class: 'muted' }, `Ring us at any hour: ${f.call}.`)))
}

function card(f, state, d) {
  const post = async (body) => { await api(`/families/${f.id}`, 'POST', body); await state.show() }
  return h('details', { class: 'card stack', open: state.open === f.id, ontoggle: (e) => { if (e.target.open) state.open = f.id } }, h('summary', {}, `${f.remembering} · ${f.contact} `, badge(f.date ? `${f.date} ${f.time}` : 'no date yet', f.date ? 'good' : 'warn')), h('p', {}, f.phone), h('p', {}, h('a', { href: `/?family=${f.token}`, target: '_blank', rel: 'noopener' }, 'Family page (share this link with them only)')),
    h('h3', {}, `Estimate ${money(f.total, d.currency)}`), f.lines.map((l) => h('div', { class: 'row between' }, `${l.name} ${money(l.amount, d.currency)}`, h('button', { class: 'ghost', 'aria-label': `Remove ${l.name}`, onclick: guard(() => post({ what: 'remove', price: l.price })) }, '×'))), form([field('Add to estimate', select('price', d.prices.map((p) => [p.id, `${p.name} · ${money(p.price, d.currency)}`])))], 'Add', (v) => post({ what: 'add', price: v.price })),
    form([h('div', { class: 'row' }, field('Date', input('date', { type: 'date', value: f.date ?? '', required: true })), field('Time', select('time', d.times.map((t) => [t, t]), f.time ?? d.times[0])))], 'Hold the date', (v) => post({ what: 'date', ...v })),
    h('h3', {}, 'Steps'), f.tasks.map((t) => h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!t.done, onchange: guard(() => post({ what: 'task', task: t.id })) }), `${t.what} (${t.whose})`)),
    form([field('Order of service wording', area('wording', 'Order of service wording', f.wording))], 'Send for approval', (v) => post({ what: 'wording', wording: v.wording })), f.wording && badge(f.approved ? 'approved by family' : 'waiting for family', f.approved ? 'good' : 'warn'),
    h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Close this file?')) await post({ what: 'close' }) }) }, 'Close file'))
}

const admin = () => shell({ root, appName: 'Ashgrove Funeral Care', screens: {
  calls: { label: 'Calls', async render(state) { const d = await api('/desk'); return [head('Calls to return'), d.calls.map((c) => h('div', { class: 'card row between' }, h('span', {}, `${c.name} · ${c.phone} · ${new Date(c.at).toLocaleString()} ${c.message}`), c.urgent ? badge('urgent', 'bad') : null, h('button', { onclick: guard(async () => { await api(`/calls/${c.id}`, 'POST', {}); await state.show() }) }, 'I have rung'))), !d.calls.length && h('p', { class: 'muted' }, 'No calls waiting.')] } },
  families: { label: 'Families', async render(state) { const d = await api('/desk'); return [head('Families'), d.families.map((f) => card(f, state, d)), !d.families.length && h('p', { class: 'muted' }, 'No open files.'), h('div', { class: 'card' }, h('h2', {}, 'Open a file'), form([field('Who we are caring for', input('remembering', { required: true })), field('Family contact', input('contact', { required: true })), field('Phone', input('phone', { type: 'tel', required: true }))], 'Open file', async (v) => { const r = await api('/families', 'POST', v); state.open = r.id; await state.show() }))] } },
  settings: { label: 'Admin', owner: true, async render(state) { const d = await api('/desk'); return [head('Admin'), h('div', { class: 'card' }, h('h2', {}, 'Printed prices'), d.prices.map((p) => form([field(p.name, input('price', { type: 'number', value: p.price / 100 }))], 'Save', async (v) => { await api(`/prices/${p.id}`, 'POST', { price: toCents(v.price) }); await state.show() }))), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('family')) guard(() => familyPage(q.get('family')))()
else guard(site)()
