import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const track = () => { const d = h('div', { class: 'track', 'aria-hidden': 'true' }); d.innerHTML = '<svg viewBox="0 0 300 180">' + [0, 1, 2].map((i) => `<rect class="lane" x="${10 + i * 18}" y="${10 + i * 18}" width="${280 - i * 36}" height="${160 - i * 36}" rx="${80 - i * 18}"/><rect class="dot l${i}" x="${10 + i * 18}" y="${10 + i * 18}" width="${280 - i * 36}" height="${160 - i * 36}" rx="${80 - i * 18}" pathLength="100"/>`).join('') + '</svg>'; return d }

async function site() {
  const s = await api('/public/club')
  swap(root, h('div', { class: 'site' },
    h('main', {},
      h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'Nobody gets left behind'), h('p', {}, 'A volunteer club with a run leader at the back of every group and a cafe afterwards.'), h('a', { class: 'cta', href: '#join' }, 'Come along')), track()),
      h('section', { id: 'runs' }, h('h2', {}, 'Coming up'), h('div', { class: 'grid' }, s.runs.map((r) => h('article', { class: 'card' }, h('h3', {}, r.title), h('p', {}, `${day(r.date)} · ${r.time} · ${r.meet}`), r.cancelled ? badge(`off: ${r.cancelled}`, 'bad') : r.groups.map((g) => h('p', { class: 'row between' }, `${g.pace} · ${g.going} going`, badge(g.safe ? 'back runner set' : 'leader wanted', g.safe ? 'good' : 'warn'))))))),
      h('section', { id: 'what' }, h('h2', {}, 'What we do'), h('div', { class: 'grid four' }, ['Beginners course', 'Tuesday intervals', 'Sunday long run', 'Trail evening', 'Track night', 'Junior session', 'Park meet', 'Relay team'].map((x) => h('a', { class: 'tile', href: '#join' }, x)))),
      h('section', {}, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Turn up once', 'Join a pace group', 'Race if you want'].map((x) => h('li', {}, x)))),
      h('section', { id: 'join', class: 'card' }, h('h2', {}, 'Come along'), form([field('Your pace', select('pace', s.paces.map((p) => [p, p]))), field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Who to ring in an emergency', input('ice', { required: true })), field('Anything a leader should know', input('health'))], 'Get my page', async (v) => { const r = await api('/public/runners', 'POST', v); location.href = `/?run=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Leader sign-in'))),
    h('nav', { class: 'dock', 'aria-label': 'Sections' }, h('strong', {}, s.club), h('a', { href: '#runs' }, 'Runs'), h('a', { href: '#what' }, 'What'), h('a', { href: '#join' }, 'Join'))))
}

async function runnerPage(token, given) {
  const p = given ?? await api('/public/me/' + token)
  const post = async (body) => runnerPage(token, await api('/public/me/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, p.club), h('div', { class: 'card' }, h('h2', {}, p.name), h('div', { class: 'tally' }, h('div', {}, h('b', {}, String(p.total)), 'runs'), h('div', {}, h('b', {}, String(p.streak)), 'weeks in a row')), h('p', {}, p.subs && p.subs >= p.today ? `Member until ${day(p.subs)}` : 'Your first runs are free.')),
    p.runs.map((r) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${r.title} · ${day(r.date)} ${r.time}`), r.mine && badge(`in: ${r.mine}`, 'good')), r.cancelled ? badge(`off: ${r.cancelled}`, 'bad') : h('div', { class: 'row' }, r.groups.map((g) => h('button', { 'aria-pressed': String(r.mine === g.pace), 'aria-label': `${g.pace} for ${r.title} ${r.date}`, onclick: guard(() => post({ run: r.id, pace: g.pace })) }, g.pace)), r.mine && h('button', { class: 'ghost', onclick: guard(() => post({ run: r.id, what: 'out' })) }, 'Cannot make it'))))))
}

function card(r, state, d) {
  const post = async (body) => { await api(`/runs/${r.id}`, 'POST', body); await state.show() }
  const lead = (g, role) => { const box = input('name', { value: g[role] ?? '', 'aria-label': `${g.pace} ${role} leader for ${r.title}`, placeholder: `${role} runner` }); box.addEventListener('change', guard(() => post({ what: 'lead', pace: g.pace, role, name: box.value }))); return box }
  return h('details', { class: 'card', open: state.open === r.id, ontoggle: (e) => { if (e.target.open) state.open = r.id } }, h('summary', {}, `${day(r.date)} · ${r.title} `, r.cancelled ? badge('off', 'bad') : badge(`${r.people.length} coming`, 'good'), !r.cancelled && r.groups.some((g) => g.going && !g.safe) ? badge('leader needed', 'warn') : null),
    !r.cancelled && [r.groups.map((g) => h('div', { class: 'group' }, h('strong', {}, `${g.pace} · ${g.going}`), h('div', { class: 'row' }, lead(g, 'front'), lead(g, 'back')), r.people.filter((p) => p.pace === g.pace).map((p) => h('div', { class: 'row between' }, h('span', {}, `${p.name}${p.before_ ? '' : ' (new)'} · ${p.ice}${p.health ? ` · ${p.health}` : ''}`), r.date === d.today && h('button', { 'aria-pressed': String(p.here === 1), onclick: guard(() => post({ what: 'here', runner: p.runner, here: p.here !== 1 })) }, p.here === 1 ? `${p.name} is here` : `Tick ${p.name}`))))),
      form([field('Reason', input('why', { required: true, placeholder: 'Ice on the path' }))], 'Call it off', (v) => post({ what: 'cancel', ...v }))])
}

const admin = () => shell({ root, appName: 'Cinder Track Running Club', screens: {
  runs: { label: 'Runs', async render(state) { const d = await api('/hut'); return [head('Runs'), d.runs.map((r) => card(r, state, d)), h('div', { class: 'card' }, h('h2', {}, 'Add runs'), form([field('Title', input('title', { required: true })), h('div', { class: 'row' }, field('First date', input('date', { type: 'date', min: d.today, required: true })), field('Time', input('time', { type: 'time', required: true })), field('Weekly for', input('weeks', { type: 'number', min: 1, max: 26, value: 1 }))), field('Meet at', input('meet'))], 'Add', async (v) => { await api('/runs', 'POST', v); await state.show() }))] } },
  runners: { label: 'Runners', async render(state) { const d = await api('/hut'); return [head('Runners'), d.runners.map((p) => h('div', { class: 'card row between' }, `${p.name} · ${p.pace} · ${p.total} runs · ${p.streak} week streak`, h('button', { onclick: guard(async () => { await api(`/runners/${p.id}`, 'POST', {}); await state.show() }) }, p.subs && p.subs >= d.today ? `Renewed: ${p.name}` : `Subs paid: ${p.name}`))), !d.runners.length && h('p', { class: 'muted' }, 'No runners yet.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('run')) guard(() => runnerPage(q.get('run')))()
else guard(site)()
