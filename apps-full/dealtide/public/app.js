import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'

const root = $('#root')
let currency = 'USD'
let view = 'pipeline'
let mine = false
let board, me
const money = (c) => new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(c / 100)
const cents = (v) => Math.round(Number(v || 0) * 100)
const guard = (fn) => async (...args) => { try { await fn(...args) } catch (e) { toast(e.message, true) } }
const table = (heads, rows, empty) => rows.length
  ? h('div', { class: 'card scroll' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map((x) => h('th', {}, x)))), h('tbody', {}, rows)))
  : h('p', { class: 'card muted' }, empty)
const tr = (cells, onclick) => h('tr', onclick ? { onclick, tabindex: 0, style: 'cursor:pointer', onkeydown: (e) => e.key === 'Enter' && onclick() } : {}, cells.map((c) => h('td', {}, c)))
const head = (text, ...actions) => h('div', { class: 'row between' }, h('h1', {}, text), h('div', { class: 'row' }, actions))

function newDeal(stageId) {
  const d = dialog('New deal', form([
    field('What is it for?', input('title', { required: true })),
    field('Company', input('company', { list: 'companies' })),
    h('datalist', { id: 'companies' }, board.companies.map((c) => h('option', { value: c.name }))),
    field('Contact name', input('contact')),
    field('Contact email', input('email', { type: 'email' })),
    field(`Value (${currency})`, input('value', { type: 'number', min: 0, step: 'any', value: 0 })),
    field('Stage', select('stageId', board.stages.map((s) => [s.id, s.name]), stageId ?? board.stages[0].id)),
    field('Expected close', input('closeDate', { type: 'date' })),
    field('Where it came from', input('source')),
  ], 'Add deal', async (v) => { await api('/deals', 'POST', { ...v, value: cents(v.value) }); d.close(); await app() }))
}

async function openDeal(dealId) {
  const x = await api('/deals/' + dealId)
  const change = guard(async (body) => { await api('/deals/' + x.id, 'PATCH', body); d.close(); await app(); await openDeal(x.id) })
  const log = h('div', { class: 'timeline' }, x.activities.length ? x.activities.map((a) => h('div', {},
    h('div', { class: 'muted' }, `${a.kind} · ${a.who} · ${new Date(a.at).toLocaleDateString()}`, a.due ? ` · due ${a.due}` : ''),
    h('p', {}, a.kind === 'task' ? h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!a.done, style: 'width:auto', onchange: guard(async (e) => { await api('/activities/' + a.id, 'PATCH', { done: e.target.checked }); await app() }) }), a.body) : a.body))) : h('p', { class: 'muted' }, 'Nothing logged yet.'))
  const due = h('label', { class: 'field', style: 'display:none' }, h('span', {}, 'Due'), input('due', { type: 'date', value: board.today }))
  const kind = select('kind', [['note', 'Note'], ['call', 'Call'], ['meeting', 'Meeting'], ['email', 'Email sent'], ['task', 'Follow-up task']], 'note')
  kind.addEventListener('change', () => { due.style.display = kind.value === 'task' ? '' : 'none' })
  const d = dialog(x.title, h('div', { class: 'stack' },
    h('p', {}, h('b', {}, money(x.value)), ` · ${[x.company, x.contact].filter(Boolean).join(' · ') || 'No company yet'} · ${x.status === 'open' ? board.stages.find((s) => s.id === x.stageId)?.name : x.status}`),
    !!x.contactEmail && h('a', { href: 'mailto:' + x.contactEmail, class: 'muted' }, x.contactEmail),
    !!x.lostReason && h('p', { class: 'muted' }, 'Lost because: ' + x.lostReason),
    h('div', { class: 'row' }, x.status === 'open'
      ? [h('button', { class: 'primary', onclick: () => change({ status: 'won' }) }, 'Mark won'),
        h('button', { onclick: () => { const why = prompt('Why was it lost?'); if (why) change({ status: 'lost', lostReason: why }) } }, 'Mark lost')]
      : h('button', { onclick: () => change({ status: 'open' }) }, 'Reopen'),
    me.role === 'owner' && h('button', { class: 'ghost', onclick: guard(async () => { if (!confirm('Delete this deal and its history?')) return; await api('/deals/' + x.id, 'DELETE'); d.close(); await app() }) }, 'Delete')),
    form([
      field('Log something', kind), h('textarea', { name: 'body', rows: 2, required: true, 'aria-label': 'Details', placeholder: 'What happened, or what needs doing?' }), due,
    ], 'Add', async (v) => { await api(`/deals/${x.id}/activities`, 'POST', v); d.close(); await app(); await openDeal(x.id) }),
    log,
    h('details', {}, h('summary', {}, 'Edit deal'), form([
      field('Title', input('title', { value: x.title, required: true })),
      field(`Value (${currency})`, input('value', { type: 'number', min: 0, step: 'any', value: x.value / 100 })),
      field('Expected close', input('closeDate', { type: 'date', value: x.closeDate, required: true })),
      field('Owner', select('ownerId', [['', 'Unassigned'], ...board.people.map((p) => [p.id, p.name])], x.ownerId ?? '')),
    ], 'Save', async (v) => { await api('/deals/' + x.id, 'PATCH', { ...v, value: cents(v.value) }); d.close(); await app() }))))
}

