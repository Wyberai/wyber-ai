// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const { today } = await api('/board')
    await api('/carriers', 'POST', { name: 'Redfern Haulage', email: 'r@example.test', insured: '2030-01-01' })
    const { carriers } = await api('/board')
    for (const [i, [customer, origin, destination, sell]] of [['Baxter Foods', 'Leeds', 'Bristol', 68000], ['Orchid Homeware', 'Felixstowe', 'Derby', 52000], ['Kite Paper', 'Hull', 'Glasgow', 81000], ['Baxter Foods', 'Leeds', 'London', 59000]].entries()) {
      const l = await api('/loads', 'POST', { customer, origin, destination, pickup: today, delivery: today, goods: '22 pallets', weight: 18000, sell })
      if (i < 3) await api(`/loads/${l.id}/book`, 'POST', { carrier: carriers[0].id, buy: sell - 11000 - i * 1500 })
      if (i < 2) await api(`/loads/${l.id}/progress`, 'POST', { action: 'collected' })
      if (i < 1) await api(`/loads/${l.id}/progress`, 'POST', { action: 'delivered', name: 'J. Price' })
    }
  },
  screens: [['Loads', '/', 'Baxter Foods'], ['Carriers', 'Carriers', 'Margin by lane']],
}
