// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    const s = await api('/public/laundry')
    for (const [i, name, address, kind] of [[0, 'Harbour Table', '3 Quay Street', 'Restaurants'], [1, 'Fern Cottage', '19 Dell Lane', 'Holiday lets']]) await api('/public/accounts', 'POST', { name, address, kind, round: s.rounds[i].round, date: s.rounds[i].dates[0], weekly: true, phone: '07000 000000', email: `b${i}@example.test` })
  },
  screens: [['Site', '/', 'folded like new'], ['Van and wash', '/?admin', 'Harbour Table']],
}