function card(x, i) {
  const late = x.status === 'open' && x.nextDue && x.nextDue < board.today
  const idle = Math.floor((Date.now() - x.stageSince) / 864e5)
  return h('button', {
    class: 'deal ' + (x.status === 'open' ? '' : x.status), 'data-id': x.id, style: `animation-delay:${Math.min(i, 10) * 30}ms`,
    draggable: x.status === 'open' ? 'true' : null,
    ondragstart: (e) => e.dataTransfer.setData('text', x.id),
    onclick: guard(() => openDeal(x.id)),
  }, h('b', {}, x.title), h('span', { class: 'muted' }, x.company ?? 'No company'), h('span', { class: 'row between' }, h('span', { class: 'amount' }, money(x.value)), h('span', { class: 'muted' }, x.owner ?? 'Unassigned')),
  late ? h('span', { class: 'flag late' }, 'Follow-up overdue') : x.status === 'open' && !x.nextDue ? h('span', { class: 'flag' }, 'No next step') : null,
  x.status === 'open' && idle >= 14 && h('span', { class: 'flag' }, `${idle} days in this stage`))
}

const screens = {
  async pipeline() {
    const columns = h('div', { class: 'board' })
    const draw = (q = '') => {
      const list = board.deals.filter((x) => (!mine || x.ownerId === me.id) && `${x.title} ${x.company ?? ''} ${x.contact ?? ''}`.toLowerCase().includes(q.toLowerCase()))
      columns.replaceChildren(...board.stages.map((s) => {
        const here = list.filter((x) => x.stageId === s.id && x.status === 'open')
        return h('section', {
          class: 'column', 'data-stage': s.id,
          ondragover: (e) => { e.preventDefault(); e.currentTarget.classList.add('over') },
          ondragleave: (e) => e.currentTarget.classList.remove('over'),
          ondrop: guard(async (e) => {
            e.preventDefault()
            const moved = e.dataTransfer.getData('text')
            const before = e.target.closest('.deal')?.dataset.id
            await api('/deals/' + moved, 'PATCH', { stageId: s.id, before: before === moved ? undefined : before })
            await app()
          }),
        }, h('header', {}, h('div', { class: 'row between' }, h('h3', {}, s.name), h('button', { class: 'ghost', 'aria-label': 'Add a deal to ' + s.name, onclick: () => newDeal(s.id) }, '+')),
          h('div', { class: 'muted' }, `${here.length} · ${money(here.reduce((n, x) => n + x.value, 0))} · ${s.chance}%`)), here.map(card))
      }), h('section', { class: 'column' }, h('header', {}, h('h3', {}, 'Closed, last 90 days')), list.filter((x) => x.status !== 'open').map(card)))
    }
    draw()
    return [head('Pipeline',
      h('input', { type: 'search', placeholder: 'Find a deal', 'aria-label': 'Find a deal', style: 'width:200px', oninput: (e) => draw(e.target.value) }),
      h('button', { onclick: () => { mine = !mine; app() } }, mine ? 'Show everyone’s' : 'Show only mine'),
      h('button', { class: 'primary', onclick: () => newDeal() }, 'New deal')), columns]
  },

  async today() {
    const tasks = await api('/tasks')
    const group = (label, list) => list.length ? [h('h2', {}, `${label} (${list.length})`), table(['Done', 'Task', 'Deal', 'Due'], list.map((t) => tr([
      h('input', { type: 'checkbox', style: 'width:auto', 'aria-label': 'Done: ' + t.body, onchange: guard(async () => { await api('/activities/' + t.id, 'PATCH', { done: true }); await app() }) }),
      t.body, h('button', { class: 'ghost', onclick: guard(() => openDeal(t.dealId)) }, t.deal + (t.company ? ` · ${t.company}` : '')), t.due])), '')] : []
    return [head('Follow-ups'),
      ...group('Overdue', tasks.filter((t) => t.due < board.today)), ...group('Today', tasks.filter((t) => t.due === board.today)), ...group('Later', tasks.filter((t) => t.due > board.today)),
      !tasks.length && h('p', { class: 'card muted' }, 'Nothing to chase. Add a follow-up task from any deal.')]
  },

  async contacts() {
    const rows = await api('/contacts')
    const list = h('div')
    const edit = (c) => {
      const d = dialog(c ? c.name : 'New contact', h('div', { class: 'stack' }, form([
        field('Name', input('name', { required: true, value: c?.name })), field('Email', input('email', { type: 'email', value: c?.email })), field('Phone', input('phone', { value: c?.phone })),
        field('Job title', input('title', { value: c?.title })), field('Company', input('company', { value: c?.company })),
      ], 'Save', async (v) => { await api('/contacts' + (c ? '/' + c.id : ''), c ? 'PATCH' : 'POST', v); d.close(); await app() }),
      c && me.role === 'owner' && h('button', { onclick: guard(async () => { if (!confirm('Delete this contact?')) return; await api('/contacts/' + c.id, 'DELETE'); d.close(); await app() }) }, 'Delete contact')))
    }
    const draw = (q = '') => list.replaceChildren(table(['Name', 'Company', 'Email', 'Phone', 'Open deals'], rows.filter((c) => `${c.name} ${c.company} ${c.email}`.toLowerCase().includes(q.toLowerCase())).map((c) => tr([c.name, c.company ?? '—', c.email || '—', c.phone || '—', c.openDeals], () => edit(c))), 'No contacts match.'))
    draw()
    const importCsv = h('input', { type: 'file', accept: '.csv,text/csv', hidden: true, onchange: guard(async (e) => {
      const [header, ...lines] = parseCsv(await e.target.files[0].text())
      const col = (name) => header.findIndex((c) => c.trim().toLowerCase() === name)
      if (col('name') < 0) throw new Error('The first row needs a "name" column. "email" and "company" are optional.')
      const r = await api('/import', 'POST', { rows: lines.map((l) => ({ name: l[col('name')], email: l[col('email')], company: l[col('company')] })) })
      toast(`${r.added} added, ${r.skipped} skipped`); await app()
    }) })
    // Cells starting with = + - @ are quoted so a spreadsheet will not run them.
    const cell = (v) => `"${String(v ?? '').replace(/^([=+\-@])/, "'$1").replaceAll('"', '""')}"`
    const exportCsv = () => {
      const blob = new Blob([['name,email,phone,title,company', ...rows.map((c) => [c.name, c.email, c.phone, c.title, c.company].map(cell).join(','))].join('\r\n')], { type: 'text/csv' })
      h('a', { href: URL.createObjectURL(blob), download: 'contacts.csv' }).click()
    }
    return [head('Contacts', importCsv, h('button', { onclick: () => importCsv.click() }, 'Import CSV'), h('button', { onclick: exportCsv }, 'Export CSV'), h('button', { class: 'primary', onclick: () => edit() }, 'New contact')),
      h('input', { type: 'search', placeholder: 'Search contacts', 'aria-label': 'Search contacts', oninput: (e) => draw(e.target.value) }), list]
  },

  async forecast() {
    const f = await api('/forecast')
    const stat = (label, value) => h('div', { class: 'card' }, h('span', { class: 'muted' }, label), h('strong', {}, value))
    const bars = (title, list, key = 'value') => {
      const best = Math.max(1, ...list.map((x) => x[key]))
      return h('div', { class: 'card stack' }, h('h2', {}, title), list.length ? list.map((x) => h('div', {}, h('div', { class: 'row between' }, h('span', {}, x.name), h('span', { class: 'muted' }, key === 'count' ? x.count : money(x[key]))), h('div', { class: 'bar' }, h('i', { style: `--w:${(x[key] / best) * 100}%` })))) : h('p', { class: 'muted' }, 'Nothing here yet.'))
    }
    return [head('Forecast'),
      h('div', { class: 'stats' }, stat('Open pipeline', money(f.openValue)), stat('Weighted by chance', money(f.weighted)), stat('Won', money(f.wonValue)), stat('Win rate', f.winRate == null ? '—' : f.winRate + '%'), stat('Days to win', f.daysToWin ?? '—')),
      h('div', { class: 'split' }, bars('Expected by month, weighted', f.byMonth, 'weighted'), bars('By stage', f.byStage), bars('By owner', f.byOwner), bars('Won by source', f.wonBySource), bars('Why deals were lost', f.lostReasons, 'count'))]
  },

  async settings() {
    const [keys, hooks] = await Promise.all([api('/keys'), api('/webhooks')])
    const reveal = (title, value) => dialog(title, h('div', { class: 'stack' }, h('input', { value, readonly: true, onfocus: (e) => e.target.select() }), h('p', { class: 'muted' }, 'Copy it now.')))
    const remove = (path, ask) => h('button', { class: 'ghost', onclick: guard(async () => { if (ask && !confirm(ask)) return; await api(path, 'DELETE'); await app() }) }, 'Remove')
    return [head('Settings'), h('div', { class: 'split' },
      h('div', { class: 'card stack' }, h('h2', {}, 'Workspace'), form([field('Company name', input('company', { value: board.company, required: true })), field('Currency code', input('currency', { value: currency, required: true, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); toast('Saved'); await app() })),
      h('div', { class: 'card stack' }, h('h2', {}, 'Pipeline stages'), board.stages.map((s) => form([h('div', { class: 'row' }, h('input', { name: 'name', value: s.name, 'aria-label': 'Stage name', style: 'flex:1' }), h('input', { name: 'chance', type: 'number', min: 0, max: 100, value: s.chance, 'aria-label': 'Chance percent', style: 'width:5rem' }), remove('/stages/' + s.id))], 'Save stage', async (v) => { await api('/stages/' + s.id, 'PATCH', { name: v.name, chance: Number(v.chance) }); toast('Saved'); await app() })),
        form([field('New stage', input('name', { required: true }))], 'Add stage', async (v) => { await api('/stages', 'POST', v); await app() })),
      h('div', { class: 'card stack' }, h('h2', {}, 'People'), board.people.map((p) => h('div', { class: 'row between' }, `${p.name} · ${p.role === 'owner' ? 'owner' : 'rep'}`, p.role !== 'owner' && remove('/people/' + p.id, `Remove ${p.name}? Their open deals become unassigned.`))),
        form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('First password', input('password', { type: 'password', required: true, minlength: 8 }))], 'Add a rep', async (v) => { await api('/people', 'POST', v); await app() })),
      h('div', { class: 'card stack' }, h('h2', {}, 'API keys and MCP'), h('p', { class: 'muted' }, `Bearer keys work on ${location.origin}/api and ${location.origin}/mcp. Your website can post enquiries to /?enquire.`),
        keys.map((k) => h('div', { class: 'row between' }, k.label, remove('/keys/' + k.id))),
        form([field('New key label', input('label', { required: true }))], 'Create key', async (v) => { const r = await api('/keys', 'POST', v); await app(); reveal('Your new key', r.key) })),
      h('div', { class: 'card stack' }, h('h2', {}, 'Webhooks'), hooks.map((k) => h('div', { class: 'row between' }, k.url, remove('/webhooks/' + k.id))),
        form([field('Address', input('url', { type: 'url', required: true }))], 'Add webhook', async (v) => { const r = await api('/webhooks', 'POST', v); await app(); reveal('Signing secret', r.secret) })))]
  },
}

