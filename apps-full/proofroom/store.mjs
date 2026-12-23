// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [title, author, words] of [['The Salt Year', 'Morwenna Hale', 78000], ['Notes from a Ferry', 'Kofi Mensah', 52000], ['Orchard, After', 'Lena Ostrova', 91000], ['Small Hours', 'Theo Marsh', 34000], ['A Field Guide to Leaving', 'Priya Nair', 64000]]) await api('/public/submit', 'POST', { title, author, words, email: author.split(' ')[0].toLowerCase() + '@example.test', synopsis: 'A novel about coming home to a place that has moved on.', link: 'https://example.test/manuscript.pdf' })
    const list = await api('/manuscripts')
    const later = new Date(Date.now() + 240 * 864e5).toLocaleDateString('en-CA')
    for (const [i, m] of list.slice(0, 3).entries()) {
      await api(`/manuscripts/${m.id}/read`, 'POST', { score: 4 + (i % 2), report: 'Assured voice and a strong second half.' })
      if (i < 2) await api(`/manuscripts/${m.id}/decide`, 'POST', { accept: true, publish: later, letter: 'We would love to publish this.' })
    }
  },
  screens: [['Reading pile', '/', 'Small Hours'], ['Books', 'Books', 'The Salt Year'], ['Submission page', '/?submit', 'We read everything']],
}
