import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const STEP = { sent: 'details sent', inspecting: 'being inspected', estimate: 'estimate ready', bench: 'on the bench', testing: 'on test', ready: 'ready', return: 'to go back unrepaired', collected: 'collected', declined: 'returned' }
const face = () => { const d = h('div', { class: 'face', 'aria-hidden': 'true' }); d.append(...Array.from({ length: 12 }, (_, i) => h('i', { style: `--i:${i}` })), h('b', { class: 'hour' }), h('b', { class: 'minute' }), h('b', { class: 'second' })); return d }
const chart = (r) => h('ul', { class: 'readings' }, r.map((x) => h('li', {}, h('span', {}, day(x.date)), h('strong', {}, `${x.seconds > 0 ? '+' : ''}${x.seconds}s`))))

async function site() {
  const s = await api('/public/workshop')
  const out = h('div', { 'aria-live': 'polite' })
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, s.workshop), h('nav', {}, h('a', { href: '#work' }, 'Work'), h('a', { href: '#how' }, 'How'), h('a', { href: '#send' }, 'Send details'))),
    h('main', {},
      h('section', { class: 'centre' }, face(), h('h1', {}, 'Ticking again, and keeping time'), h('p', {}, 'A horologist who runs every clock on the bench for a fortnight before calling it mended.'), h('a', { class: 'cta', href: '#send' }, 'Send details')),
      h('section', { id: 'work' }, h('h2', {}, 'At the bench'), h('ul', { class: 'rows' }, s.services.map((x) => h('li', {}, h('a', { href: '#send' }, x))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Describe the clock', 'Estimate after inspection', 'Tested for two weeks'].map((x) => h('li', {}, x))), h('p', { class: 'muted' }, 'For a longcase clock, ask for a home visit; please do not move it with the weights on.')),
      h('section', { id: 'send', class: 'card' }, h('h2', {}, 'Describe the clock'), form([h('div', { class: 'row' }, field('Kind', select('kind', s.kinds.map((k) => [k, k]))), field('It needs', select('service', s.services.map((k) => [k, k])))), field('Age, maker, what it does or will not do', h('textarea', { name: 'story', rows: 4, required: true })), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Send details', async (v) => { const r = await api('/public/clocks', 'POST', v); swap(out, h('p', {}, h('a', { href: `/?clock=${r.token}` }, 'Follow your clock'))) }), out),
      h('footer', {}, `Ring ${s.phone} · `, h('a', { href: '/?admin' }, 'Workshop sign-in')))))
}

async function clockPage(token, given) {
  const c = given ?? await api('/public/clock/' + token)
  const say = async (answer) => clockPage(token, await api('/public/clock/' + token, 'POST', { answer }))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, c.workshop), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, `${c.ticket} · ${c.kind} clock`), badge(STEP[c.state], ['declined', 'return'].includes(c.state) ? 'warn' : 'good')), h('p', {}, c.service), c.received && h('p', {}, `Received ${day(c.received)}. ${c.condition}`), c.estimate && h('div', {}, h('p', {}, c.work), h('p', { class: 'figure' }, money(c.estimate, c.currency))), c.paid ? badge('paid', 'good') : null, c.guarantee && h('p', {}, `Guaranteed until ${day(c.guarantee)}`), c.state === 'estimate' && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(() => say('yes')) }, 'Yes, go ahead'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Have it back unrepaired?')) await say('no') }) }, 'No, I will collect it'))),
    c.readings.length > 0 && h('div', { class: 'card' }, h('h2', {}, `Timekeeping, ${c.testDays} day test`), chart(c.readings), c.verdict && h('p', {}, `${c.verdict.days} days in: ${Math.abs(c.verdict.perDay)} seconds ${c.verdict.perDay < 0 ? 'slow' : 'fast'} a day`)), h('p', { class: 'muted' }, `Ring ${c.phone}`)))
}

function card(c, state, d) {
  const post = async (body, path = '') => { await api(`/clocks/${c.id}${path}`, 'POST', body); await state.show() }
  const act = (what) => guard(() => post({ what }))
  return h('details', { class: 'card', open: state.open === c.id, ontoggle: (e) => { if (e.target.open) state.open = c.id } }, h('summary', {}, `${c.ticket} · ${c.name} · ${c.kind} · ${c.service} `, badge(STEP[c.state], c.state === 'collected' ? 'good' : 'warn'), c.unread ? badge('read today', 'bad') : null), h('p', { class: 'muted' }, `${c.phone} · ${c.email}${c.estimate ? ` · ${money(c.estimate, d.currency)}` : ''}${c.paid ? ' paid' : ''}`), h('p', {}, c.story), c.condition_ && h('p', {}, `On arrival: ${c.condition_}`),
    c.state === 'sent' && form([field('Condition on arrival', input('condition', { required: true }))], 'Book it in', (v) => post({ what: 'receive', ...v })),
    ['inspecting', 'estimate'].includes(c.state) && form([field('What needs doing', h('textarea', { name: 'work', rows: 3, required: true }, c.work)), field('Estimate', input('amount', { type: 'number', step: '0.01', value: c.estimate ? c.estimate / 100 : '', required: true }))], 'Send estimate', (v) => post({ what: 'estimate', work: v.work, amount: toCents(v.amount) })),
    c.state === 'bench' && h('div', { class: 'row' }, c.needsTest ? h('button', { class: 'primary', onclick: act('test') }, 'Start the test') : h('button', { class: 'primary', onclick: act('ready') }, 'Ready')),
    c.state === 'testing' && [chart(c.readings), c.verdict && h('p', {}, `${c.verdict.days} days, ${c.verdict.perDay}s a day`), form([field('Seconds fast today (minus if slow)', input('seconds', { type: 'number', required: true }))], 'Record reading', (v) => post({ what: 'reading', ...v })), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: act('ready') }, 'Passed, ready'), h('button', { class: 'ghost', onclick: act('regulate') }, 'Back to regulate'))],
    c.state === 'ready' && !c.paid ? h('button', { onclick: guard(() => post({}, '/paid')) }, `Paid: ${c.ticket}`) : null,
    ['ready', 'return'].includes(c.state) ? h('button', { class: 'primary', onclick: act('collected') }, `Collected: ${c.ticket}`) : null)
}

const admin = () => shell({ root, appName: 'Loxley Clock Repair', screens: {
  clocks: { label: 'Clocks', async render(state) { const d = await api('/bench'); return [head('Clocks'), d.clocks.map((c) => card(c, state, d)), !d.clocks.length && h('p', { class: 'muted' }, 'Nothing in yet.')] } },
  test: { label: 'Test bench', async render(state) { const d = await api('/bench'); const list = d.clocks.filter((c) => c.state === 'testing'); return [head('Test bench'), list.map((c) => h('div', { class: 'card' }, form([h('p', {}, `${c.ticket} · ${c.kind} · ${c.verdict ? `${c.verdict.days} of ${d.testDays} days, ${c.verdict.perDay}s a day` : 'started'}`), field(`Seconds for ${c.ticket}`, input('seconds', { type: 'number', required: true }))], 'Record', async (v) => { await api(`/clocks/${c.id}`, 'POST', { what: 'reading', ...v }); await state.show() }))), !list.length && h('p', { class: 'muted' }, 'Nothing on test.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('clock')) guard(() => clockPage(q.get('clock')))()
else guard(site)()
