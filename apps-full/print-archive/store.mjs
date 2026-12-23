// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/catalogue')
    await api('/public/order', 'POST', { photo: d.photos[0].id, size: 'A3', name: 'Harriet Vine', email: 'p1@example.test', address: '2 Sample Close' })
    await api('/public/memory', 'POST', { photo: d.photos[1].id, name: 'Stan Okoro', email: 'p2@example.test', story: 'My gran said the water reached the second step of the chapel.' })
  },
  screens: [['Catalogue', '/?catalogue', 'Old town photographs, printed to size'], ['Orders', '/', 'Harriet Vine'], ['Manage', 'Catalogue', 'Add a scan']],
}
