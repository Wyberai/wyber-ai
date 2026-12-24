// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    const pdf = Buffer.from('%PDF-1.4 sample').toString('base64')
    for (const [i, name, product, quantity] of [[0, 'Kettle Lane Bakery', 'Leaflets', 250], [1, 'M. Farouk', 'Invitations', 40]]) {
      const { token } = await api('/public/orders', 'POST', { product, quantity, stock: 'Recycled', name, email: `p${i}@example.test` })
      await api('/public/order/' + token, 'POST', { what: 'file', filename: 'artwork.pdf', data: pdf })
    }
  },
  screens: [['Site', '/', 'without the minimums'], ['Jobs', '/?admin', 'Kettle Lane Bakery']],
}