function parseCsv(text) {
  const rows = [[]]
  let value = '', quoted = false
  const end = () => { rows.at(-1).push(value); value = '' }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { value += c; i++ } else quoted = false } else value += c }
    else if (c === '"') quoted = true
    else if (c === ',') end()
    else if (c === '\n') { end(); rows.push([]) }
    else if (c !== '\r') value += c
  }
  end()
  return rows.filter((r) => r.some((v) => v.trim()))
}

function changePassword() {
  const d = dialog('Change password', form([
    field('Current password', input('current', { type: 'password', required: true })),
    field('New password', input('next', { type: 'password', required: true, minlength: 8 })),
  ], 'Change it', async (v) => { await api('/password', 'POST', v); d.close(); toast('Password changed') }))
}

async function app() {
  const who = await api('/me')
  if (!who.user) return signIn(who.needsOwner)
  me = who.user
  board = await api('/board')
  currency = board.currency
  document.title = `${board.company} · Dealtide`
  const views = { pipeline: 'Pipeline', today: 'Follow-ups', contacts: 'Contacts', forecast: 'Forecast', ...(me.role === 'owner' ? { settings: 'Settings' } : {}) }
  const content = await screens[view]()
  swap(root, h('div', {}, h('header', { class: 'top' }, h('strong', {}, board.company),
    Object.entries(views).map(([k, label]) => h('button', { class: view === k ? 'on' : 'ghost', onclick: guard(async () => { view = k; await app() }) }, label)),
    h('span', { class: 'spacer' }), h('button', { class: 'ghost', onclick: changePassword }, 'Password'),
    h('button', { class: 'ghost', onclick: guard(async () => { await api('/logout', 'POST', {}); view = 'pipeline'; await app() }) }, 'Sign out')),
    h('main', {}, content)))
}

function signIn(needsOwner) {
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, needsOwner ? 'Create the owner account' : 'Sign in to Dealtide'),
    form([
      needsOwner && field('Your name', input('name', { required: true })),
      field('Email', input('email', { type: 'email', required: true, autocomplete: 'username' })),
      field('Password', input('password', { type: 'password', required: true, minlength: 8 })),
    ], needsOwner ? 'Create account' : 'Sign in', async (v) => { await api(needsOwner ? '/setup' : '/login', 'POST', v); await app() })))
}

function enquiry() {
  document.title = 'Get in touch'
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, 'Tell us what you need'),
    form([
      field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Company', input('company')),
      field('Message', h('textarea', { name: 'message', rows: 4 })),
      h('input', { name: 'website', tabindex: -1, autocomplete: 'off', 'aria-hidden': 'true', style: 'position:absolute;left:-9999px' }),
    ], 'Send', async (v) => { await api('/public/lead', 'POST', v); swap(root, h('div', { class: 'narrow' }, h('h1', {}, 'Thank you. We will be in touch.'))) })))
}

guard(() => (new URLSearchParams(location.search).has('enquire') ? enquiry() : app()))()
