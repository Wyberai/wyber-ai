// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    const s = await api('/public/roastery')
    for (const [i, name, c, bags, kind] of [[0, 'Kiln Street Cafe', 0, 24, 'Cafe'], [1, 'L. Marchetti', 1, 1, 'Home'], [2, 'Pier Studio', 2, 4, 'Office']]) await api('/public/supplies', 'POST', { coffee: s.coffees[c].id, bags, kind, every: 'Weekly', name, address: `${i + 3} Kiln Street`, email: `s${i}@example.test` })
  },
  screens: [['Site', '/', 'with you by Friday'], ['Roast', '/?admin', 'House blend: 24 bags'], ['Customers', 'Customers', 'Pier Studio']],
}
