// Sample activity and screens for the store pictures. Clients are made up.
export default {
  async demo(api) {
    for (const [i, name, garment, occasion] of [[0, 'E. Mbeki', 'Three piece', 'Wedding in June'], [1, 'C. Lindo', 'Overcoat', 'Winter commute']]) {
      const s = await api('/public/shop')
      await api('/public/orders', 'POST', { name, garment, occasion, date: s.slots[0].date, time: s.slots[0].time, phone: '07000 000000', email: `s${i}@example.test` })
    }
    const o = (await api('/bench')).orders[0]
    await api(`/orders/${o.id}`, 'POST', { what: 'measure', measures: { chest: 102, waist: 86, shoulder: 46, sleeve: 64 } })
    await api(`/orders/${o.id}`, 'POST', { what: 'quote', cloth: 'Navy flannel', price: 165000 })
  },
  screens: [['Site', '/', 'not a chart'], ['Orders', '/?admin', 'E. Mbeki'], ['Diary', 'Diary', 'C. Lindo']],
}
