// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    const s = await api('/public/shop')
    const x = new Date(s.today + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 1)
    const date = x.toISOString().slice(0, 10)
    for (const [i, name, product, n] of [[0, 'Dee Marsh', 'Family tub', 1], [1, 'Arun Shah', 'Ice cream cake', 2]]) await api('/public/orders', 'POST', { product, date: i ? new Date(x.getTime() + 3 * 86400000).toISOString().slice(0, 10) : date, slot: '14:00', picks: s.flavours.slice(0, n).map((f) => f.id), qty: 1, name, phone: '07000 000000', email: `i${i}@example.test` })
    this.screens[1][2] = 'Coming up'
  },
  screens: [['Site', '/', 'made this morning'], ['Churn and collect', '/?admin', 'Coming up'], ['Flavours', 'Flavours', 'Brown butter']],
}
