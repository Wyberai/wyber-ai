// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/day')
    const [croissant, sourdough, rye] = ['Butter croissant', 'Country sourdough', 'Rye loaf'].map((n) => d.products.find((p) => p.name === n).id)
    for (const [customer, items] of [['Corner Cafe', [[croissant, 36], [sourdough, 8]]], ['Ines Vidal', [[sourdough, 2], [rye, 1]]], ['Hotel Marlowe', [[croissant, 24], [rye, 6]]]]) await api('/orders', 'POST', { customer, email: 'x@example.test', date: d.date, items: items.map(([product, qty]) => ({ product, qty })) })
    await api(`/days/${d.date}/extra`, 'POST', { product: sourdough, extra: 20 })
    await api(`/days/${d.date}/advance`, 'POST', { product: sourdough })
    await api(`/days/${d.date}/advance`, 'POST', { product: sourdough })
    await api(`/days/${d.date}/advance`, 'POST', { product: croissant })
  },
  screens: [['Bake', '/', 'Weigh out'], ['Orders', 'Orders', 'Hotel Marlowe'], ['Order ahead', '/?shop', 'Place order']],
}
