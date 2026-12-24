// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    const s = await api('/public/shop')
    for (const [i, name, a, size] of [[0, 'P. Lindgren', 0, 'Large'], [1, 'A. Mensah', 2, 'Small']]) await api('/public/orders', 'POST', { name, address: `${i + 4} Weaver Row`, email: `q${i}@example.test`, basket: [{ scent: s.scents[a].id, size, qty: 2 }] })
    const d = await api('/workshop')
    for (const o of d.orders) await api(`/orders/${o.id}`, 'POST', { what: 'paid' })
  },
  screens: [['Site', '/', 'small batches'], ['Pour', '/?admin', 'Cedar Smoke'], ['Orders', 'Orders', 'A. Mensah']],
}
