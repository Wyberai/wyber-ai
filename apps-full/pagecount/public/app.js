import { $, h, api, toast, dialog, field, input, form } from '/kit.js'
import { guard, badge, bars } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const tone = { 'to read': '', reading: 'warn', finished: 'good' }
const spine = (b) => h('div', { class: 'progress' }, h('i', { style: `--w:${(b.page / b.pages) * 100}%` }))

const tabs = {
  reading: { label: 'Reading', icon: '📖', async render(state) {
    const d = await api('/shelf')
    const now = d.books.filter((b) => b.state === 'reading')
    const page = (b) => () => { const x = dialog(b.title, form([field(`Which page are you on? (of ${b.pages})`, input('page', { type: 'number', value: b.page, min: 0, max: b.pages }))], 'Save', async (v) => { const r = await send(`/books/${b.id}/page`, 'POST', { page: Number(v.page) }); x.close(); if (r.state === 'finished') toast('Finished! 🎉'); await state.show() })) }
    const note = (b) => () => { const x = dialog('Keep a line', form([field('Page', input('page', { type: 'number', value: b.page })), field('Quote or thought', input('body', { required: true }))], 'Keep', async (v) => { await api(`/books/${b.id}/notes`, 'POST', { page: Number(v.page), body: v.body }); x.close(); await state.show() })) }
    const due = (b) => () => { const x = dialog('Finish by', form([field('Date (empty to clear)', input('due', { type: 'date', value: b.due ?? '' }))], 'Set', async (v) => { await api(`/books/${b.id}/due`, 'POST', v); x.close(); await state.show() })) }
    return [h('div', { class: 'leaf' }, h('i'), h('i'), h('i')), h('p', { class: 'mid' }, `${d.pagesToday} pages today · ${d.streak} day${d.streak === 1 ? '' : 's'} in a row`), ...now.map((b) => sheet(b.title, h('p', { class: 'muted' }, b.author), spine(b), h('p', {}, `Page ${b.page} of ${b.pages}`), b.perDay != null && h('p', { class: b.late ? 'error' : 'muted' }, b.late ? `Past ${b.due}` : `${b.perDay} pages a day to finish by ${b.due}`), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: page(b) }, 'Update page'), h('button', { onclick: note(b) }, 'Note'), h('button', { class: 'ghost', onclick: due(b) }, 'Finish by')), b.notes.map((n) => h('p', { class: 'quote' }, `p.${n.page} ${n.body}`)))), !now.length && sheet('', h('p', {}, 'Nothing on the go. Pick one from the shelf.'))]
  } },
  shelf: { label: 'Shelf', icon: '📚', async render(state) {
    const d = await api('/shelf')
    const start = (b) => () => { const x = dialog(`Start ${b.title}`, form([field('Which page are you on?', input('page', { type: 'number', value: 1, min: 1, max: b.pages }))], 'Start', async (v) => { await api(`/books/${b.id}/page`, 'POST', { page: Number(v.page) }); x.close(); state.view = 'reading'; await state.show() })) }
    return [sheet('Add a book', form([field('Title', input('title', { required: true })), field('Author', input('author', { required: true })), field('Pages', input('pages', { type: 'number', required: true, min: 1 }))], 'Add', async (v) => { await api('/books', 'POST', { ...v, pages: Number(v.pages) }); await state.show() })), ...d.books.map((b) => sheet('', h('div', { class: 'row between' }, h('h2', {}, b.title), badge(b.state, tone[b.state])), h('p', { class: 'muted' }, `${b.author} · ${b.pages} pages`), b.state === 'finished' && h('div', { class: 'row' }, [1, 2, 3, 4, 5].map((n) => h('button', { class: 'ghost star', 'aria-label': `${n} stars`, onclick: guard(async () => { await api(`/books/${b.id}/rate`, 'POST', { stars: n }); await state.show() }) }, n <= (b.stars ?? 0) ? '★' : '☆'))), h('div', { class: 'row' }, b.state === 'to read' && h('button', { class: 'primary', onclick: start(b) }, 'Start'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${b.title}?`)) { await api(`/books/${b.id}`, 'DELETE'); await state.show() } }) }, 'Remove'))))]
  } },
  year: { label: 'Year', icon: '🎯', async render(state) {
    const d = await api('/shelf')
    return [ring(d.finishedThisYear, d.target, 'books this year'), bars('Pages this week', d.week.map((w) => ({ name: w.date.slice(5), value: w.pages }))), sheet('Target', form([field('Books this year', input('books', { type: 'number', value: d.target, min: 1 }))], 'Save', async (v) => { await api('/target', 'POST', { books: Number(v.books) }); await state.show() }))]
  } },
}

phone({ root: $('#root'), appName: 'Pagecount', tabs }).show()
