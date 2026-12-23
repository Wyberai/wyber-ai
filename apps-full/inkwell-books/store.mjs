// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/shop')
    const by = (t) => d.books.find((b) => b.title === t).id
    await api(`/books/${by('The Salt Path Home')}/sell`, 'POST', { email: 'maya@example.test', name: 'Maya Reed' })
    await api(`/books/${by('How Rivers Decide')}/sell`, 'POST', { email: 'ben@example.test', name: 'Ben Cole' })
    await api('/public/request', 'POST', { book: by('Night Birds of the Coast'), name: 'Ben Cole', email: 'ben@example.test' })
    await api('/public/request', 'POST', { book: by('The Ninth Lantern'), name: 'Maya Reed', email: 'maya@example.test' })
  },
  screens: [['Shelves', '/?shelves', 'Tidewater'], ['Orders', '/', 'Night Birds']],
}
