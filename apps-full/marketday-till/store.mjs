// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, price, stock] of [['Sourdough loaf', 450, 20], ['Honey jar', 700, 12], ['Eggs, half dozen', 280, 4], ['Coffee', 250, null]]) await api('/products', 'POST', { name, price, stock })
    await api('/days', 'POST', { market: 'Saturday square', float: 3000 })
    const d = await api('/till')
    const by = (n) => d.products.find((p) => p.name === n).id
    await api('/sales', 'POST', { method: 'cash', items: [{ id: by('Sourdough loaf'), qty: 2 }, { id: by('Coffee'), qty: 1 }] })
    await api('/sales', 'POST', { method: 'card', items: [{ id: by('Honey jar'), qty: 1 }] })
  },
  screens: [['Till', '/', 'This sale'], ['Day', 'Day📒', 'Saturday square'], ['Stock', 'Stock🏷', 'Running low']],
}
