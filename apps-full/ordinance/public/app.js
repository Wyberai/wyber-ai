import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, when, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const tone = { lodged: 'warn', checking: '', consultation: 'warn', granted: 'good', refused: 'bad' }
const ext = (href, label) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, label)
const applyFields = (types) => [field('Type of permit', select('type', types.map((t) => [t.code, `${t.name} · ${cash(t.fee)}`]), types[0]?.code)), field('Your name', input('applicant', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Site address', input('address', { required: true })), field('What you want to do', h('textarea', { name: 'proposal', rows: 4, required: true }))]
const clock = (p) => p.daysLeft == null ? null : h('span', { class: 'clock' + (p.paused ? ' paused' : p.daysLeft < 0 ? ' over' : p.daysLeft <= 7 ? ' near' : '') }, p.paused ? `paused · ${p.daysLeft}d left` : p.daysLeft < 0 ? `${-p.daysLeft}d over` : `${p.daysLeft}d left`)

async function open(state, n) {
  const p = await api('/permits/' + n)
  const boss = state.me.role === 'owner'
  const again = async () => { d.close(); await state.show(); await open(state, n) }
  const post = (what, body) => guard(async () => { await api(`/permits/${n}/${what}`, 'POST', body ?? {}); await again() })
  const active = ['checking', 'consultation'].includes(p.stage)
  const d = dialog(p.ref, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(p.stage, tone[p.stage]), clock(p)), h('p', {}, h('b', {}, p.typeName), ` · ${p.address}`), h('p', {}, p.proposal), h('p', { class: 'muted' }, `${p.applicant} · ${p.email}${p.officer ? ' · officer ' + p.officer : ''}`),
    h('h3', {}, 'Documents'), h('ul', {}, p.documents.map((x) => h('li', {}, x.link ? ['✓ ', ext(x.link, x.name)] : h('span', { class: 'muted' }, '○ ' + x.name)))),
    p.commentList.length > 0 && [h('h3', {}, 'Public comments'), p.commentList.map((c) => h('blockquote', {}, badge(c.stance, c.stance === 'object' ? 'bad' : c.stance === 'support' ? 'good' : ''), ` ${c.name}: ${c.words}`))],
    h('div', { class: 'row' }, p.stage === 'lodged' && h('button', { class: 'primary', onclick: post('validate') }, 'Complete: start the clock'), p.stage === 'checking' && p.consult > 0 && !p.paused && h('button', { onclick: post('consult') }, 'Open consultation'), active && !p.paused && h('button', { onclick: guard(async () => { const question = prompt('What do you need from the applicant?'); if (question) await post('pause', { question })() }) }, 'Ask for information'), !!p.paused && h('button', { onclick: post('resume') }, 'Restart clock')),
    boss && active && !p.paused && form([field('Decision', select('decision', [['granted', 'Grant'], ['refused', 'Refuse']], 'granted')), field('Conditions, or reasons for refusal', h('textarea', { name: 'conditions', rows: 3 }))], 'Issue decision', async (v) => { await api(`/permits/${n}/decide`, 'POST', v); await again() }),
    !!p.conditions && h('p', {}, h('b', {}, 'Conditions: '), p.conditions), h('a', { href: '/?application=' + p.token, target: '_blank' }, 'Applicant’s page'),
    h('h3', {}, 'History'), h('ol', {}, p.events.map((e) => h('li', {}, e.what, h('small', { class: 'muted' }, ` — ${e.who}, ${when(e.at)}`))))))
}

const screens = {
  list: { label: 'Applications', async render(state) {
    const [rows, types] = await Promise.all([api('/permits'), api('/types')])
    const add = () => { const d = dialog('Lodge at the counter', form(applyFields(types), 'Lodge', async (v) => { const r = await api('/permits', 'POST', v); toast(r.ref); d.close(); await state.show(); await open(state, r.number) })) }
    return [head('Applications', h('a', { href: '/?register', target: '_blank' }, 'Public register'), h('button', { class: 'primary', onclick: add }, 'Lodge')), h('div', { class: 'docket' }, rows.map((p) => h('button', { class: 'slip ' + p.stage, onclick: guard(() => open(state, p.n)) }, h('code', {}, p.ref), h('span', { class: 'what' }, h('b', {}, p.address), h('small', {}, p.typeName + (p.missing && p.stage === 'lodged' ? ` · ${p.missing} document(s) missing` : '') + (p.comments ? ` · ${p.comments} comment(s)` : ''))), clock(p), h('span', { class: 'seal' }, p.stage)))), !rows.length && h('p', { class: 'muted' }, 'No applications yet.')]
  } },
  types: { label: 'Permit types', owner: true, async render(state) {
    const types = await api('/types')
    return [head('Permit types'), table(['Code', 'Name', 'Days', 'Consultation', 'Fee', 'Needs'], types.map((t) => tr([t.code, t.name, t.days, t.consult || '—', cash(t.fee), t.needs.join(', ')])), ''), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Code', input('code', { required: true, maxlength: 6 })), field('Name', input('name', { required: true })), field('Days to decide', input('days', { type: 'number', value: 56 })), field('Consultation days', input('consult', { type: 'number', value: 21 })), field('Fee', input('fee', { type: 'number', value: 0 }))), field('Documents needed, comma separated', input('needs', { required: true }))], 'Add type', async (v) => { await api('/types', 'POST', { ...v, days: Number(v.days), consult: Number(v.consult), fee: toCents(v.fee) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Authority'), form([field('Name', input('council', { value: state.data.council, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function register() {
  const r = await api('/public/register')
  currency = r.currency
  const comment = (a) => () => { const d = dialog('Comment on ' + a.ref, form([field('Your name', input('name', { required: true })), field('You', select('stance', [['support', 'support it'], ['object', 'object'], ['neutral', 'just have a point']], 'neutral')), field('Your comment', h('textarea', { name: 'words', rows: 5, required: true }))], 'Send', async (v) => { await api('/public/comment', 'POST', { ...v, ref: a.ref }); d.close(); toast('Thank you. It is on the file.') })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, r.council), h('h2', {}, 'Planning and permit register'), r.applications.map((a) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('code', {}, a.ref), badge(a.stage, tone[a.stage])), h('b', {}, `${a.typeName} · ${a.address}`), h('p', {}, a.proposal), a.open && h('button', { onclick: comment(a) }, `Comment (until ${a.consult_ends})`))), !r.applications.length && h('p', {}, 'Nothing on the register yet.'), h('details', { class: 'card' }, h('summary', {}, 'Apply for a permit'), form(applyFields(r.types), 'Send application', async (v) => { const x = await api('/public/apply', 'POST', v); toast(`Received as ${x.ref}. Check your email.`); await register() }))))
}
async function applicant(token) {
  const p = await api('/public/application/' + token)
  const open = ['lodged', 'checking'].includes(p.stage) || p.paused
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, p.council), h('h1', {}, p.ref), h('p', {}, `${p.typeName} · ${p.address}`), h('div', { class: 'row' }, badge(p.stage, tone[p.stage]), p.paused && badge('waiting for you', 'bad'), p.due && h('span', {}, `decision due ${p.due}`)), !!p.conditions && h('blockquote', {}, p.conditions),
    h('h3', {}, 'Documents'), p.documents.map((x) => open ? form([field(x.name + (x.link ? ' ✓' : ''), input('link', { type: 'url', value: x.link, required: true }))], x.link ? 'Replace' : 'Send', async (v) => { await api('/public/application/' + token, 'POST', { document: x.id, link: v.link }); toast('Received'); await applicant(token) }) : h('p', {}, x.name + (x.link ? ' ✓' : ''))),
    h('h3', {}, 'What has happened'), h('ol', {}, p.events.map((e) => h('li', {}, e.what)))))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Ordinance', nav: 'side', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.council, ...s } } })
guard(() => (q.has('application') ? applicant(q.get('application')) : q.has('register') ? register() : app.show()))()
