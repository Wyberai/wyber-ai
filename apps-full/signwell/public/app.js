import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, when, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', current = null
const cash = (c) => money(c, currency)
const tone = { drafting: '', 'in review': 'warn', 'out to sign': 'warn', active: 'good', 'act now': 'bad', soon: 'warn', fine: 'good', ended: '', renewed: '' }
const STEPS = ['drafting', 'in review', 'out to sign', 'active']
const trail = (stage) => h('ol', { class: 'trail' }, STEPS.map((s, i) => h('li', { class: i < STEPS.indexOf(stage) ? 'done' : s === stage ? 'now' : '' }, s)))

async function contractScreen(state) {
  const c = await api('/contracts/' + current)
  const post = async (what, body = {}) => { await api(`/contracts/${c.id}/${what}`, 'POST', body); await state.show() }
  const act = (what, body) => guard(() => post(what, body))
  const sendForm = () => { const d = dialog('Send to sign', form([h('div', { class: 'row' }, field('Signer 1', input('n1', { required: true })), field('Email', input('e1', { type: 'email', required: true }))), h('div', { class: 'row' }, field('Signer 2 (optional)', input('n2')), field('Email', input('e2', { type: 'email' })))], 'Send', async (v) => { const signers = [{ name: v.n1, email: v.e1 }, v.n2 && { name: v.n2, email: v.e2 }].filter(Boolean); d.close(); await post('send', { signers }) })) }
  return [head(`${c.n} · ${c.title}`, h('button', { onclick: guard(async () => { current = null; await state.show() }) }, '‹ Contracts')), trail(c.stage),
    h('div', { class: 'split' }, h('div', { class: 'stack' }, ['drafting', 'in review'].includes(c.stage) ? form([field('Wording', h('textarea', { name: 'body', class: 'paper', rows: 18 }, c.body))], 'Save as new version', async (v) => { await post('revise', v) }) : h('pre', { class: 'paper' }, c.body)),
      h('aside', { class: 'stack' }, h('div', { class: 'card stack' }, h('b', {}, c.party), h('span', {}, `${cash(c.value)}${c.ends ? ' · ends ' + c.ends : ''}`), c.watch && h('div', { class: 'row' }, badge(c.watch.state, tone[c.watch.state]), h('small', {}, `give notice by ${c.watch.noticeBy}`)),
        c.stage === 'drafting' && h('button', { class: 'primary', onclick: act('submit') }, 'Ask for approval'),
        c.stage === 'in review' && !c.approved && h('button', { class: 'primary', onclick: act('approve') }, 'Approve wording'),
        c.stage === 'in review' && c.approved && h('button', { class: 'primary', onclick: sendForm }, 'Send to sign'),
        c.stage === 'out to sign' && h('button', { onclick: act('recall') }, 'Withdraw'),
        c.fingerprint && h('small', { class: 'print' }, 'fingerprint ' + c.fingerprint.slice(0, 24) + '…')),
      c.people.length > 0 && h('div', { class: 'card stack' }, h('b', {}, 'Signers'), c.people.map((p) => h('div', { class: 'row' }, h('span', {}, p.name), p.signed ? badge('signed ' + when(p.signed_at), 'good') : p.declined ? badge('declined: ' + p.declined, 'bad') : badge('waiting', 'warn'), h('a', { href: '/?sign=' + p.token, target: '_blank' }, 'Link')))),
      h('div', { class: 'card stack' }, h('b', {}, 'Versions'), c.versions.map((v) => h('small', {}, `v${v.v} · ${v.who} · ${when(v.at)}${v.approved_by ? ' · approved by ' + v.approved_by : ''}`)))))]
}

const screens = {
  contracts: { label: 'Contracts', async render(state) {
    if (current) return contractScreen(state)
    const d = await api('/contracts')
    const add = () => { const x = dialog('New contract', form([field('Title', input('title', { required: true })), field('Other party', input('party', { required: true })), h('div', { class: 'row' }, field('Value', input('value', { type: 'number', value: 0 })), field('Ends', input('ends', { type: 'date' })), field('Notice days', input('notice', { type: 'number', value: 30 }))), field('Renews by itself', input('auto', { type: 'checkbox' })), field('Wording', h('textarea', { name: 'body', rows: 8, required: true }))], 'Create draft', async (v) => { const r = await api('/contracts', 'POST', { ...v, value: toCents(v.value || 0), notice: Number(v.notice), auto: v.auto === true || v.auto === 'on' }); x.close(); current = r.id; await state.show() })) }
    const due = d.contracts.filter((c) => ['act now', 'soon'].includes(c.watch?.state))
    return [head('Contracts', h('button', { class: 'primary', onclick: add }, 'New contract')), due.length > 0 && h('div', { class: 'card notice' }, h('b', {}, 'Dates to act on'), due.map((c) => h('div', {}, `${c.title}: give notice by ${c.watch.noticeBy} `, badge(c.watch.state, tone[c.watch.state])))),
      table(['No.', 'Title', 'Party', 'Stage', 'Signed', 'Ends', 'Value'], d.contracts.map((c) => tr([c.n, c.title, c.party, badge(c.stage, tone[c.stage]), c.signers ? `${c.signed}/${c.signers}` : '—', c.ends ?? '—', cash(c.value)], guard(async () => { current = c.id; await state.show() }))), 'No contracts yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: state.data.company, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function signPage(token, given) {
  const c = given ?? await api('/public/sign/' + token)
  const answer = async (body) => { await signPage(token, await api('/public/sign/' + token, 'POST', { ...body, fingerprint: c.fingerprint })) }
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, `${c.company} · ${c.party}`), h('h1', {}, c.title), h('pre', { class: 'paper' }, c.body), h('small', { class: 'print' }, 'fingerprint ' + (c.fingerprint ?? '—')),
    c.signed ? h('div', { class: 'card stamp' }, h('b', {}, `Signed: ${c.signed}`), h('span', {}, when(c.signedAt)), c.waiting > 0 && h('span', {}, `Waiting for ${c.waiting} more`)) : c.declined ? h('p', {}, 'You declined.') : c.stage !== 'out to sign' ? h('p', {}, 'This is not open for signing.') : h('div', { class: 'card stack' }, form([field('Type your full name as signature', input('signature', { required: true })), field(`I am ${c.name} and agree to this wording`, input('agree', { type: 'checkbox', required: true }))], 'Sign', (v) => answer({ signature: v.signature, agree: true })), h('button', { onclick: guard(async () => { const why = prompt('Why are you declining?'); if (why) await answer({ decline: why }) }) }, 'Decline'))))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Signwell', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.company, ...s } } })
guard(() => (q.has('sign') ? signPage(q.get('sign')) : app.show()))()
