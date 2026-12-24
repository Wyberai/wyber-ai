// Sample activity and screens for the store pictures. The books are made up.
export default {
  async demo(api) {
    await api('/children', 'POST', { name: 'Noor' })
    for (const [title, author, pages] of [['The Lantern Fox', 'A. Reed', 32], ['Biscuit Goes North', 'M. Hale', 24], ['Seven Small Boats', 'J. Quill', 40]]) await api('/books', 'POST', { title, author, pages })
    const d = await api('/shelf')
    const by = (t) => d.books.find((b) => b.title === t).id
    await api('/read', 'POST', { child: d.child.id, book: by('The Lantern Fox'), finished: true, verdict: 3 })
    await api('/read', 'POST', { child: d.child.id, book: by('Seven Small Boats'), page: 14 })
  },
  screens: [['Tonight', '/', 'stars'], ['Shelf', 'Shelf📚', 'Add a book'], ['Diary', 'Diary📔', 'Reading diary']],
}
