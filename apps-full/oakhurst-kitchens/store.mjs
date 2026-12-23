// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    const w = await api('/public/workshop')
    for (const [i, name, metres, finish] of [[0, 'The Harlands', 5.5, 'Painted and oak'], [3, 'M. Obi', 3, 'Oak']]) await api('/public/projects', 'POST', { service: w.services[i].id, ...w.visits[i], metres, finish, name, email: `c${i}@example.test`, phone: '07000 000000', room: 'North facing, chimney breast on one wall.' })
  },
  screens: [['Site', '/', 'how you cook'], ['Visits', '/?admin', 'The Harlands'], ['Prices', 'Services', 'Utility room']],
}
