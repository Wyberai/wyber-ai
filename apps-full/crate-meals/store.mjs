// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const k = await api('/kitchen')
    await api('/weeks', 'POST', { week: k.open, kits: k.kits.map((x) => x.id) })
    for (const [i, name] of ['Priya Rao', 'Tom Ash', 'Lena Vogt'].entries()) await api('/public/subscribe', 'POST', { name, email: `c${i}@example.test`, address: `${i + 2} Elm Walk`, people: 2 + (i % 2), meals: 3, vegetarian: i === 1, avoid: i === 2 ? 'fish' : '' })
  },
  screens: [['Menu', '/?menu', 'Black bean tacos'], ['Week', '/', 'Gochujang noodles']],
}
