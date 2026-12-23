// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/prices')
    for (const [i, name] of ['Jade Munro', 'Omar Siddiq', 'Nell Carver'].entries()) await api('/public/book', 'POST', { price: d.repairs[i * 2].id, name, email: `c${i}@example.test`, phone: '555 31' + i })
  },
  screens: [['Prices', '/?prices', 'Phone repairs with a clear price'], ['Bench', '/', 'Jade Munro'], ['Parts and prices', 'Parts and prices', 'Charging port']],
}
