import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const soon = () => { const x = new Date(); x.setDate(x.getDate() + 7); return x.toLocaleDateString('en-CA') }
let timer
const tick = (el, left) => { const end = Date.now() + left * 1000; clearInterval(timer); timer = setInterval(() => { el.textContent = clock(Math.max(0, Math.round((end - Date.now()) / 1000))) }, 500) }

async function site() {
  const s = await api('/public/venue')
  const found = h('div', { class: 'found', 'aria-live': 'polite' })
  const take = (r, time, q) => swap(found, h('div', { class: 'card stack' }, h('h3', {}, `${r.name} at ${time} · ${money(r.price, s.currency)}`), form([field('Team name', input('team', { required: true, maxlength: 40 })), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true })), h('label', { class: 'row' }, input('board', { type: 'checkbox', checked: true }), 'Show our team name on the leaderboard')], 'Book the room', async (v) => { const x = await api('/public/games', 'POST', { ...v, board: !!v.board, ...q, room: r.id, time }); location.href = `/?game=${x.token}` })))
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, s.venue), h('nav', {}, h('a', { href: '#rooms' }, 'Rooms'), h('a', { href: '#how' }, 'How'), h('a', { href: '#book' }, 'Book'))),
    h('main', {},
      h('section', { class: 'centre' }, h('button', { class: 'lockcard', 'aria-label': 'Turn over', onclick: (e) => e.currentTarget.classList.toggle('turned') }, h('span', { class: 'face', 'aria-hidden': 'true' }, h('i', { class: 'lock' })), h('span', { class: 'face back' }, '60:00')), h('h1', {}, 'Sixty minutes, one locked study'), h('p', {}, 'Hand built rooms with no padlock filler, a game master who nudges kindly and tea after you escape.'), h('a', { class: 'cta', href: '#book' }, 'Book a game')),
      h('section', { id: 'rooms' }, h('h2', {}, 'Rooms'), h('div', { class: 'grid' }, s.rooms.map((r) => h('article', { class: 'card' }, h('h3', {}, r.name), badge(r.level, r.level === 'Fiendish' ? 'bad' : r.level === 'Tricky' ? 'warn' : 'good'), h('p', {}, r.story), h('p', { class: 'muted' }, `${r.min} to ${r.max} players`), r.board.length > 0 && h('ol', { class: 'board' }, r.board.map((b) => h('li', {}, `${b.team} · ${clock(b.seconds)}`))))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Pick a room', 'Short briefing', 'Beat the clock'].map((x) => h('li', {}, x)))),
      h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Find a slot'), form([h('div', { class: 'row' }, field('Date', input('date', { type: 'date', min: s.today, value: soon(), required: true })), field('Players', input('players', { type: 'number', min: 2, max: 6, value: 4 })))], 'Show times', async (q) => { const rooms = await api('/public/slots?' + new URLSearchParams(q)); swap(found, rooms.length ? rooms.map((r) => h('div', { class: 'slotrow' }, h('strong', {}, `${r.name} · ${money(r.price, s.currency)}`), h('div', { class: 'row' }, r.times.map((t) => h('button', { 'aria-label': `${r.name} at ${t}`, onclick: () => take(r, t, q) }, t)), !r.times.length && h('span', {}, 'full')))) : h('p', {}, 'No room takes that many players.')) }), found),
      h('footer', {}, h('a', { href: '/?admin' }, 'Game master sign-in')))))
}

async function gamePage(token, given) {
  const g = given ?? await api('/public/game/' + token)
  const left = h('p', { class: 'timer' }, g.left === null ? '' : clock(g.left))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, g.venue), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, g.room), badge({ booked: 'booked', playing: 'in play', played: g.escaped ? 'escaped' : 'so close', cancelled: 'cancelled' }[g.state], g.state === 'cancelled' ? 'bad' : 'good')), h('p', {}, `${g.team} · ${g.players} players · ${day(g.date)} at ${g.time} · ${money(g.price, g.currency)}`), g.state === 'playing' && left, g.state === 'played' && h('p', { class: 'timer' }, clock(g.seconds)), g.state === 'played' && h('p', {}, `${g.nudges} nudges`), g.canCancel && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this game?')) await gamePage(token, await api(`/public/game/${token}/cancel`, 'POST', {})) }) }, 'Cancel')),
    g.board.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Fastest in this room'), h('ol', { class: 'board' }, g.board.map((b) => h('li', {}, `${b.team} · ${clock(b.seconds)}`)))), h('p', { class: 'muted' }, `Running late? Ring ${g.phone}.`)))
  if (g.state === 'playing') { tick(left, g.left); setTimeout(() => guard(() => gamePage(token))(), 15000) }
}

const admin = () => shell({ root, appName: 'Copper Fox Escape Rooms', screens: {
  games: { label: 'Games', async render(state) {
    const d = await api('/desk')
    const post = async (g, body) => { await api(`/games/${g.id}`, 'POST', body); await state.show() }
    clearInterval(timer)
    return [head('Games'), d.games.map((g) => { const left = h('span', { class: 'timer' }, g.left === null ? '' : clock(g.left)); if (g.left !== null) tick(left, g.left); return h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${day(g.date)} ${g.time} · ${g.room_name} · ${g.team}`), badge(g.state, g.state === 'playing' ? 'warn' : '')), h('p', { class: 'muted' }, `${g.players} players · ${g.name} · ${g.phone} · ${money(g.price, d.currency)}${g.nudges ? ` · ${g.nudges} nudges` : ''}`), g.state === 'playing' && left, h('div', { class: 'row' }, g.state === 'booked' && g.date === d.today && h('button', { class: 'primary', onclick: guard(() => post(g, { what: 'start' })) }, `Start ${g.team}`), g.state === 'playing' && [h('button', { onclick: guard(() => post(g, { what: 'nudge' })) }, 'Nudge (+2 min)'), h('button', { class: 'primary', onclick: guard(() => post(g, { what: 'finish', escaped: true })) }, 'They escaped'), h('button', { onclick: guard(() => post(g, { what: 'finish', escaped: false })) }, 'Time up')], g.state === 'booked' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Cancel ${g.team}?`)) await post(g, { what: 'cancel' }) }) }, 'Cancel'))) }), !d.games.length && h('p', { class: 'muted' }, 'No games booked.')]
  } },
  rooms: { label: 'Rooms', async render(state) { const d = await api('/desk'); return [head('Rooms'), d.rooms.map((r) => h('div', { class: 'card row between' }, r.name, h('button', { onclick: guard(async () => { await api(`/rooms/${r.id}`, 'POST', { closed: !r.closed }); await state.show() }) }, r.closed ? `Open ${r.name}` : `Close ${r.name}`)))] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('game')) guard(() => gamePage(q.get('game')))()
else guard(site)()
