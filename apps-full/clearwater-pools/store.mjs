// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    for (const [i, name, address, kind] of [[0, 'E. Varga', '12 Orchard Rise', 'Home'], [1, 'Seaview Lets', 'Seaview Cottage', 'Hot tub']]) await api('/public/pools', 'POST', { name, address, kind, litres: i ? 1400 : 40000, about: 'Weekly care please.', phone: '07000 000000', email: `w${i}@example.test` })
    const d = await api('/round')
    for (const p of d.pools) await api(`/pools/${p.id}`, 'POST', { what: 'round', weekday: 1, every: 1, price: 4500 })
    await api(`/pools/${d.pools[0].id}`, 'POST', { what: 'visit', chlorine: 0.4, ph: 7.9, alkalinity: 100, dosed: 'Granular chlorine and pH reducer' })
  },
  screens: [['Site', '/', 'no guesswork'], ['Today', '/?admin', 'chlorine low'], ['Pools', 'Pools', 'Seaview Cottage']],
}
