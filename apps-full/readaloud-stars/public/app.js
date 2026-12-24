import { $, h, api, field, input, form, toast } from '/kit.js'
import { guard, badge, downloadCsv } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const sky = (n) => h('div', { class: 'sky', role: 'img', 'aria-label': `${n} stars` }, Array.from({ length: Math.min(n, 40) }, (_, i) => h('span', { style: `--i:${i}; left:${(i * 61 + 7) % 92}%; top:${(i * 29 + 9) % 76}%` }, '★')), h('b', {}, '🌙'))
const who = (d, state) => d.children.length > 1 && h('div', { class: 'row' }, d.children.map((c) => h('button', { class: c.id === d.child.id ? 'primary' : '', onclick: () => { state.child = c.id; state.show() } }, c.name)))
const get = (state) => api(`/shelf${state.child ? `?child=${state.child}` : ''}`)
const addChild = (state) => sheet('Add a child', form([field('Name', input('name', { required: true }))], 'Add', async (v) => { await api('/children', 'POST', v); await state.show() }))

const tabs = {
  tonight: { label: 'Tonight', icon: '🌙', async render(state) {
    const d = await get(state)
    if (!d.child) return [sky(5), addChild(state)]
    const read = (b, extra) => guard(async () => { const r = await send('/read', 'POST', { child: d.child.id, book: b.id, ...extra }); toast(r.newStar ? '⭐ A new star!' : 'Saved'); await state.show() })
    const order = { halfway: 0, waiting: 1, read: 2 }
    return [who(d, state), sky(d.child.stars), h('p', { class: 'centre' }, `${d.child.name} has ${d.child.stars} stars · ${d.child.streak} nights running`), ...[...d.books].sort((a, b) => order[a.stage] - order[b.stage]).map((b) => sheet('', h('div', { class: 'row between' }, h('strong', {}, b.title), badge(b.stage, b.stage === 'read' ? 'good' : b.stage === 'halfway' ? 'warn' : '')), h('p', { class: 'muted' }, [b.author, b.page ? `bookmark at page ${b.page} of ${b.pages}` : `${b.pages} pages`, b.times > 1 && `read ${b.times} times`, b.verdict && '♥'.repeat(b.verdict)].filter(Boolean).join(' · ')), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => { const v = prompt('How much did they love it? 1 to 3', '3'); if (v !== null) read(b, { finished: true, verdict: v })() } }, 'Finished'), h('button', { onclick: () => { const page = prompt('Stopped at page?', String(b.page || 1)); if (page) read(b, { page })() } }, 'Bookmark')))), !d.books.length && sheet('', h('p', {}, 'Put some books on the Shelf tab.'))]
  } },
  shelf: { label: 'Shelf', icon: '📚', async render(state) {
    const d = await get(state)
    return [sheet('Add a book', form([field('Title', input('title', { required: true })), field('Author', input('author')), field('Pages', input('pages', { type: 'number', value: 24, min: 1 }))], 'Onto the shelf', async (v) => { await api('/books', 'POST', v); await state.show() })), ...d.books.map((b) => h('div', { class: 'card row between' }, h('span', {}, `${b.title}${b.author ? ` · ${b.author}` : ''}`), h('button', { class: 'ghost', 'aria-label': `Remove ${b.title}`, onclick: guard(async () => { if (confirm(`Remove ${b.title} and its reading history?`)) { await api(`/books/${b.id}`, 'DELETE'); await state.show() } }) }, '✕'))), addChild(state)]
  } },
  diary: { label: 'Diary', icon: '📔', async render(state) {
    const d = await get(state)
    if (!d.child) return [sheet('', h('p', {}, 'Add a child first.'))]
    return [who(d, state), ring(Math.min(d.child.month, d.child.goal), d.child.goal, 'nights this month'), h('button', { onclick: () => { const goal = prompt('Nights to aim for each month', String(d.child.goal)); if (goal) guard(async () => { await api(`/children/${d.child.id}/goal`, 'POST', { goal }); await state.show() })() } }, 'Change the goal'), sheet('Reading diary', d.diary.map((n) => h('p', {}, `${n.date} · ${n.title} · ${n.finished ? 'finished' : `to page ${n.page}`} · ${n.who}`)), !d.diary.length && h('p', {}, 'Nothing yet.')), h('button', { onclick: guard(async () => downloadCsv('reading.csv', (await api('/export')).rows)) }, 'Download for school')]
  } },
}

phone({ root: $('#root'), appName: 'Readaloud Stars', tabs }).show()
