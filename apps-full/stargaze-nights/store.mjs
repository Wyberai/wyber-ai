// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/nights')
    for (const [i, name] of ['Orla Finch', 'Dev Banerjee', 'The Sutherlands'].entries()) await api('/public/book', 'POST', { night: d.nights[0].id, people: 2 + i, scopes: i % 2, name, email: `n${i}@example.test` })
  },
  screens: [['Nights', '/?nights', 'Telescopes and a dark field'], ['Field', '/', 'Orla Finch'], ['Plan', 'Plan', 'If cloudy']],
}
