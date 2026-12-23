// Sample activity and screens for the store pictures. Visitors are made up.
export default {
  async demo(api) {
    let d = await api('/cellar')
    await api('/brews', 'POST', { beer: d.beers[0].id, tank: 1, litres: 900, og: 1046 })
    await api('/brews', 'POST', { beer: d.beers[1].id, tank: 2, litres: 700, og: 1058 })
    d = await api('/cellar')
    await api(`/brews/${d.brews[0].id}`, 'POST', { what: 'reading', gravity: 1010 })
    for (const [i, b] of d.beers.slice(0, 4).entries()) await api(`/beers/${b.id}`, 'POST', { price: b.price, stock: 120 - i * 20 })
    await api('/public/orders', 'POST', { name: 'L. Fenwick', email: 'o@example.test', adult: true, lines: [{ beer: d.beers[0].id, count: 12 }] })
    const s = (await api('/public/bar')).sessions[0]
    await api('/public/tastings', 'POST', { name: 'H. Doyle', email: 't@example.test', adult: true, people: 4, date: s.date, time: s.time })
  },
  screens: [['Site', '/', 'short journeys'], ['Tanks', '/?admin', 'Night Porter'], ['Bar', 'Bar', 'L. Fenwick']],
}
