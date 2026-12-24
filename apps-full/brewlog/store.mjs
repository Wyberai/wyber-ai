// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/kegs', 'POST', { count: 12 })
    const { today } = await api('/brewery')
    const a = await api('/batches', 'POST', { recipe: 'larch', date: today })
    await api(`/batches/${a.number}/mash`, 'POST', {})
    await api(`/batches/${a.number}/ferment`, 'POST', { tank: 'FV1', og: 1047 })
    await api(`/batches/${a.number}/reading`, 'POST', { gravity: 1022, temp: 19 })
    await api('/batches', 'POST', { recipe: 'larch', date: today })
  },
  screens: [['Cellar', '/', 'Larch Pale'], ['Stock', 'Stock', 'Cascade hops'], ['Kegs', 'Kegs', 'K001']],
}
