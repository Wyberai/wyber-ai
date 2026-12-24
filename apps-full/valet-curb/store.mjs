// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/packages')
    const date = new Date(Date.parse(d.today + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10)
    for (const [i, name] of ['Aaron Shah', 'Bea Lindqvist', 'Cyrus Vale'].entries()) await api('/public/book', 'POST', { package: d.packages[i % 2].id, size: 'small', postcode: 'N1 2AB', date, start: 8 * 60 + i * 180, reg: 'LK2' + i + 'ABC', address: `${i + 9} Elm Grove`, name, email: `v${i}@example.test`, phone: '555 90' + i })
  },
  screens: [['Book', '/?book', 'Car cleaned where it sits'], ['Rounds', '/', 'Rounds'], ['Vans and prices', 'Vans and prices', 'Van two']],
}
