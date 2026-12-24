// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [sku, name, bin, price, low, make, model, qty] of [['BP-1042', 'Front brake pads', 'A3', 3400, 4, 'Ford', 'Fiesta', 12], ['OF-220', 'Oil filter', 'B1', 900, 6, 'Ford', 'Fiesta', 5], ['WB-77', 'Wiper blades, pair', 'C4', 1800, 3, 'Vauxhall', 'Corsa', 9], ['AL-310', 'Alternator', 'D2', 14500, 1, 'Ford', 'Focus', 2], ['SP-09', 'Spark plugs, set of 4', 'B3', 2200, 5, 'Vauxhall', 'Corsa', 0]]) { await api('/parts', 'POST', { sku, name, bin, price, low }); const y = await api('/yard'); const p = y.parts.find((x) => x.sku === sku); await api(`/parts/${p.id}/fits`, 'POST', { make, model, from_year: 2014, to_year: 2022 }); if (qty) await api(`/parts/${p.id}/stock`, 'POST', { qty, why: 'Delivery' }) }
    const s = await api('/public/search?make=Ford')
    await api('/public/hold', 'POST', { part: s.parts.find((p) => p.sku === 'BP-1042').id, qty: 2, name: 'Sid Moran', email: 's@example.test' })
  },
  screens: [['Find', '/?find', 'Find parts'], ['Counter', '/', 'Sid Moran']],
}
