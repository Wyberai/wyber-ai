// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const { products } = await api('/public/shop')
    const by = (n) => products.find((p) => p.name === n).id
    for (const [name, items] of [['Rosa Penn', [['Wildflower honey', 2], ['Damson jam', 1]]], ['Sam Field', [['Single estate coffee', 2], ['Stoneground flour', 3]]], ['Tia Moss', [['Smoked chilli oil', 1], ['Wildflower honey', 1]]]]) await api('/public/order', 'POST', { name, email: 'x@example.test', address: '1 High St', postcode: 'ab1 2cd', items: items.map(([n, qty]) => ({ product: by(n), qty })) })
    const d = await api('/shop')
    await api(`/orders/${d.orders[0].id}/paid`, 'POST', {})
  },
  screens: [['Shop', '/?shop', 'Wildflower honey'], ['Dispatch', '/', 'Pick this']],
}
