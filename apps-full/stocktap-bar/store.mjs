// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, shelf, supplier, par, cost] of [['House gin', 'Speed rail', 'Harbour Drinks', 4, 1450], ['Dark rum', 'Speed rail', 'Harbour Drinks', 2, 1650], ['Campari', 'Back bar', 'Vine & Co', 2, 1800], ['Sweet vermouth', 'Back bar', 'Vine & Co', 3, 900]]) await api('/items', 'POST', { name, shelf, supplier, par, cost })
    const d = await api('/bar')
    for (const [i, tenths] of [[0, 12], [1, 21], [2, 6]]) await api(`/items/${d.items[i].id}/count`, 'POST', { tenths })
  },
  screens: [['Count', '/', 'Close the night'], ['Order', 'Order📦', 'Copy order'], ['Bottles', 'Bottles🍾', 'Add a bottle']],
}
