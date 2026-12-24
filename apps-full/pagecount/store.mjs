// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const due = new Date(Date.now() + 9 * 864e5).toISOString().slice(0, 10)
    const a = await api('/books', 'POST', { title: 'The Long Way Round', author: 'M. Ferrand', pages: 320 })
    await api('/books', 'POST', { title: 'Salt and Iron', author: 'K. Obi', pages: 248 })
    await api(`/books/${a.id}/page`, 'POST', { page: 134 })
    await api(`/books/${a.id}/due`, 'POST', { due })
    await api(`/books/${a.id}/notes`, 'POST', { page: 98, body: 'The map is never the walk.' })
  },
  screens: [['Reading', '/', 'Update page'], ['Shelf', 'Shelf📚', 'Add a book'], ['Year', 'Year🎯', 'Pages this week']],
}
