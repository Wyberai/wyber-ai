import { $, h, api, field, input, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const stage = () => h('div', { class: 'stage', 'aria-hidden': 'true' }, h('b'), h('i'), h('i'), h('u'), h('u'), h('u'))

async function site() {
  const s = await api('/public/school')
  const classes = ['Tiny actors', 'Junior drama', 'Teen company', 'Musical theatre', 'Stage craft', 'Holiday show', 'Audition prep', 'Adult improv']
  swap(root, h('div', { class: 'site' },
    h('header', { class: 'top' }, h('strong', {}, s.school), h('nav', {}, h('a', { href: '#classes' }, 'Classes'), h('a', { href: '#join' }, 'Join'), h('a', { href: `tel:${s.phone}` }, s.phone))),
    h('section', { class: 'giant' }, stage(), h('h1', {}, 'Every child gets a line'), h('p', {}, 'A Saturday theatre school where the shy ones are given time and everyone is on the programme.'), h('a', { class: 'cta', href: '#join' }, 'Join a term')),
    h('section', { id: 'classes' }, h('h2', {}, 'On the bill'), h('div', { class: 'grid' }, classes.map((c, i) => h('div', { class: 'tile', style: `--i:${i}` }, c))), h('ul', { class: 'times' }, s.groups.map((g) => h('li', {}, `${g.name} · ages ${g.minage} to ${g.maxage} · Saturdays ${g.time} · ${money(g.fee, s.currency)} a term · ${g.left > 0 ? `${g.left} places` : 'waiting list'}`)))),
    h('section', { id: 'how' }, h('h2', {}, 'Three acts'), h('ol', { class: 'steps' }, ['Free first class', 'Weekly rehearsal', 'End of term show'].map((x) => h('li', {}, x)))),
    h('section', { id: 'join', class: 'card' }, h('h2', {}, 'Book the free first class'), form([field('Child’s name', input('child', { required: true })), field('Age', input('age', { type: 'number', min: 4, max: 17, required: true })), field('Your name', input('parent', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Who can collect (names, with commas)', input('pickup', { required: true })), field('Allergies or anything we should know', input('needs', { maxlength: 500 })), h('label', { class: 'row' }, input('photos', { type: 'checkbox' }), 'Photos of my child may be taken')], 'Save a place', async (v) => { const r = await api('/public/children', 'POST', { ...v, photos: !!v.photos }); location.href = `/?child=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'Staff sign-in'))))
}

async function childPage(token, given) {
  const c = given ?? await api('/public/child/' + token)
  const post = async (body) => childPage(token, await api('/public/child/' + token, 'POST', body))
  const live = c.state !== 'left'
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, c.school), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, c.name), badge({ trial: 'free first class', joined: 'in the company', waiting: 'waiting list', left: 'left' }[c.state], c.state === 'joined' ? 'good' : 'warn')), h('p', {}, `${c.group} · Saturdays at ${c.time}`), c.state === 'joined' && h('p', {}, `Term fee ${money(c.fee, c.currency)} ${c.paid ? '· paid' : ''}`), h('p', { class: 'muted' }, `${c.attended} classes attended`), c.part && h('p', { class: 'part' }, `In ${c.show}: ${c.part} (${c.lines} lines)`), c.state === 'trial' && h('button', { class: 'primary', onclick: guard(async () => { if (confirm(`Join the term for ${money(c.fee, c.currency)}?`)) await post({ what: 'join' }) }) }, 'Join the term')),
    live && h('div', { class: 'card' }, h('h2', {}, 'Details'), form([field('Who can collect', input('pickup', { value: c.pickup, required: true })), field('Allergies or needs', input('needs', { value: c.needs })), h('label', { class: 'row' }, input('photos', { type: 'checkbox', checked: !!c.photos }), 'Photos allowed')], 'Save', (v) => post({ what: 'details', ...v, photos: !!v.photos }))),
    live && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Give up this place?')) await post({ what: 'leave' }) }) }, 'Leave')))
}

const admin = () => shell({ root, appName: 'Lantern Lane Theatre Arts', screens: {
  register: { label: 'Register', async render(state) {
    const d = await api('/office')
    const post = async (c, body) => { await api(`/children/${c.id}`, 'POST', body); await state.show() }
    return [head('Register'), d.groups.map((g) => h('div', { class: 'card stack' }, h('h2', {}, `${g.name} · ${g.time}`), g.children.filter((c) => c.state !== 'waiting').map((c) => h('div', { class: 'child' }, h('div', { class: 'row between' }, h('strong', {}, `${c.name} (${c.age})`), h('span', { class: 'row' }, c.needs ? badge(c.needs, 'bad') : null, c.photos ? null : badge('no photos', 'warn'), c.collected ? badge(`went with ${c.collected}`, 'good') : c.present ? badge('here', 'good') : h('button', { onclick: guard(() => post(c, { what: 'in' })) }, 'Here'))), h('p', { class: 'muted' }, `${c.parent} ${c.phone} · collect: ${c.pickup}`), c.present && !c.collected ? form([field(`Who is collecting ${c.name}?`, input('collected', { required: true }))], 'Signed out', (v) => post(c, { what: 'out', ...v })) : null)), !g.children.length && h('p', { class: 'muted' }, 'No children yet.')))]
  } },
  cast: { label: 'Show', async render(state) {
    const d = await api('/office')
    const post = async (url, body) => { await api(url, 'POST', body); await state.show() }
    return [head('The show'), d.groups.map((g) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, g.name), badge(g.castout ? 'cast published' : 'not published', g.castout ? 'good' : 'warn')), form([field(`Show title for ${g.name}`, input('show', { value: g.show, required: true }))], 'Save title', (v) => post(`/groups/${g.id}`, { what: 'show', ...v })), g.children.filter((c) => c.state === 'joined').map((c) => h('details', {}, h('summary', {}, `${c.name}: ${c.part ? `${c.part}, ${c.lines} lines` : 'no line yet'}${c.paid ? '' : ' · fee due'}`), form([h('div', { class: 'row' }, field('Part', input('part', { value: c.part, required: true })), field('Lines', input('lines', { type: 'number', min: 1, value: c.lines || 1 })))], 'Give part', (v) => post(`/children/${c.id}`, { what: 'part', ...v })), !c.paid && h('button', { onclick: guard(() => post(`/children/${c.id}`, { what: 'paid' })) }, 'Fee paid'))), h('button', { class: 'primary', onclick: guard(() => post(`/groups/${g.id}`, { what: 'publish' })) }, 'Publish cast')))]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('child')) guard(() => childPage(q.get('child')))()
else guard(site)()
