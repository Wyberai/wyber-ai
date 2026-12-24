import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, sheet } from '/phone.js'

const root = $('#root')
const bell = () => h('div', { class: 'ring' }, h('i'), h('i'), h('i'), h('span', {}, '🥊'))
const corner = (b) => h('div', { class: 'corners' }, h('strong', { class: 'red' }, b.red), h('em', {}, 'v'), h('strong', { class: 'blue' }, b.blue))

function scoring(b, save) {
  const next = (b.mine?.rounds.length ?? 0) + 1
  if (b.stage === 'scored' || next > b.rounds) return false
  const extras = h('details', {}, h('summary', {}, 'Knockdowns and fouls'), h('div', { class: 'grid2' }, [['redDown', `${b.red} knocked down`], ['blueDown', `${b.blue} knocked down`], ['redFoul', `Points off ${b.red}`], ['blueFoul', `Points off ${b.blue}`]].map(([n, label]) => field(label, select(n, [['0', '0'], ['1', '1'], ['2', '2'], ['3', '3']], '0')))))
  const send = (winner) => () => save({ round: next, winner, ...Object.fromEntries([...extras.querySelectorAll('select')].map((s) => [s.name, Number(s.value)])) })
  return sheet(`Round ${next} of ${b.rounds}`, h('div', { class: 'row' }, h('button', { class: 'redb', onclick: send('red') }, b.red), h('button', { onclick: send('even') }, 'Even'), h('button', { class: 'blueb', onclick: send('blue') }, b.blue)), extras)
}

function cardTable(b) {
  const people = [...(b.mine ? [{ ...b.mine, name: 'You' }] : []), ...b.others]
  if (!people.length) return false
  const most = Math.max(0, ...people.map((p) => p.rounds.length))
  return h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Rd'), people.map((p) => h('th', {}, p.name)))), h('tbody', {}, Array.from({ length: most }, (_, i) => h('tr', {}, h('td', {}, i + 1), people.map((p) => { const r = p.rounds.find((x) => x.round === i + 1); return h('td', {}, r ? `${r.red}-${r.blue}` : '·') }))), h('tr', { class: 'total' }, h('td', {}, 'Total'), people.map((p) => h('td', {}, p.red === undefined ? '' : `${p.red}-${p.blue}`))))))
}

const tabs = {
  card: { label: 'Card', icon: '🥊', async render(state) {
    const d = await api('/card')
    return [bell(), ...d.bouts.map((b) => sheet('', corner(b), h('div', { class: 'row between' }, badge(b.stage, b.stage === 'live' ? 'bad' : b.stage === 'scored' ? 'good' : ''), h('small', { class: 'muted' }, b.verdict ? `Room says ${b.verdict}${b.result ? ` · official: ${b.result}` : ''}` : b.date)), scoring(b, guard(async (body) => { await api(`/bouts/${b.id}/score`, 'POST', body); await state.show() })), cardTable(b), h('div', { class: 'row' }, h('a', { href: `/?room=${b.token}`, target: '_blank' }, 'Room link'), b.stage !== 'scored' && h('button', { onclick: guard(async () => { const result = prompt('Official result? (optional)'); if (result === null) return; await api(`/bouts/${b.id}/over`, 'POST', { result }); await state.show() }) }, 'Fight over'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Delete this bout and its cards?')) { await api(`/bouts/${b.id}`, 'DELETE'); await state.show() } }) }, 'Delete')))), !d.bouts.length && sheet('', h('p', {}, 'Add tonight’s fights on the Add tab.'))]
  } },
  add: { label: 'Add', icon: '➕', async render(state) {
    return [sheet('Add a bout', form([field('Red corner', input('red', { required: true })), field('Blue corner', input('blue', { required: true })), h('div', { class: 'row' }, field('Rounds', input('rounds', { type: 'number', value: 12, min: 1, max: 15 })), field('Date', input('date', { type: 'date' })))], 'Add to the card', async (v) => { await api('/bouts', 'POST', v); await state.show('card') }))]
  } },
}

async function roomPage(token) {
  let key = localStorage.getItem('ringside-key')
  if (!key) { key = [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, '0')).join(''); localStorage.setItem('ringside-key', key) }
  const draw = (b) => {
    const name = input('name', { placeholder: 'Your name', value: b.mine?.name ?? localStorage.getItem('ringside-name') ?? '', 'aria-label': 'Your name' })
    swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, 'Score with us')), h('main', { class: 'stack' }, bell(), corner(b), b.verdict && h('p', {}, `Room says ${b.verdict}`), !b.mine && b.stage !== 'scored' && name, scoring(b, guard(async (body) => { localStorage.setItem('ringside-name', name.value); draw(await api('/public/room/' + token, 'POST', { ...body, key, name: name.value || b.mine?.name })) })), cardTable(b), h('button', { class: 'ghost', onclick: guard(() => roomPage(token)) }, 'Refresh'))))
  }
  draw(await api(`/public/room/${token}?key=${key}`))
}

const token = new URLSearchParams(location.search).get('room')
if (token) guard(() => roomPage(token))()
else phone({ root, appName: 'Ringside', tabs }).show()
