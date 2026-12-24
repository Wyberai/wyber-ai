// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [frame, make, kind, size, colour, price] of [['WTU1182K', 'Dawes Galaxy', 'Tourer', 'L', 'Green', 26000], ['GNT-55021', 'Giant Escape', 'Hybrid', 'M', 'Black', 19000], ['RL77310', 'Raleigh Caprice', 'Town', 'S', 'Cream', 14000]]) await api('/bikes', 'POST', { frame, make, kind, size, colour, price, fits: '160-185 cm', seller: 'J. Cope', seller_id: 'Driving licence seen', cost: 6000 })
    const y = await api('/yard')
    for (const b of y.bikes.slice(0, 2)) await api(`/bikes/${b.id}/stand`, 'POST', { done: y.stand })
    await api(`/bikes/${y.bikes[2].id}/stand`, 'POST', { done: y.stand.slice(0, 3) })
  },
  screens: [['Bikes', '/?bikes', 'Giant Escape'], ['Stand', '/', 'WTU1182K']],
}
