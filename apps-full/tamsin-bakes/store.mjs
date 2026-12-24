// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    const on = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
    const m = await api('/public/menu')
    const tokens = []
    for (const [i, name, c, flavour] of [[0, 'H. Vaughan', 0, 'Lemon'], [1, 'P. Ndlovu', 3, 'Chocolate']]) tokens.push((await api('/public/orders', 'POST', { cake: m.cakes[c].id, date: on(24 + i), flavour, message: 'Happy 40th', name, email: `c${i}@example.test` })).token)
    const d = await api('/bakes')
    await api(`/orders/${d.orders[0].id}`, 'POST', { what: 'quote', quote: 5200 })
    await api('/public/order/' + tokens[0], 'POST', { what: 'accept', quote: 5200 })
  },
  screens: [['Site', '/', 'as good as they look'], ['Requests', '/?admin', 'P. Ndlovu'], ['Bake list', 'Bake list', 'H. Vaughan']],
}
