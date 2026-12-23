// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const s = await api('/public/shop')
    for (const [i, name] of ['Cal Ortiz', 'Mina Roth'].entries()) await api('/public/book', 'POST', { name, email: `k${i}@example.test`, address: `${8 + i} Cobble Row`, blades: [{ what: 'Chef knife, black handle', service: s.services[2].id }, { what: 'Bread knife', service: s.services[3].id }] })
    const b = await api('/bench')
    const o = b.orders[0]
    await api(`/orders/${o.id}/arrive`, 'POST', { blades: o.blades.map((x) => x.id) })
    await api(`/blades/${o.blades[0].id}/extra`, 'POST', { extra: 'Chipped tip to reshape', price: 600 })
  },
  screens: [['Order', '/?shop', 'Chisel or plane iron'], ['Bench', '/', 'Chipped tip']],
}
