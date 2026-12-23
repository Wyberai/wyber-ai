// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
    await api('/sales', 'POST', { title: 'Winter fine sale', date: day(0) })
    const [sale] = await api('/sales')
    const { id: consignorId } = await api('/consignors', 'POST', { name: 'Estate of M. Harlow', email: 'executor@example.test', rate: 15 })
    let i = 0
    for (const [title, low, high] of [['Walnut writing bureau', 30000, 50000], ['Pair of silver candlesticks', 18000, 26000], ['Seascape in oils, signed', 60000, 90000], ['Longcase clock', 80000, 120000], ['Box of first editions', 12000, 20000]]) {
      const { number } = await api('/lots', 'POST', { consignorId, title })
      if (i++ === 4) continue
      await api(`/lots/${number}/catalogue`, 'POST', { saleId: sale.id, low, high, reserve: low })
      if (i < 4) await api(`/lots/${number}/bid`, 'POST', { name: 'P. Ellis', email: 'ellis@example.test', amount: low })
      if (i === 1) { await api(`/lots/${number}/hammer`, 'POST', { hammer: 42000, buyer: 'Paddle 17' }); await api(`/lots/${number}/received`, 'POST', {}) }
    }
  },
  screens: [['Lots', '/', 'Longcase clock'], ['Consignors', 'Consignors', 'Harlow'], ['Public catalogue', '/?catalogue', 'Seascape']],
}
