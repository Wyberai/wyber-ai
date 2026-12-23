// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/boats', 'POST', { name: 'Girl Morven', skipper: 'Iain Ross', reg: 'WK 12' })
    await api('/boats', 'POST', { name: 'Kittiwake', skipper: 'Sam Pirie', reg: 'BCK 7' })
    const { boats } = await api('/counter')
    for (const [i, [species, method, grams, price]] of [['Mackerel', 'Handline', 24000, 900], ['Brown crab', 'Creel', 18000, 1100], ['Pollack', 'Handline', 6000, 1400], ['Lobster', 'Creel', 5000, 3200]].entries()) await api('/landings', 'POST', { boat: boats[i % 2].id, species, method, ground: 'North skerries', grams, price_kg: price, paid_boat: Math.round(grams * price / 2000) })
    const s = await api('/public/catch')
    const by = (n) => s.catch.find((x) => x.species === n).id
    for (const [i, [n, grams]] of [['Mackerel', 800], ['Pollack', 5000], ['Lobster', 900], ['Brown crab', 1500]].entries()) await api('/public/reserve', 'POST', { landing: by(n), grams, prep: 'filleted', name: ['Ailsa', 'Bram', 'Cora', 'Dugal'][i], email: `f${i}@example.test` })
  },
  screens: [['Today', '/?catch', 'Mackerel'], ['Counter', '/', 'Ailsa']],
}
