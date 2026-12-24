// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/boxes')
    for (const [crop, grower, portions] of [['Carrots', 'Low Field', 20], ['Leeks', 'Low Field', 16], ['Chard', 'Hill Plot', 14], ['Squash', 'Hill Plot', 12], ['Kale', 'Orchard Row', 12], ['Beetroot', 'Low Field', 10], ['Apples', 'Orchard Row', 18], ['Potatoes', 'Low Field', 25], ['Onions', 'Hill Plot', 15]]) await api('/harvest', 'POST', { week: d.week, crop, grower, portions })
    for (const [i, name] of ['The Ahmeds', 'Rosa Kent', 'Flat 3', 'The Okafors', 'Will Sand'].entries()) await api('/public/join', 'POST', { size: d.sizes[i % 2].id, drop_point: d.drops[i % 3], name, email: `v${i}@example.test`, dislikes: i === 1 ? 'kale' : '' })
    await api('/pack', 'POST', { week: d.week })
  },
  screens: [['Join', '/?boxes', 'Carrots'], ['This week', '/', 'Rosa Kent']],
}
