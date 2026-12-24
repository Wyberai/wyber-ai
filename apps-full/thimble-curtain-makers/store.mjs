// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    const { today } = await api('/public/workroom')
    const x = new Date(today + 'T12:00:00Z')
    do x.setUTCDate(x.getUTCDate() + 1); while (x.getUTCDay() === 0)
    const date = x.toISOString().slice(0, 10)
    for (const [i, name, slot, wants] of [[0, 'Iris Bell', '09:00', 'Two bay windows in the front room'], [1, 'Dan Kovac', '11:00', 'A roman blind for the kitchen']]) await api('/public/measures', 'POST', { name, slot, date, wants, address: '8 Weaver Row', phone: '07000 000000', email: `t${i}@example.test` })
    const o = (await api('/workroom')).orders[0]
    await api(`/orders/${o.id}`, 'POST', { what: 'window', room: 'Front bay', style: 'Pencil pleat', width: 240, drop: 210, fabric: 'Oat linen', fabric_width: 137, repeat: 0, per_metre: 2800 })
  },
  screens: [['Site', '/', 'weighted and hung'], ['Jobs', '/?admin', 'Iris Bell']],
}
